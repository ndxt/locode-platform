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
    public List<RoleInfo> listRolesByApplication(String applicationId) {
        return roleInfoDao.listAllRoleByApplication(applicationId);
    }


    // 角色权限管理接口实现
    @Override
    public void saveRolePower(RolePower rolePower) {
        rolePower.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        rolePowerDao.mergeObject(rolePower);
        SecurityMetadata.evictRolePowerCache(rolePower.getOptApiId());
    }

    @Override
    public void deleteRolePower(String roleCode, String optApiId) {
        RolePower pk = new RolePower();
        pk.setRoleCode(roleCode);
        pk.setOptApiId(optApiId);
        rolePowerDao.deleteObject(pk);
        SecurityMetadata.evictRolePowerCache(optApiId);
    }

    @Override
    public List<RolePower> listRolePowersByRole(String topUnit, String roleCode) {
        if(Strings.CS.equalsAny(roleCode, ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS)){
            return rolePowerDao.listObjectsBySql(
                    "select a.ROLE_CODE, a.OPT_API_ID, a.LAST_UPDATOR, a.OPT_SCOPE_CODES, a.LAST_UPDATE_TIME " +
                            "from F_ROLE_POWER a join F_OPT_API_INFO b on (a.OPT_API_ID = b.OPT_API_ID) " +
                            "where a.ROLE_CODE = ? and b.TOP_UNIT = ?",
                    new Object[]{roleCode, topUnit});
        }
        return rolePowerDao.listObjectsByProperties(Map.of("roleCode", roleCode));
    }

    @Override
    public List<RolePower> listRolePowersByOptApi(String optApiId) {
        return rolePowerDao.listObjectsByProperties(Map.of("optApiId", optApiId));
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
        Map<String, String> requestedScopes = normalizeRequestedPowers(
            roleCode, request.getPowers(), managedApiIds);
        Set<String> referencedApiIds = new LinkedHashSet<>(managedApiIds);
        referencedApiIds.addAll(requestedScopes.keySet());
        Set<String> actualApplicationApiIds = rolePowerDao.filterApiIdsByApplication(
            referencedApiIds, applicationId);
        Set<String> currentlyManagedPowerIds = new LinkedHashSet<>();
        for (RolePower power : current) {
            if (managedApiIds.contains(power.getOptApiId())) {
                currentlyManagedPowerIds.add(power.getOptApiId());
            }
        }
        if (!actualApplicationApiIds.containsAll(requestedScopes.keySet())
            || !actualApplicationApiIds.containsAll(currentlyManagedPowerIds)) {
            Set<String> invalidApiIds = new LinkedHashSet<>(requestedScopes.keySet());
            invalidApiIds.addAll(currentlyManagedPowerIds);
            invalidApiIds.removeAll(actualApplicationApiIds);
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.api_not_in_application",
                    String.join(",", invalidApiIds)));
        }
        // 本地尚未同步的文件不会产生权限记录；跨应用或内部菜单接口也不能进入替换集合。
        managedApiIds.retainAll(actualApplicationApiIds);

        Map<String, RolePower> currentByApiId = new LinkedHashMap<>();
        for (RolePower rolePower : current) {
            currentByApiId.put(rolePower.getOptApiId(), rolePower);
        }
        for (Map.Entry<String, String> entry : requestedScopes.entrySet()) {
            assertWritableScope(entry.getKey(), entry.getValue());
        }

        Set<String> affectedApiIds = new LinkedHashSet<>();
        for (String apiId : managedApiIds) {
            RolePower oldPower = currentByApiId.get(apiId);
            if (!requestedScopes.containsKey(apiId)) {
                if (oldPower != null) {
                    rolePowerDao.deleteObject(oldPower);
                    affectedApiIds.add(apiId);
                }
                continue;
            }
            String nextScope = requestedScopes.get(apiId);
            if (oldPower != null && Objects.equals(oldPower.getOptScopeCodes(), nextScope)) {
                continue;
            }
            RolePower nextPower = new RolePower();
            nextPower.setRoleCode(roleCode);
            nextPower.setOptApiId(apiId);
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
        boolean builtInRole = Strings.CS.equalsAny(roleCode,
            ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS);
        if ((!builtInRole && !Objects.equals(applicationInfo.getTopUnit(), roleInfo.getTopUnit()))
            || (!builtInRole && StringUtils.isNotBlank(roleInfo.getApplicationId())
                && !Objects.equals(applicationId, roleInfo.getApplicationId()))) {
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

    private static Map<String, String> normalizeRequestedPowers(
        String roleCode, List<RoleApiPowerItem> powers, Set<String> managedApiIds) {
        Map<String, String> result = new LinkedHashMap<>();
        if (powers == null) {
            return result;
        }
        for (RoleApiPowerItem item : powers) {
            if (item == null || StringUtils.isBlank(item.getOptApiId())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.role_api_power_blank_api_id"));
            }
            String apiId = item.getOptApiId().trim();
            if (!managedApiIds.contains(apiId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.role_api_power_unmanaged_api", apiId));
            }
            if (result.containsKey(apiId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.role_api_power_duplicate_api",
                        roleCode, apiId));
            }
            result.put(apiId, item.getOptScopeCodes());
        }
        return result;
    }

    /**
     * 校验写入的 OPT_SCOPE_CODES：空（未启用）与 all（显式全量）直接放行；
     * 逗号分隔的 scope code 列表中每一项都必须是 F_OPT_DATA_SCOPE 中已定义的数据范围。
     */
    private void assertWritableScope(String apiId, String nextScope) {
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
        }
    }

    private static RoleApiPowerSyncResult buildRoleApiPowerResult(
        String roleCode, String applicationId, List<RolePower> powers) {
        List<RoleApiPowerItem> items = new ArrayList<>();
        if (powers != null) {
            powers.stream()
                .sorted(Comparator.comparing(RolePower::getOptApiId))
                .forEach(power -> {
                    RoleApiPowerItem item = new RoleApiPowerItem();
                    item.setOptApiId(power.getOptApiId());
                    item.setOptScopeCodes(power.getOptScopeCodes());
                    items.add(item);
                });
        }
        RoleApiPowerSyncResult result = new RoleApiPowerSyncResult();
        result.setRoleCode(roleCode);
        result.setApplicationId(applicationId);
        result.setPowers(items);
        result.setFingerprint(fingerprint(items));
        return result;
    }

    private static String fingerprint(List<RoleApiPowerItem> items) {
        StringBuilder canonical = new StringBuilder();
        for (RoleApiPowerItem item : items) {
            canonical.append(item.getOptApiId()).append('\u0000')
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
        if (userRole.getCreateTime() == null) {
            userRole.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        userRoleDao.mergeObject(userRole);
        CodeRepositoryCache.evictCache("RoleUser", userRole.getTopUnit());
        SecurityMetadata.evictUserPowerInfo(userRole.getUserCode());
    }

    @Override
    public UserRole getUserRoleById(String userCode, String roleCode) {
        return userRoleDao.getUserRoleById(userCode, roleCode);
    }

    @Override
    public void deleteUserRole(String userCode, String roleCode) {
        UserRole userRole = getUserRoleById(userCode, roleCode);
        userRoleDao.deleteUserRoleById(userCode, roleCode);
        CodeRepositoryCache.evictCache("RoleUser", userRole.getTopUnit());
        SecurityMetadata.evictUserPowerInfo(userRole.getUserCode());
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
                        " where b.TOP_UNIT = ?  and b.APPLICATION_ID = ? and a.USER_CODE = ? ",
                new Object[]{topUnit, applicationId, userCode});
    }
}
