package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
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
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.RoleApiPowerSyncRequest;
import net.locode.platform.system.dto.RoleApiPowerSyncResult;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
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
@RequestMapping("/sys/power")
public class RolePowerController extends BaseController {

    @Autowired
    private RolePowerManager rolePowerManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    private void checkUserEditRolePower(String topUnit, String applicationId, UserInfo userInfo){
        if(SecurityMetadata.isTenantAdmin(topUnit, userInfo.getUserCode())  ||
                SecurityMetadata.isApplicationDeveloper( topUnit, applicationId, userInfo.getUserCode())){
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.no_role_maintain_power", topUnit));
    }

    // 角色管理接口
    @PostMapping("/role")
    @WrapUpResponseBody
    @Operation(summary = "新增角色")
    @RecordOperationLog(content = "创建角色：{roleInfo.roleName}", module = "rolePower", method = "create", topUnit = "roleInfo.topUnit")
    public void saveRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        if(StringUtils.isBlank(roleInfo.getTopUnit())){
            throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                    I18nSupport.getMessage("error.611.role_topunit_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkUserEditRolePower(roleInfo.getTopUnit(), roleInfo.getApplicationId(), currentUser);
        roleInfo.setCreator(currentUser.getUserCode());
        roleInfo.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.saveRole(roleInfo);
    }

    @PutMapping("/role")
    @WrapUpResponseBody
    @Operation(summary = "更新角色")
    @RecordOperationLog(content = "修改角色：{roleInfo.roleName}", module = "rolePower", method = "update", topUnit = "roleInfo.topUnit")
    public void updateRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkUserEditRolePower(roleInfo.getTopUnit(), roleInfo.getApplicationId(), currentUser);
        roleInfo.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.updateRole(roleInfo);
    }


    @DeleteMapping("/role/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除角色")
    public void deleteRole(@PathVariable String roleCode, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        checkUserEditRolePower(roleInfo.getTopUnit(), roleInfo.getApplicationId(), currentUser);
        rolePowerManager.deleteRole(roleCode);
        OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(roleInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除角色：" + roleInfo.getRoleName() + "(" + roleCode + ")"));
    }

    @GetMapping("/role/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "获取角色信息")
    @CertificateFilter(topUnit = "topUnit")
    public RoleInfo getRoleByCode(@PathVariable String roleCode, String topUnit) {
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if(roleInfo==null || (!roleInfo.getTopUnit().equals(topUnit) && !ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit))){
            return null;
        }
        return roleInfo;
    }

    @GetMapping("/topUnitRole/{topUnit}")
    @WrapUpResponseBody
    @Operation(summary = "按租户查询角色")
    @CertificateFilter(topUnit = "topUnit")
    public List<RoleInfo> listRolesByUnit(@PathVariable String topUnit, @RequestParam(required = false) String roleType) {
        return rolePowerManager.listRolesByTopUnit(topUnit, roleType);
    }

    @GetMapping("/appRole/{applicationId}")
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
    @PostMapping("/rolePower")
    @WrapUpResponseBody
    @Operation(summary = "添加角色权限")
    @CertificateFilter(topUnit = "topUnit")
    @RecordOperationLog(content = "添加角色权限：{rolePower.roleCode}", module = "rolePower", method = "addPower", topUnit = "topUnit")
    public void saveRolePower(@RequestBody RolePower rolePower, String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(rolePower.getRoleCode());
        if(roleInfo==null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        OptApiInfo optApiInfo = optApiInfoManager.getOptApiInfo(rolePower.getOptApiId());
        if(optApiInfo==null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("dde.604.api_not_found", rolePower.getOptApiId()));
        }
        String applicationId = roleInfo.getApplicationId();
        if(Strings.CS.equalsAny(rolePower.getRoleCode(), ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS)){
            if(StringUtils.isBlank(topUnit)){
                throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                        I18nSupport.getMessage("error.611.builtin_role_topunit_required"));
            }
            applicationId = optApiInfo.getApplicationId();
        }else{
            topUnit = roleInfo.getTopUnit();
        }
        checkUserEditRolePower(topUnit, applicationId, currentUser);
        rolePower.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.saveRolePower(rolePower);
    }

    @DeleteMapping("/rolePower/{roleCode}/{optApiId}")
    @WrapUpResponseBody
    @Operation(summary = "删除角色权限")
    public void deleteRolePower(@PathVariable String roleCode, @PathVariable String optApiId, String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if(roleInfo==null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        if(Strings.CS.equalsAny(roleCode, ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS)){
            if(StringUtils.isBlank(topUnit)){
                throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                        I18nSupport.getMessage("error.611.builtin_role_topunit_required"));
            }
        }else{
            topUnit = roleInfo.getTopUnit();
        }
        checkUserEditRolePower(topUnit, roleInfo.getApplicationId(), currentUser);
        rolePowerManager.deleteRolePower(roleCode, optApiId);
        OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("deletePower")
            .user(currentUser.getUserCode())
            .topUnit(topUnit)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除角色权限：" + roleCode));
    }

    @GetMapping("/rolePower/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询角色的所有权限")
    @CertificateFilter(topUnit = "topUnit")
    public List<RolePower> listRolePowersByRole(@PathVariable String roleCode, String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if(Strings.CS.equalsAny(roleCode, ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS)){
            if(StringUtils.isBlank(topUnit)){
                throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                        I18nSupport.getMessage("error.611.builtin_role_topunit_required"));
            }
        }else{
            topUnit = roleInfo.getTopUnit();
        }
        checkUserEditRolePower(topUnit, roleInfo.getApplicationId(), currentUser);
        return rolePowerManager.listRolePowersByRole(topUnit, roleCode);
    }

