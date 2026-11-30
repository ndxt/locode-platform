package net.locode.platform.framework.certification;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import net.locode.platform.framework.cache.RefreshableCache;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.util.*;

/**
 * 权限相关的元数据
 *
 * <p>底层已由 centit {@code CachedMap} 替换为 {@link RefreshableCache}（Caffeine）：
 * <ul>
 *   <li>{@code apiRolesRepo}：模式 A（ttl），loader 返回 null 时用 emptyList 占位（judgePower 对 null/empty 等价）。</li>
 *   <li>{@code userPowersRepo}：外层改 Caffeine {@code Cache} + {@code softValues} + {@code maximumSize}，
 *       长期不活跃用户的内层缓存由 GC/容量自动回收，根治原裸 ConcurrentMap 的内存泄漏（P0-3）。</li>
 * </ul>
 *
 * @author codefan@sina.com 2025-9-23
 */
public class SecurityMetadata {

    /** 默认刷新周期（秒） */
    private static final long DEFAULT_FRESH_PERIOD = 900L;

    public static CachedDataSupplier cachedDataSupplier;

    public static void setCachedDataSupplier(CachedDataSupplier cachedDataSupplier) {
        SecurityMetadata.cachedDataSupplier = cachedDataSupplier;
    }

    private final static RefreshableCache<String, List<String>> apiRolesRepo
            = RefreshableCache.ttl((apiId) -> SecurityMetadata.cachedDataSupplier.listRoleCodesByApiId(apiId),
                DEFAULT_FRESH_PERIOD, Collections.emptyList());

    /**
     * API 数据范围配置缓存：该 API 是否有任一角色配置了数据范围（OPT_SCOPE_CODES 非空）。
     * 与 apiRolesRepo 同 TTL、同逐出点（角色权限保存时 evictRolePowerCache 一并逐出）。
     */
    private final static RefreshableCache<String, Boolean> apiDataScopeConfiguredRepo
            = RefreshableCache.ttl((apiId) -> SecurityMetadata.cachedDataSupplier.apiHasDataScopeConfigured(apiId),
                DEFAULT_FRESH_PERIOD, Boolean.FALSE);

    /**
     * 用户权限缓存：外层按 userCode（Caffeine Cache + softValues + maximumSize，自动回收），
     * 内层按 topUnit（RefreshableCache，900s TTL）。
     */
    private final static Cache<String, RefreshableCache<String, UserPowerInfo>> userPowersRepo
            = Caffeine.newBuilder()
                .maximumSize(50_000)
                .softValues()
                .expireAfterAccess(Duration.ofHours(2))
                .recordStats()
                .build();

    public static RefreshableCache<String, UserPowerInfo> fetchUserPowerInfo(String userCode) {
        return userPowersRepo.get(userCode,
            uc -> RefreshableCache.ttl((topUnit) -> SecurityMetadata.fetchUserRoles(topUnit, uc),
                    DEFAULT_FRESH_PERIOD, null));
    }

    public static void evictUserPowerInfo(String userCode) {
        // invalidate 外层条目（连同内层缓存一并丢弃）；userPowersRepo 为 Caffeine Cache + softValues + maximumSize，
        // 长期不活跃用户由 expireAfterAccess/GC 自动回收，根治内存泄漏（P0-3）。
        userPowersRepo.invalidate(userCode);
    }

