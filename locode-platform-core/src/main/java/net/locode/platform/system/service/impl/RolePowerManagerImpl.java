package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.dto.RoleApiPowerItem;
import net.locode.platform.system.dto.RoleApiPowerSyncRequest;
import net.locode.platform.system.dto.RoleApiPowerSyncResult;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

@Service
@Transactional(rollbackFor = Exception.class)
public class RolePowerManagerImpl implements RolePowerManager {

    private static final String EXPLICIT_FULL_SCOPE = "all";

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private RoleInfoDao roleInfoDao;

    @Autowired
    private UserRoleDao userRoleDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private OptDataScopeDao optDataScopeDao;

    // 角色管理接口实现
    @Override
    public void saveRole(RoleInfo roleInfo) {
        if (roleInfo.getCreateTime() == null) {
            roleInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        roleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleInfoDao.saveNewObject(roleInfo);
    }

    @Override
    public void updateRole(RoleInfo roleInfo) {
        roleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleInfoDao.updateObject(roleInfo);
    }

    @Override
    public void deleteRole(String roleCode) {
        RoleInfo roleInfo = roleInfoDao.getObjectById(roleCode);
        if(roleInfo==null) return;
        // 删除前先收集受影响的 API 与用户（删除后将无法查询）
        List<RolePower> affectedApis = rolePowerDao.listObjectsByProperties(Map.of("roleCode", roleCode));
        List<UserRole> affectedUsers = userRoleDao.listRoleUsers(roleCode);
        // 先删除相关的权限和用户角色关系
        rolePowerDao.deleteRolePowersByRole(roleCode);
        userRoleDao.deleteUserRoleByRoleCode(roleCode);
        // 再删除角色本身
        roleInfoDao.deleteObjectById(roleCode);
        //刷新缓存：鉴权链路依赖 apiRolesRepo(API需要的角色) 与 userPowersRepo(用户拥有的角色)，
        //两者都缓存着已删除的角色，若不刷新，judgePower 求交集仍会命中，导致权限回收延迟。
        affectedApis.forEach(rp -> SecurityMetadata.evictRolePowerCache(rp.getOptApiId()));
        affectedUsers.forEach(ur -> SecurityMetadata.evictUserPowerInfo(ur.getUserCode()));
        CodeRepositoryCache.evictCache("RoleUser", roleInfo.getTopUnit());
    }

    @Override
    public RoleInfo getRoleByCode(String roleCode) {
        return roleInfoDao.getObjectById(roleCode);
    }

    @Override
    public List<RoleInfo> listRolesByTopUnit(String topUnit, String roleType) {
        return roleInfoDao.listAllRoleByTenant(topUnit, roleType);
    }

    @Override
    public List<RoleInfo> listRolesByApplication(String applicationId, String topUnit) {
        return roleInfoDao.listMemberAssignableApplicationRoles(applicationId, topUnit);
    }

    @Override
    public List<RoleInfo> listAssignableRolesByApplication(String applicationId, String topUnit) {
        return roleInfoDao.listAssignableRolesByApplication(applicationId, topUnit);
    }


    // 角色权限管理接口实现
    @Override
    public void saveRolePower(RolePower rolePower) {
        if (RolePower.POWER_TYPE_MODULE.equals(rolePower.getPowerType()))
            rolePower.setOptScopeCodes(RolePower.normalizeScope(rolePower.getOptScopeCodes()));
        ApplicationInfo application = getPowerApplication(rolePower.getPowerType(), rolePower.getOptApiId());
        requireApplicationRole(rolePower.getRoleCode(), application.getApplicationId(), true);
        assertPowerScope(rolePower.getPowerType(), rolePower.getOptApiId(), rolePower.getOptScopeCodes(), application.getApplicationId());
        rolePower.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        rolePowerDao.mergeObject(rolePower);
        SecurityMetadata.evictRolePowerCache(rolePower.getOptApiId());
    }

    @Override
    public void deleteRolePower(String roleCode, String powerType, String optApiId) {
        ApplicationInfo application = getPowerApplication(powerType, optApiId);
        requireApplicationRole(roleCode, application.getApplicationId(), true);
        rolePowerDao.deleteObjectsByProperties(Map.of(
            "roleCode", roleCode, "powerType", powerType, "optApiId", optApiId));
        SecurityMetadata.evictRolePowerCache(optApiId);
    }

    @Override
    public ApplicationInfo getPowerApplication(String powerType, String optApiId) {
        assertPowerType(powerType);
        if (StringUtils.isBlank(optApiId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "权限目标不能为空");
        }
        String applicationId = rolePowerDao.findTargetApplicationId(powerType, optApiId);
        ApplicationInfo application = StringUtils.isBlank(applicationId) ? null
            : applicationInfoDao.getObjectById(applicationId);
        if (application == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "权限目标或所属应用不存在");
        }
        return application;
    }

