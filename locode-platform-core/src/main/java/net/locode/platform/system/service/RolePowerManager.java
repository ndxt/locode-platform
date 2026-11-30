package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.system.dto.RoleApiPowerSyncRequest;
import net.locode.platform.system.dto.RoleApiPowerSyncResult;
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

    List<RoleInfo> listRolesByApplication(String applicationId, String topUnit);

    List<RoleInfo> listAssignableRolesByApplication(String applicationId, String topUnit);

    // 角色权限管理接口
    void saveRolePower(RolePower rolePower);

    void deleteRolePower(String roleCode, String powerType, String optApiId);

    ApplicationInfo getPowerApplication(String powerType, String optApiId);

    List<RolePower> listRolePowersByRole(String topUnit, String roleCode);

    List<RolePower> listRolePowersByTarget(String powerType, String optApiId);

    RoleApiPowerSyncResult getRoleApiPowers(String roleCode, String applicationId);

    RoleApiPowerSyncResult syncRoleApiPowers(String roleCode, String applicationId,
                                             String lastUpdator,
                                             RoleApiPowerSyncRequest request);

    // 用户角色关系管理接口
    void saveUserRole(UserRole userRole);

    void saveApplicationUserRole(String applicationId, UserRole userRole);

    void deleteApplicationUserRole(String applicationId, String topUnit, String userCode, String roleCode);

    UserRole getUserRoleById(String userCode, String roleCode);

    void deleteUserRole(String userCode, String roleCode);

    JSONArray listRoleUserByRole(String roleCode);

    JSONArray listUserRoleInfoByUser(String topUnit, String applicationId, String userCode);

}