    @GetMapping("/rolePower/api/{optApiId}")
    @WrapUpResponseBody
    @Operation(summary = "查询接口的所有角色权限")
    public List<RolePower>  listRolePowersByOptApi(@PathVariable String optApiId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OptApiInfo optApiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        if(optApiInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("dde.604.api_not_found", optApiId));
        }
        SecurityMetadata.assertAdminOrDeveloper(optApiInfo.getTopUnit(),
                optApiInfo.getApplicationId(), currentUser.getUserCode());
        return rolePowerManager.listRolePowersByOptApi(optApiId);
    }

    @GetMapping("/rolePower/{roleCode}/application/{applicationId}")
    @WrapUpResponseBody
    @Operation(summary = "查询角色在应用下的接口数据权限")
    public RoleApiPowerSyncResult getRoleApiPowers(
            @PathVariable String roleCode,
            @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if (roleInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        boolean builtInRole = Strings.CS.equalsAny(roleCode,
            ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS);
        if (applicationInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (!builtInRole && !applicationInfo.getTopUnit().equals(roleInfo.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                    I18nSupport.getMessage("error.611.role_not_in_application", roleCode, applicationId));
        }
        checkUserEditRolePower(applicationInfo.getTopUnit(), applicationInfo.getApplicationId(), currentUser);
        return rolePowerManager.getRoleApiPowers(roleCode, applicationId);
    }

    @PutMapping("/rolePower/{roleCode}/application/{applicationId}")
    @WrapUpResponseBody
    @Operation(summary = "原子同步角色在应用下的接口数据权限")
    public RoleApiPowerSyncResult syncRoleApiPowers(
            @PathVariable String roleCode,
            @PathVariable String applicationId,
            @RequestBody RoleApiPowerSyncRequest syncRequest,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if (roleInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        boolean builtInRole = Strings.CS.equalsAny(roleCode,
            ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS);
        if (applicationInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (!builtInRole && !applicationInfo.getTopUnit().equals(roleInfo.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                    I18nSupport.getMessage("error.611.role_not_in_application", roleCode, applicationId));
        }
        checkUserEditRolePower(applicationInfo.getTopUnit(), roleInfo.getApplicationId(), currentUser);
        RoleApiPowerSyncResult result = rolePowerManager.syncRoleApiPowers(
            roleCode, applicationId, currentUser.getUserCode(), syncRequest);
        OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("syncApiDataPower")
            .user(currentUser.getUserCode())
            .topUnit(applicationInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("同步角色接口数据权限：" + roleCode));
        return result;
    }

    // 用户角色管理接口
    @PostMapping("/userRole")
    @WrapUpResponseBody
    @Operation(summary = "添加用户角色")
    @CertificateFilter(topUnit = "userRole.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN)
    @RecordOperationLog(content = "添加用户角色：{userRole.userCode}", module = "rolePower", method = "addUserRole", topUnit = "userRole.topUnit")
    public void saveUserRole(@RequestBody UserRole userRole, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        userRole.setCreator(currentUser.getUserCode());
        rolePowerManager.saveUserRole(userRole);
    }

    @DeleteMapping("/userRole/{userCode}/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除用户角色")
    public void deleteUserRole(@PathVariable String userCode, @PathVariable String roleCode, HttpServletRequest request) {
        UserRole userRole = rolePowerManager.getUserRoleById(userCode, roleCode);
        if(userRole==null) return;
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertOrganizeAdmin(userRole.getTopUnit(), currentUser.getUserCode());
        rolePowerManager.deleteUserRole(userCode, roleCode);
        OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("deleteUserRole")
            .user(currentUser.getUserCode())
            .topUnit(userRole.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除用户角色：" + userCode + " - " + roleCode));
    }

    @GetMapping("/userRole/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询用户的所有角色")
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listUserRolesByUser(@PathVariable String userCode, String topUnit) {
        JSONArray userRoles = rolePowerManager.listUserRoleInfoByUser(topUnit, null, userCode);
        return DictionaryMapUtils.mapJsonArray(topUnit, userRoles,
                DictionaryMapUtils.getDictionaryMapColumns(UserRole.class));
    }

    @GetMapping("/roleUser/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询角色的所有用户")
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listUserRolesByRole(@PathVariable String roleCode, String topUnit) {
        JSONArray userRoles = rolePowerManager.listRoleUserByRole(roleCode);
        return DictionaryMapUtils.mapJsonArray(topUnit, userRoles,
                DictionaryMapUtils.getDictionaryMapColumns(UserRole.class));
    }

}
