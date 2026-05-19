package net.locode.platform.framework.certification;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.CachedMap;
import com.centit.support.common.ICachedObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * 权限相关的元数据
 * @author codefan@sina.com 2025-9-23
 */
public class SecurityMetadata {

    public static CachedDataSupplier cachedDataSupplier;

    public static void setCachedDataSupplier(CachedDataSupplier cachedDataSupplier) {
        SecurityMetadata.cachedDataSupplier = cachedDataSupplier;
    }

    private final static CachedMap<String, List<String>> apiSecurityMetadata
            = new CachedMap<>( (apiId) -> SecurityMetadata.cachedDataSupplier.listRoleCodesByApiId(apiId),
            ICachedObject.DEFAULT_REFRESH_PERIOD);

    private final static ConcurrentMap<String, CachedMap<String, UserPowerInfo>> userRolesRepo
            = new ConcurrentHashMap<>();

    public static CachedMap<String, UserPowerInfo> fetchUserPowerInfo(String userCode) {
        return userRolesRepo.computeIfAbsent(userCode,
            uc -> new CachedMap<>((topUnit) -> SecurityMetadata.fetchUserRoles(topUnit, uc),
                    ICachedObject.DEFAULT_REFRESH_PERIOD));
    }

    public static void evictCache(String cacheName, String mapKey){
        if(cacheName.equals("UserRole")) {
            if(StringUtils.isNotBlank(mapKey)){
                if(userRolesRepo.containsKey(mapKey)) {
                    userRolesRepo.get(mapKey).evictCache();
                }
            }
        } else if(cacheName.equals("apiSecurity")) {
            if(StringUtils.isNotBlank(mapKey)){
                apiSecurityMetadata.evictIdentifiedCache(mapKey);
            }
        }
    }

    public static List<String> getApiRoleList(String apiId){
        return apiSecurityMetadata.getCachedValue(apiId);
    }

    public static UserPowerInfo getUserPowerInfo(String topUnit, String userCode){
        CachedMap<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        return cachedMap.getCachedValue(topUnit);
    }

    public static List<String> getUserRolesByTopUnit(String topUnit, String userCode){
        CachedMap<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.getUserRoles();
    }

    public static Set<String> getUserAppsByTopUnit(String topUnit, String userCode){
        CachedMap<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.getApplications();
    }

    public static GroupRole getUserGroupRole(String topUnit, String userCode, String groupId){
        CachedMap<String, UserPowerInfo> cachedMap = fetchUserPowerInfo(userCode);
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

    public static void releaseUserRoles(String userCode){
        userRolesRepo.remove(userCode);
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
        return StringUtils.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
    }

    public static boolean isApplicationDeveloper(String topUnit, String applicationId, String userCode){
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, applicationId);
        return StringUtils.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP, ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER);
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
        if(StringUtils.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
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
        if(StringUtils.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_organize_admin_power", topUnit));
    }

    public static void assertResourceAdmin(String topUnit, String userCode){
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, topUnit);
        if(StringUtils.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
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
