package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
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

    // 角色管理接口
    @PostMapping("/save")
    @WrapUpResponseBody
    @Operation(summary = "新增角色")
    @CertificateFilter(topUnit = "roleInfo.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public void saveRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        roleInfo.setCreator(currentUser.getUserCode());
        roleInfo.setLastUpdator(currentUser.getUserCode());
        roleInfo.setRoleType("D");//租户全局角色
        rolePowerManager.saveRole(roleInfo);
    }

    @PostMapping("/save/app")
    @WrapUpResponseBody
    @Operation(summary = "新增角色")
    @CertificateFilter(topUnit = "roleInfo.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER,
            projectId = "roleInfo.applicationId")
    public void saveApplicationRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        roleInfo.setCreator(currentUser.getUserCode());
        roleInfo.setLastUpdator(currentUser.getUserCode());
        roleInfo.setRoleType("S");// 业务系统角色
        rolePowerManager.saveRole(roleInfo);
    }

    @PutMapping("/update")
    @ResponseBody
    @Operation(summary = "更新角色")
    public ResponseData updateRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        roleInfo.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.updateRole(roleInfo);
        return ResponseData.successResponse;
    }

    @DeleteMapping("/delete/{roleCode}")
    @ResponseBody
    @Operation(summary = "删除角色")
    public ResponseData deleteRole(@PathVariable String roleCode) {
        rolePowerManager.deleteRole(roleCode);
        return ResponseData.successResponse;
    }

    @GetMapping("/get/{roleCode}")
    @ResponseBody
    @Operation(summary = "获取角色信息")
    public ResponseData getRoleByCode(@PathVariable String roleCode) {
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        return ResponseData.makeResponseData(roleInfo);
    }

    @GetMapping("/list/unit/{topUnit}")
    @ResponseBody
    @Operation(summary = "按租户查询角色")
    public ResponseData listRolesByUnit(@PathVariable String topUnit, @RequestParam(required = false) String roleType) {
        List<RoleInfo> roles = rolePowerManager.listRolesByTopUnit(topUnit, roleType);
        return ResponseData.makeResponseData(roles);
    }

    @GetMapping("/list/app/{applicationId}")
    @ResponseBody
    @Operation(summary = "按应用查询角色")
    public ResponseData listRolesByApplication(@PathVariable String applicationId) {
        List<RoleInfo> roles = rolePowerManager.listRolesByApplication(applicationId);
        return ResponseData.makeResponseData(roles);
    }


    // 角色权限管理接口
    @PostMapping("/power/save")
    @ResponseBody
    @Operation(summary = "添加角色权限")
    public ResponseData saveRolePower(@RequestBody RolePower rolePower, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        rolePower.setUpdator(currentUser.getUserCode());
        rolePowerManager.saveRolePower(rolePower);
        return ResponseData.successResponse;
    }

    @DeleteMapping("/power/delete/{roleCode}/{optApiId}")
    @ResponseBody
    @Operation(summary = "删除角色权限")
    public ResponseData deleteRolePower(@PathVariable String roleCode, @PathVariable String optApiId) {
        rolePowerManager.deleteRolePower(roleCode, optApiId);
        return ResponseData.successResponse;
    }

    @GetMapping("/power/list/role/{roleCode}")
    @ResponseBody
    @Operation(summary = "查询角色的所有权限")
    public ResponseData listRolePowersByRole(@PathVariable String roleCode) {
        List<RolePower> rolePowers = rolePowerManager.listRolePowersByRole(roleCode);
        return ResponseData.makeResponseData(rolePowers);
    }

    @GetMapping("/power/list/api/{optApiId}")
    @ResponseBody
    @Operation(summary = "查询接口的所有角色权限")
    public ResponseData listRolePowersByOptApi(@PathVariable String optApiId) {
        List<RolePower> rolePowers = rolePowerManager.listRolePowersByOptApi(optApiId);
        return ResponseData.makeResponseData(rolePowers);
    }


    // 用户角色管理接口
    @PostMapping("/user/save")
    @ResponseBody
    @Operation(summary = "添加用户角色")
    public ResponseData saveUserRole(@RequestBody UserRole userRole, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        userRole.setCreator(currentUser.getUserCode());
        rolePowerManager.saveUserRole(userRole);
        return ResponseData.successResponse;
    }

    @DeleteMapping("/user/delete/{userCode}/{roleCode}")
    @ResponseBody
    @Operation(summary = "删除用户角色")
    public ResponseData deleteUserRole(@PathVariable String userCode, @PathVariable String roleCode) {
        rolePowerManager.deleteUserRole(userCode, roleCode);
        return ResponseData.successResponse;
    }

    @GetMapping("/user/list/user/{userCode}")
    @ResponseBody
    @Operation(summary = "查询用户的所有角色")
    public ResponseData listUserRolesByUser(@PathVariable String userCode, String topUnit) {
        List<UserRole> userRoles = rolePowerManager.listUserRolesByUser(topUnit, userCode);
        return ResponseData.makeResponseData(userRoles);
    }

    @GetMapping("/user/list/role/{roleCode}")
    @ResponseBody
    @Operation(summary = "查询角色的所有用户")
    public ResponseData listUserRolesByRole(@PathVariable String roleCode) {
        List<UserRole> userRoles = rolePowerManager.listUserRolesByRole(roleCode);
        return ResponseData.makeResponseData(userRoles);
    }

}