    @Override
    public List<RolePower> listRolePowersByRole(String topUnit, String roleCode) {
        if(Strings.CS.equalsAny(roleCode, ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS)){
            return rolePowerDao.listObjectsBySql(
                    "select a.ROLE_CODE, a.OPT_API_ID, a.POWER_TYPE, a.LAST_UPDATOR, a.OPT_SCOPE_CODES, a.LAST_UPDATE_TIME " +
                            "from F_ROLE_POWER a where a.ROLE_CODE = ? and ((a.POWER_TYPE = 'A' and (exists " +
                            "(select 1 from F_OPT_API_INFO b where b.OPT_API_ID = a.OPT_API_ID and b.TOP_UNIT = ?) " +
                            "or exists (select 1 from F_OPT_API_DRAFT d where d.OPT_API_ID = a.OPT_API_ID and d.TOP_UNIT = ?))) " +
                            "or (a.POWER_TYPE = 'M' and exists (select 1 from F_MODULE_INFO m join F_APPLICATION_INFO app " +
                            "on m.APPLICATION_ID = app.APPLICATION_ID where m.MODULE_ID = a.OPT_API_ID and app.TOP_UNIT = ?)))",
                    new Object[]{roleCode, topUnit, topUnit, topUnit});
        }
        return rolePowerDao.listObjectsByProperties(Map.of("roleCode", roleCode));
    }

    @Override
    public List<RolePower> listRolePowersByTarget(String powerType, String optApiId) {
        getPowerApplication(powerType, optApiId);
        return rolePowerDao.listObjectsByProperties(Map.of("optApiId", optApiId, "powerType", powerType));
    }

    @Override
    public RoleApiPowerSyncResult getRoleApiPowers(String roleCode, String applicationId) {
        requireApplicationRole(roleCode, applicationId, false);
        return buildRoleApiPowerResult(roleCode, applicationId,
            rolePowerDao.listRolePowersByRoleAndApplication(roleCode, applicationId));
    }

