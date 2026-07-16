package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@Transactional(rollbackFor = Exception.class)
public class RolePowerManagerImpl implements RolePowerManager {

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private RoleInfoDao roleInfoDao;

    @Autowired
    private UserRoleDao userRoleDao;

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
