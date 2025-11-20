package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 权限管理接口
 * 对应老系统的 RoleInfoController 和 UserRoleController
 * @author codefan@sina.com
 */
@Tag(name = "权限管理接口", description = "新建角色、修改角色、删除角色、给用户添加角色")
@Controller
@RequestMapping("/api/role")
public class RolePowerController extends BaseController {

    @Autowired
    private RolePowerManager rolePowerManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    private void checkUserEditRolePower(RoleInfo roleInfo, UserInfo userInfo){
        if(SecurityMetadata.isUserTenantAdmin(roleInfo.getTopUnit(), userInfo.getUserCode())){
            return;
        }
        if("S".equals(roleInfo.getRoleType()) && SecurityMetadata.isUserApplicationDeveloper(
                roleInfo.getTopUnit(), roleInfo.getApplicationId(), userInfo.getUserCode())){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                "用户在租户："+roleInfo.getTopUnit()+"下，没有维护角色的权限！ ");
    }

    // 角色管理接口
    @PostMapping("/save")
    @WrapUpResponseBody
    @Operation(summary = "新增角色")
    public void saveRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkUserEditRolePower(roleInfo, currentUser);
        roleInfo.setCreator(currentUser.getUserCode());
        roleInfo.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.saveRole(roleInfo);
    }

    @PutMapping("/update")
    @WrapUpResponseBody
    @Operation(summary = "更新角色")
    public void updateRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkUserEditRolePower(roleInfo, currentUser);
        roleInfo.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.updateRole(roleInfo);
    }


    @DeleteMapping("/delete/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除角色")
    public void deleteRole(@PathVariable String roleCode, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        checkUserEditRolePower(roleInfo, currentUser);
        rolePowerManager.deleteRole(roleCode);
    }

    @GetMapping("/get/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "获取角色信息")
    @CertificateFilter(topUnit = "topUnit")
    public RoleInfo getRoleByCode(@PathVariable String roleCode, String topUnit) {
        return rolePowerManager.getRoleByCode(roleCode);
    }

    @GetMapping("/list/unit/{topUnit}")
    @WrapUpResponseBody
    @Operation(summary = "按租户查询角色")
    @CertificateFilter(topUnit = "topUnit")
    public List<RoleInfo> listRolesByUnit(@PathVariable String topUnit, @RequestParam(required = false) String roleType) {
        return rolePowerManager.listRolesByTopUnit(topUnit, roleType);
    }

    @GetMapping("/list/app/{applicationId}")
    @WrapUpResponseBody
    @Operation(summary = "按应用查询角色")
    @CertificateFilter(topUnit = "topUnit")
    public List<RoleInfo>  listRolesByApplication(@PathVariable String applicationId, String topUnit) {
        ApplicationInfo applicationInfo =  applicationManager.getApplicationInfoById(applicationId);
        assert applicationInfo != null;
        assert applicationInfo.getTopUnit().equals(topUnit);
        return rolePowerManager.listRolesByApplication(applicationId);
    }


    // 角色权限管理接口
    @PostMapping("/power/save")
    @WrapUpResponseBody
    @Operation(summary = "添加角色权限")
    public void saveRolePower(@RequestBody RolePower rolePower, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(rolePower.getRoleCode());
        checkUserEditRolePower(roleInfo, currentUser);
        rolePower.setUpdator(currentUser.getUserCode());
        rolePowerManager.saveRolePower(rolePower);
    }

    @DeleteMapping("/power/delete/{roleCode}/{optApiId}")
    @WrapUpResponseBody
    @Operation(summary = "删除角色权限")
    public void deleteRolePower(@PathVariable String roleCode, @PathVariable String optApiId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        checkUserEditRolePower(roleInfo, currentUser);
        rolePowerManager.deleteRolePower(roleCode, optApiId);
    }

    @GetMapping("/power/list/role/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询角色的所有权限")
    public List<RolePower> listRolePowersByRole(@PathVariable String roleCode, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        checkUserEditRolePower(roleInfo, currentUser);
        return rolePowerManager.listRolePowersByRole(roleCode);
    }

    @GetMapping("/power/list/api/{optApiId}")
    @WrapUpResponseBody
    @Operation(summary = "查询接口的所有角色权限")
    public List<RolePower>  listRolePowersByOptApi(@PathVariable String optApiId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OptApiInfo optApiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        SecurityMetadata.assertUserAdminOrDeveloper(optApiInfo.getTopUnit(),
                optApiInfo.getApplicationId(), currentUser.getUserCode());
        return rolePowerManager.listRolePowersByOptApi(optApiId);
    }

    // 用户角色管理接口
    @PostMapping("/user/save")
    @WrapUpResponseBody
    @Operation(summary = "添加用户角色")
    public void saveUserRole(@RequestBody UserRole userRole, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        userRole.setCreator(currentUser.getUserCode());
        rolePowerManager.saveUserRole(userRole);
    }

    @DeleteMapping("/user/delete/{userCode}/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除用户角色")
    public ResponseData deleteUserRole(@PathVariable String userCode, @PathVariable String roleCode) {
        rolePowerManager.deleteUserRole(userCode, roleCode);
        return ResponseData.successResponse;
    }

    @GetMapping("/user/list/user/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询用户的所有角色")
    public ResponseData listUserRolesByUser(@PathVariable String userCode, String topUnit) {
        List<UserRole> userRoles = rolePowerManager.listUserRolesByUser(topUnit, userCode);
        return ResponseData.makeResponseData(userRoles);
    }

    @GetMapping("/user/list/role/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询角色的所有用户")
    public ResponseData listUserRolesByRole(@PathVariable String roleCode) {
        List<UserRole> userRoles = rolePowerManager.listUserRolesByRole(roleCode);
        return ResponseData.makeResponseData(userRoles);
    }

}