    @Override
    public RoleApiPowerSyncResult syncRoleApiPowers(String roleCode, String applicationId,
                                                    String lastUpdator,
                                                    RoleApiPowerSyncRequest request) {
        requireApplicationRole(roleCode, applicationId, true);
        if (request == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.role_api_sync_request_required"));
        }
        List<RolePower> current = rolePowerDao.listRolePowersByRoleAndApplication(
            roleCode, applicationId);
        RoleApiPowerSyncResult currentResult = buildRoleApiPowerResult(
            roleCode, applicationId, current);
        if (StringUtils.isBlank(request.getExpectedFingerprint())
            || !Objects.equals(currentResult.getFingerprint(), request.getExpectedFingerprint())) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_CONFLICT,
                I18nSupport.getMessage("error.702.role_api_power_outdated"));
        }

        Set<String> managedApiIds = normalizeIds(request.getManagedApiIds(), "可管理接口");
        Set<String> managedModuleIds = normalizeIds(request.getManagedModuleIds(), "可管理模块");
        Map<String, RoleApiPowerItem> requestedPowers = normalizeRequestedPowers(
            roleCode, request.getPowers(), managedApiIds, managedModuleIds);
        Set<String> actualApplicationApiIds = rolePowerDao.filterApiIdsByApplication(
            managedApiIds, applicationId);
        Set<String> actualModuleIds = rolePowerDao.filterModuleIdsByApplication(managedModuleIds, applicationId);
        if (!actualApplicationApiIds.containsAll(managedApiIds) || !actualModuleIds.containsAll(managedModuleIds)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "权限目标不存在或不属于当前应用");
        }
        Set<String> managedIds = new LinkedHashSet<>(managedApiIds);
        managedIds.addAll(managedModuleIds);

        Map<String, RolePower> currentByApiId = new LinkedHashMap<>();
        for (RolePower rolePower : current) {
            currentByApiId.put(rolePower.getOptApiId(), rolePower);
        }
        for (RoleApiPowerItem item : requestedPowers.values()) {
            assertPowerScope(item.getPowerType(), item.getOptApiId(), item.getOptScopeCodes(), applicationId);
        }

        Set<String> affectedApiIds = new LinkedHashSet<>();
        for (String apiId : managedIds) {
            RolePower oldPower = currentByApiId.get(apiId);
            if (!requestedPowers.containsKey(apiId)) {
                if (oldPower != null) {
                    rolePowerDao.deleteObject(oldPower);
                    affectedApiIds.add(apiId);
                }
                continue;
            }
            RoleApiPowerItem requested = requestedPowers.get(apiId);
            String nextScope = requested.getOptScopeCodes();
            if (oldPower != null && Objects.equals(oldPower.getOptScopeCodes(), nextScope)
                && Objects.equals(oldPower.getPowerType(), requested.getPowerType())) {
                continue;
            }
            RolePower nextPower = new RolePower();
            nextPower.setRoleCode(roleCode);
            nextPower.setOptApiId(apiId);
            nextPower.setPowerType(requested.getPowerType());
            nextPower.setOptScopeCodes(nextScope);
            nextPower.setLastUpdator(lastUpdator);
            nextPower.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            rolePowerDao.mergeObject(nextPower);
            affectedApiIds.add(apiId);
        }
        affectedApiIds.forEach(SecurityMetadata::evictRolePowerCache);
        return buildRoleApiPowerResult(roleCode, applicationId,
            rolePowerDao.listRolePowersByRoleAndApplication(roleCode, applicationId));
    }

    private RoleInfo requireApplicationRole(String roleCode, String applicationId,
                                            boolean forUpdate) {
        if (StringUtils.isAnyBlank(roleCode, applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.role_code_and_app_required"));
        }
        RoleInfo roleInfo = forUpdate
            ? roleInfoDao.getRoleByCodeForUpdate(roleCode) : roleInfoDao.getObjectById(roleCode);
        if (roleInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.role_not_found"));
        }
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (!roleInfo.isAssignableToApplication(applicationId, applicationInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.role_not_in_application",
                    roleCode, applicationId));
        }
        return roleInfo;
    }

    private static Set<String> normalizeIds(List<String> rawIds, String label) {
        Set<String> result = new LinkedHashSet<>();
        if (rawIds == null) {
            return result;
        }
        for (String rawId : rawIds) {
            String id = StringUtils.trimToNull(rawId);
            if (id == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.id_list_contains_blank", label));
            }
            if (!result.add(id)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.id_list_contains_duplicate", label, id));
            }
        }
        return result;
    }

    private static Map<String, RoleApiPowerItem> normalizeRequestedPowers(
        String roleCode, List<RoleApiPowerItem> powers, Set<String> managedApiIds, Set<String> managedModuleIds) {
        Map<String, RoleApiPowerItem> result = new LinkedHashMap<>();
        if (powers == null) {
            return result;
        }
        for (RoleApiPowerItem item : powers) {
            if (item == null || StringUtils.isBlank(item.getOptApiId())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.role_api_power_blank_api_id"));
            }
            String apiId = item.getOptApiId().trim();
            assertPowerType(item.getPowerType());
            Set<String> managedIds = RolePower.POWER_TYPE_API.equals(item.getPowerType())
                ? managedApiIds : managedModuleIds;
            if (!managedIds.contains(apiId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.role_api_power_unmanaged_api", apiId));
            }
            if (result.containsKey(apiId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.role_api_power_duplicate_api",
                        roleCode, apiId));
            }
            item.setOptApiId(apiId);
            if (RolePower.POWER_TYPE_MODULE.equals(item.getPowerType()))
                item.setOptScopeCodes(RolePower.normalizeScope(item.getOptScopeCodes()));
            result.put(apiId, item);
        }
        return result;
    }

    private static void assertPowerType(String powerType) {
        if (!RolePower.POWER_TYPE_API.equals(powerType) && !RolePower.POWER_TYPE_MODULE.equals(powerType)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "权限类型必须为 A 或 M");
        }
    }

    private void assertPowerScope(String powerType, String targetId, String scope, String applicationId) {
        assertPowerType(powerType);
        if (RolePower.POWER_TYPE_MODULE.equals(powerType)) {
            if (RolePower.normalizeScope(scope) != null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "模块权限不能设置接口数据范围");
            }
        } else {
            assertWritableScope(targetId, scope, applicationId);
        }
    }

    /**
     * 校验写入的 OPT_SCOPE_CODES：空（未启用）与 all（显式全量）直接放行；
     * 每项数据范围必须已定义，且所属模块位于该权限目标的实际应用中。
     */
    private void assertWritableScope(String apiId, String nextScope, String applicationId) {
        String normalized = StringUtils.trimToNull(nextScope);
        if (normalized == null || EXPLICIT_FULL_SCOPE.equalsIgnoreCase(normalized)) {
            return;
        }
        for (String code : normalized.split(",")) {
            String trimmed = code.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            if (optDataScopeDao.getObjectById(trimmed) == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.api_scope_undefined", apiId, trimmed));
            }
            if (!optDataScopeDao.isScopeInApplication(trimmed, applicationId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.api_scope_not_in_application", apiId, trimmed, applicationId));
            }
        }
    }

    private RoleApiPowerSyncResult buildRoleApiPowerResult(
        String roleCode, String applicationId, List<RolePower> powers) {
        List<RoleApiPowerItem> items = new ArrayList<>();
        if (powers != null) {
            powers.stream()
                .sorted(Comparator.comparing(RolePower::getOptApiId))
                .forEach(power -> {
                    RoleApiPowerItem item = new RoleApiPowerItem();
                    item.setPowerType(power.getPowerType());
                    item.setOptApiId(power.getOptApiId());
                    item.setOptScopeCodes(power.getOptScopeCodes());
                    items.add(item);
                });
        }
        RoleApiPowerSyncResult result = new RoleApiPowerSyncResult();
        result.setRoleCode(roleCode);
        result.setApplicationId(applicationId);
        result.setPowers(items);
        result.setFingerprint(fingerprint(items, rolePowerDao.listPermissionTopology(applicationId)));
        return result;
    }

    private static String fingerprint(List<RoleApiPowerItem> items, List<String> topology) {
        StringBuilder canonical = new StringBuilder();
        topology.forEach(item -> canonical.append(item).append('\n'));
        for (RoleApiPowerItem item : items) {
            canonical.append(item.getPowerType()).append('\u0000')
                .append(item.getOptApiId()).append('\u0000')
                .append(item.getOptScopeCodes() == null ? "<null>" : item.getOptScopeCodes())
                .append('\n');
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(canonical.toString().getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte value : digest) {
                hex.append(String.format("%02x", value & 0xff));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    // 用户角色关系管理接口实现
    @Override
    public void saveUserRole(UserRole userRole) {
        UserRole existing = userRoleDao.getUserRoleById(userRole.getUserCode(), userRole.getRoleCode());
        saveUserRole(userRole, existing);
    }

    @Override
    public void saveApplicationUserRole(String applicationId, UserRole userRole) {
        UserRole existing = requireApplicationMembership(applicationId, userRole.getTopUnit(),
                userRole.getUserCode(), userRole.getRoleCode());
        saveUserRole(userRole, existing);
    }

    @Override
    public void deleteApplicationUserRole(String applicationId, String topUnit, String userCode, String roleCode) {
        UserRole existing = requireApplicationMembership(applicationId, topUnit, userCode, roleCode);
        if (existing != null) removeUserRole(existing);
    }

    private UserRole requireApplicationMembership(String applicationId, String topUnit, String userCode, String roleCode) {
        if (StringUtils.isAnyBlank(applicationId, topUnit, userCode, roleCode)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.permission_denied"));
        }
        RoleInfo role = roleInfoDao.getRoleByCodeForUpdate(roleCode);
        if (role == null
                || !"S".equals(role.getRoleType()) || !applicationId.equals(role.getApplicationId())
                || !topUnit.equals(role.getTopUnit()) || Strings.CS.equalsAny(roleCode, ConstValueRepo.ROLE_CODE_PUBLIC,
                ConstValueRepo.ROLE_CODE_ANONYMOUS, ConstValueRepo.ROLE_CODE_LOGGED_IN, ConstValueRepo.ROLE_CODE_FORBIDDEN)
                || !userRoleDao.lockActiveMember(topUnit, userCode)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.permission_denied"));
        }
        UserRole existing = userRoleDao.lockUserRole(userCode, roleCode);
        if (existing != null && !topUnit.equals(existing.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.permission_denied"));
        }
        return existing;
    }

    private void saveUserRole(UserRole userRole, UserRole existing) {
        if (existing != null) {
            userRole.setCreator(existing.getCreator());
            userRole.setCreateTime(existing.getCreateTime());
        } else if (userRole.getCreateTime() == null) {
            userRole.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        userRoleDao.mergeObject(userRole);
        evictMembershipAfterCommit(userRole);
    }

    @Override
    public UserRole getUserRoleById(String userCode, String roleCode) {
        return userRoleDao.getUserRoleById(userCode, roleCode);
    }

    @Override
    public void deleteUserRole(String userCode, String roleCode) {
        UserRole userRole = getUserRoleById(userCode, roleCode);
        if (userRole == null) { return; }
        removeUserRole(userRole);
    }

    private void removeUserRole(UserRole userRole) {
        userRoleDao.deleteUserRoleById(userRole.getUserCode(), userRole.getRoleCode());
        evictMembershipAfterCommit(userRole);
    }

    private void evictMembershipAfterCommit(UserRole userRole) {
        Runnable evict = () -> {
            CodeRepositoryCache.evictCache("RoleUser", userRole.getTopUnit());
            SecurityMetadata.evictUserPowerInfo(userRole.getUserCode());
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { evict.run(); }
            });
        } else {
            evict.run();
        }
    }

    @Override
    public JSONArray listRoleUserByRole(String roleCode){
        return DatabaseOptUtils.listObjectsBySqlAsJson(userRoleDao,
                "select a.USER_CODE, a.ROLE_CODE, a.CHANGE_DESC, a.CREATE_TIME, a.creator," +
                        " b.ROLE_NAME, b.TOP_UNIT, b.APPLICATION_ID " +
                        " from F_USER_ROLE a join F_ROLE_INFO b on a.ROLE_CODE = b.ROLE_CODE " +
                        " where a.ROLE_CODE = ?  ",
                new Object[]{roleCode});
    }

    @Override
    public JSONArray listUserRoleInfoByUser(String topUnit, String applicationId, String userCode){
        if(StringUtils.isBlank(applicationId)){
            return DatabaseOptUtils.listObjectsBySqlAsJson(userRoleDao,
                    "select a.USER_CODE, a.ROLE_CODE, a.CHANGE_DESC, a.CREATE_TIME, a.creator," +
                            " b.ROLE_NAME, b.TOP_UNIT, b.APPLICATION_ID " +
                            " from F_USER_ROLE a join F_ROLE_INFO b on a.ROLE_CODE = b.ROLE_CODE " +
                            " where b.TOP_UNIT = ? and a.USER_CODE = ? ", new Object[]{topUnit, userCode});
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(userRoleDao,
                "select a.USER_CODE, a.ROLE_CODE, a.CHANGE_DESC, a.CREATE_TIME, a.creator," +
                        " b.ROLE_NAME, b.TOP_UNIT, b.APPLICATION_ID " +
                        " from F_USER_ROLE a join F_ROLE_INFO b on a.ROLE_CODE = b.ROLE_CODE " +
                        " where b.TOP_UNIT = ? and a.TOP_UNIT=b.TOP_UNIT and b.APPLICATION_ID = ? and a.USER_CODE = ?" +
                        " and b.ROLE_TYPE='S' and b.ROLE_CODE not in (?,?,?,?)" +
                        " and exists (select 1 from F_USER_UNIT m join F_USER_INFO u on u.USER_CODE=m.USER_CODE" +
                        " where m.USER_CODE=a.USER_CODE and m.TOP_UNIT=a.TOP_UNIT and u.USER_STATUS='T') order by b.ROLE_CODE",
                new Object[]{topUnit, applicationId, userCode, ConstValueRepo.ROLE_CODE_PUBLIC,
                        ConstValueRepo.ROLE_CODE_ANONYMOUS, ConstValueRepo.ROLE_CODE_LOGGED_IN, ConstValueRepo.ROLE_CODE_FORBIDDEN});
    }
}