    public static void evictUserPowerInfoAfterCommit(String userCode) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    evictUserPowerInfo(userCode);
                }
            });
        } else {
            evictUserPowerInfo(userCode);
        }
    }

    public static void evictRolePowerCache(String mapKey){
        if(StringUtils.isNotBlank(mapKey)){
            apiRolesRepo.evictIdentifiedCache(mapKey);
            apiDataScopeConfiguredRepo.evictIdentifiedCache(mapKey);
        }
    }

    /**
     * 该 API 是否有任一角色配置了数据范围；配置了数据范围的 API 结果因主体而异，
     * GET 结果不允许走 buffer 缓存。
     */
    public static boolean apiHasDataScopeConfigured(String apiId){
        return Boolean.TRUE.equals(apiDataScopeConfiguredRepo.getCachedValue(apiId));
    }

    public static List<String> getApiRoleList(String apiId){
        return apiRolesRepo.getCachedValue(apiId);
    }

    public static UserPowerInfo getUserPowerInfo(String topUnit, String userCode){
        RefreshableCache<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        return cachedMap.getCachedValue(topUnit);
    }

    public static List<String> getUserRolesByTopUnit(String topUnit, String userCode){
        RefreshableCache<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.getUserRoles();
    }

    public static Set<String> getUserAppsByTopUnit(String topUnit, String userCode){
        RefreshableCache<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.getApplications();
    }

    public static GroupRole getUserGroupRole(String topUnit, String userCode, String groupId){
        RefreshableCache<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.getUserGroupRoles().get(groupId);
    }

    public static String getUserGroupRoleCode(String topUnit, String userCode, String groupId){
        GroupRole roleInfo = getUserGroupRole(topUnit, userCode, groupId);
        if(roleInfo==null) return null;
        return roleInfo.getRoleCode();
    }

    public static String getUserGroupRoleParameter(String topUnit, String userCode, String groupId){
        GroupRole roleInfo = getUserGroupRole(topUnit, userCode, groupId);
        if(roleInfo==null) return null;
        return roleInfo.getParams();
    }

    public static UserPowerInfo fetchUserRoles(String topUnit, String userCode){
        if(cachedDataSupplier==null) return null;
        JSONArray roles = SecurityMetadata.cachedDataSupplier.listUserRolesByTenant(topUnit, userCode);
        List<WorkGroup> groups = SecurityMetadata.cachedDataSupplier.listUserGroupsByTenant(topUnit, userCode);
        Map<String, GroupRole> userGroupRoles = new HashMap<>();
        if(groups != null && !groups.isEmpty()){
            for(WorkGroup group : groups){
                userGroupRoles.put(group.getGroupId(),
                        GroupRole.of(group.getRoleCode(), group.getAuthParams()));
            }
        }
        List<String> userRoles = new ArrayList<>();
        Set<String> applications = new HashSet<>();
        for(Object role : roles){
            if(role instanceof JSONObject jsonRole) {
                userRoles.add(jsonRole.getString("roleCode"));
                if("S".equals(jsonRole.getString("roleType"))) {
                    applications.add(jsonRole.getString("applicationId"));
                }
            }
        }
        if(roles.isEmpty()){ // 添加公共角色，只有在租户下的用户才能添加
            if(SecurityMetadata.isTenantUser(topUnit, userCode)) {
                userRoles.add(ConstValueRepo.ROLE_CODE_PUBLIC);
            }
        } else {
            userRoles.add(ConstValueRepo.ROLE_CODE_PUBLIC);
        }
        userRoles.sort(String::compareTo);
        return new UserPowerInfo(userRoles, applications, userGroupRoles);
    }

    public static boolean isTenantUser(String topUnit, String userCode){
        List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(topUnit, userCode);
        return uus!=null && !uus.isEmpty();
    }


    public static boolean isTenantAdmin(String topUnit, String userCode){
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, topUnit);
        return Strings.CS.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
    }

    public static boolean isSystemAdmin(String userCode){
        return SecurityMetadata.isTenantAdmin(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, userCode);
    }

    public static boolean isApplicationDeveloper(String topUnit, String applicationId, String userCode){
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, applicationId);
        return Strings.CS.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_MEMBER, ConstValueRepo.GROUP_ROLE_MANAGER);
    }

    public static void assertAdminOrDeveloper(String topUnit, String applicationId, String userCode){
        if(SecurityMetadata.isApplicationDeveloper(
                topUnit, applicationId, userCode)){
            return;
        }
        if(SecurityMetadata.isTenantAdmin(topUnit, userCode)){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.not_admin_or_developer", topUnit));
    }

    public static void assertTenantAdmin(String topUnit, String userCode){
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, topUnit);
        if(Strings.CS.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_tenant_admin_power", topUnit));
    }

    public static void assertTenantOrSystemAdmin(String topUnit, String userCode){
        if (SecurityMetadata.isTenantAdmin(topUnit, userCode) ||
                SecurityMetadata.isSystemAdmin(userCode)) {
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_tenant_admin_power", topUnit));
    }

    public static void assertTenantUser(String topUnit, String userCode){
        List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(topUnit, userCode);
        if(uus==null || uus.isEmpty()){ // 用户不在这个租户中
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.user_not_in_tenant_unit", topUnit));
        }
    }

    public static void assertOrganizeAdmin(String topUnit, String userCode){
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, topUnit);
        if(Strings.CS.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_organize_admin_power", topUnit));
    }

    public static boolean isResourceAdmin(String topUnit, String userCode) {
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, topUnit);
        return Strings.CS.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
    }

    public static void assertResourceAdmin(String topUnit, String userCode){
        if (isResourceAdmin(topUnit, userCode)) {
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_resource_admin_power", topUnit));
    }

    public static void assertAnyTeamMember(String topUnit, String userCode){
        UserPowerInfo userPowerInfo = SecurityMetadata.getUserPowerInfo(topUnit, userCode);
        if(userPowerInfo!=null && userPowerInfo.getUserGroupRoles() != null
                && !userPowerInfo.getUserGroupRoles().isEmpty()){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_dev_power", topUnit));
    }
}
