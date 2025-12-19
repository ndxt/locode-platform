package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserRole;

import java.util.List;

public interface RolePowerManager {

    // 角色管理接口
    void saveRole(RoleInfo roleInfo);

    void updateRole(RoleInfo roleInfo);

    void deleteRole(String roleCode);

    RoleInfo getRoleByCode(String roleCode);

    List<RoleInfo> listRolesByTopUnit(String topUnit, String roleType);

    List<RoleInfo> listRolesByApplication(String applicationId);

    // 角色权限管理接口
    void saveRolePower(RolePower rolePower);

    void deleteRolePower(String roleCode, String optApiId);

    List<RolePower> listRolePowersByRole(String roleCode);

    List<RolePower> listRolePowersByOptApi(String optApiId);

    // 用户角色关系管理接口
    void saveUserRole(UserRole userRole);

    UserRole getUserRoleById(String userCode, String roleCode);

    void deleteUserRole(String userCode, String roleCode);

    List<UserRole> listUserRolesByUser(String topUnit, String userCode);

    List<UserRole> listUserRolesByRole(String roleCode);

    JSONArray listUserRoleInfoByUser(String topUnit, String applicationId, String userCode);

}
