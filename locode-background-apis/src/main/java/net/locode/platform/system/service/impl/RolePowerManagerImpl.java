package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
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
        // 先删除相关的权限和用户角色关系
        rolePowerDao.deleteRolePowersByRole(roleCode);
        userRoleDao.deleteUserRoleByRoleCode(roleCode);
        // 再删除角色本身
        roleInfoDao.deleteObjectById(roleCode);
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
    }

    @Override
    public void deleteRolePower(String roleCode, String optApiId) {
        RolePower pk = new RolePower();
        pk.setRoleCode(roleCode);
        pk.setOptApiId(optApiId);
        rolePowerDao.deleteObject(pk);
    }

    @Override
    public List<RolePower> listRolePowersByRole(String roleCode) {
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
    }

    @Override
    public UserRole getUserRoleById(String userCode, String roleCode) {
        return userRoleDao.getUserRoleById(userCode, roleCode);
    }

    @Override
    public void deleteUserRole(String userCode, String roleCode) {
        userRoleDao.deleteUserRoleById(userCode, roleCode);
    }

    @Override
    public List<UserRole> listUserRolesByUser(String topUnit, String userCode) {
        return userRoleDao.listObjectsByProperties(Map.of("userCode", userCode));
    }

    @Override
    public List<UserRole> listUserRolesByRole(String roleCode) {
        return userRoleDao.listRoleUsers(roleCode);
    }

}
