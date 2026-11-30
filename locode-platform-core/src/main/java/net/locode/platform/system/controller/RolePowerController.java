package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.impl.ProjectRoleWriteTargetResolver;
import net.locode.platform.dde.po.RolePower;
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
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.function.Supplier;

/**
 * 权限管理接口
 * 对应老系统的 RoleInfoController 和 UserRoleController
 * @author codefan@sina.com
 */
@Tag(name = "权限管理接口", description = "新建角色、修改角色、删除角色、给用户添加角色")
@Controller
@RequestMapping("/sys/power")
public class RolePowerController extends BaseController {
    @Autowired private ProjectWriteGateManager projectWriteGateManager;
    @Autowired private ProjectRoleWriteTargetResolver projectRoleWriteTargetResolver;

    @Autowired
    private RolePowerManager rolePowerManager;

    @Autowired
    private ApplicationManager applicationManager;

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
    @Transactional
    public RoleInfo saveRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        if(StringUtils.isBlank(roleInfo.getTopUnit())){
            throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                    I18nSupport.getMessage("error.611.role_topunit_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if (!"S".equals(roleInfo.getRoleType()) && !"D".equals(roleInfo.getRoleType())) throw invalidRoleTarget();
        boolean projectRole = "S".equals(roleInfo.getRoleType());
        Map<String, String> generations = new TreeMap<>();
        if (projectRole) {
            if (StringUtils.isBlank(roleInfo.getApplicationId())) throw invalidRoleTarget();
            generations.put(roleInfo.getApplicationId(), ProjectWriteTargetResolver.expectedGeneration(request));
        }
        else roleInfo.setApplicationId(null);
        return projectWriteGateManager.executeShared(generations, currentUser, () -> {
            if (projectRole) {
                ApplicationInfo application = applicationManager.getApplicationInfoById(roleInfo.getApplicationId());
                if (application == null || !Objects.equals(application.getTopUnit(), roleInfo.getTopUnit())) throw invalidRoleTarget();
            }
            checkUserEditRolePower(roleInfo.getTopUnit(), projectRole ? roleInfo.getApplicationId() : null, currentUser);
            roleInfo.setCreator(currentUser.getUserCode());
            roleInfo.setLastUpdator(currentUser.getUserCode());
            rolePowerManager.saveRole(roleInfo);
            if (projectRole) projectWriteGateManager.markChanged(roleInfo.getApplicationId());
            return roleInfo;
        });
    }

    @PutMapping("/role")
    @WrapUpResponseBody
    @Operation(summary = "更新角色")
    @RecordOperationLog(content = "修改角色：{roleInfo.roleName}", module = "rolePower", method = "update", topUnit = "roleInfo.topUnit")
    @Transactional
    public void updateRole(@RequestBody RoleInfo roleInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectRoleWriteTargetResolver.roleTarget(roleInfo.getRoleCode());
        executeRoleTarget(target, request, currentUser, () -> {
            RoleInfo actual = projectRoleWriteTargetResolver.lockAndAssertRoleTarget(roleInfo.getRoleCode(), target).role();
            if (!Objects.equals(roleInfo.getTopUnit(), actual.getTopUnit()) || !Objects.equals(roleInfo.getRoleType(), actual.getRoleType())
                    || "S".equals(actual.getRoleType()) && !Objects.equals(roleInfo.getApplicationId(), actual.getApplicationId())) throw invalidRoleTarget();
            checkUserEditRolePower(actual.getTopUnit(), "S".equals(actual.getRoleType()) ? actual.getApplicationId() : null, currentUser);
            roleInfo.setApplicationId(actual.getApplicationId());
            roleInfo.setLastUpdator(currentUser.getUserCode());
            rolePowerManager.updateRole(roleInfo); target.affectedApplications().forEach(projectWriteGateManager::markChanged);
            return null;
        });
    }


    @DeleteMapping("/role/{roleCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除角色")
    @Transactional
    public void deleteRole(@PathVariable String roleCode, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        var target = projectRoleWriteTargetResolver.roleTarget(roleCode);
        executeRoleTarget(target, request, currentUser, () -> {
            RoleInfo roleInfo = projectRoleWriteTargetResolver.lockAndAssertRoleTarget(roleCode, target).role();
            checkUserEditRolePower(roleInfo.getTopUnit(), "S".equals(roleInfo.getRoleType()) ? roleInfo.getApplicationId() : null, currentUser);
            rolePowerManager.deleteRole(roleCode); target.affectedApplications().forEach(projectWriteGateManager::markChanged);
            OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(roleInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除角色：" + roleInfo.getRoleName() + "(" + roleCode + ")"));
            return null;
        });
    }

    @GetMapping("/role/{roleCode}/writeState")
    @WrapUpResponseBody
    @Operation(summary = "读取角色编辑涉及的实际项目代数")
    public JSONObject roleWriteState(@PathVariable String roleCode, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        var target = projectRoleWriteTargetResolver.roleTarget(roleCode);
        checkUserEditRolePower(target.role().getTopUnit(), "S".equals(target.role().getRoleType()) ? target.role().getApplicationId() : null, user);
        JSONObject generations = new JSONObject();
        target.protectedApplications().stream().sorted().forEach(applicationId -> {
            ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);
            SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, user.getUserCode());
            generations.put(applicationId, projectWriteGateManager.projectState(applicationId).getString("generation"));
        });
        return JSONObject.of("roleCode", roleCode, "generations", generations);
    }

    @GetMapping("/application/{applicationId}/writeState")
    @WrapUpResponseBody
    @Operation(summary = "读取新角色及权限编辑的项目代数")
    public JSONObject applicationWriteState(@PathVariable String applicationId, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);
        if (application == null) throw invalidRoleTarget();
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, user.getUserCode());
        return projectWriteGateManager.projectState(applicationId);
    }

    private <T> T executeRoleTarget(ProjectRoleWriteTargetResolver.RoleTarget target, HttpServletRequest request, UserInfo user, Supplier<T> mutation) {
        Map<String, String> generations = "S".equals(target.role().getRoleType())
                ? Map.of(target.role().getApplicationId(), ProjectWriteTargetResolver.expectedGeneration(request))
                : ProjectWriteTargetResolver.expectedGenerations(request);
        if (!generations.keySet().equals(target.protectedApplications())) throw invalidRoleTarget();
        return projectWriteGateManager.executeShared(generations, user, mutation);
    }

    private static ObjectException invalidRoleTarget() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_write.target"));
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
    @Operation(summary = "查询应用专属业务角色", description = "目标应用所属租户的登录成员可读取该启用应用的专属业务角色，返回角色代码、名称等资料")
    public List<RoleInfo> listRolesByApplication(@PathVariable String applicationId, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = requireActiveMemberApplication(applicationId, user);
        return rolePowerManager.listRolesByApplication(applicationId, application.getTopUnit());
    }

    @GetMapping("/application/{applicationId}/roles")
    @WrapUpResponseBody
    @Operation(summary = "读取当前应用可授权角色目录", description = "仅包含当前应用、当前租户通用角色及公共和匿名角色")
    public List<RoleInfo> listAssignableRolesByApplication(@PathVariable String applicationId,
                                                          HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = requireActivePermissionApplication(applicationId, currentUser);
        return rolePowerManager.listAssignableRolesByApplication(applicationId, application.getTopUnit());
    }

    private ApplicationInfo requireActivePermissionApplication(String applicationId, UserInfo currentUser) {
        ApplicationInfo application = requireActiveMemberApplication(applicationId, currentUser);
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, currentUser.getUserCode());
        return application;
    }

    private ApplicationInfo requireActiveMemberApplication(String applicationId, UserInfo currentUser) {
        ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);
        if (application == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())
                || StringUtils.isBlank(application.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        return application;
    }

    private static void assertPermissionRoleApplication(RoleInfo role, ApplicationInfo application) {
        if (!role.isAssignableToApplication(application.getApplicationId(), application.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_BAD_REQUEST,
                    I18nSupport.getMessage("error.611.role_not_in_application", role.getRoleCode(), application.getApplicationId()));
        }
    }

    // 角色权限管理接口
    @PostMapping("/rolePower")
    @WrapUpResponseBody
    @Operation(summary = "添加角色权限")
    @CertificateFilter(topUnit = "topUnit")
    @RecordOperationLog(content = "添加角色权限：{rolePower.roleCode}", module = "rolePower", method = "addPower", topUnit = "topUnit")
    @Transactional
    public void saveRolePower(@RequestBody RolePower rolePower, String topUnit, HttpServletRequest request) {
        String generation = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String applicationId = projectRoleWriteTargetResolver.powerApplication(rolePower.getPowerType(), rolePower.getOptApiId());
        projectWriteGateManager.execute(applicationId, generation, currentUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
        projectRoleWriteTargetResolver.assertPowerApplication(applicationId, rolePower.getPowerType(), rolePower.getOptApiId());
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(rolePower.getRoleCode());
        if(roleInfo==null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        ApplicationInfo targetApplication = rolePowerManager.getPowerApplication(
            rolePower.getPowerType(), rolePower.getOptApiId());
        checkUserEditRolePower(targetApplication.getTopUnit(), targetApplication.getApplicationId(), currentUser);
        rolePower.setLastUpdator(currentUser.getUserCode());
        rolePowerManager.saveRolePower(rolePower);
        projectWriteGateManager.markChanged(applicationId);
        return null;
        });
    }

    @DeleteMapping("/rolePower/{roleCode}/{powerType}/{optApiId}")
    @WrapUpResponseBody
    @Operation(summary = "删除角色权限")
    @Transactional
    public void deleteRolePower(@PathVariable String roleCode, @PathVariable String powerType,
                                @PathVariable String optApiId, HttpServletRequest request) {
        String generation = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String applicationId = projectRoleWriteTargetResolver.powerApplication(powerType, optApiId);
        projectWriteGateManager.execute(applicationId, generation, currentUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
        projectRoleWriteTargetResolver.assertPowerApplication(applicationId, powerType, optApiId);
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if(roleInfo==null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        ApplicationInfo targetApplication = rolePowerManager.getPowerApplication(powerType, optApiId);
        String topUnit = targetApplication.getTopUnit();
        checkUserEditRolePower(topUnit, targetApplication.getApplicationId(), currentUser);
        rolePowerManager.deleteRolePower(roleCode, powerType, optApiId);
        OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("deletePower")
            .user(currentUser.getUserCode())
            .topUnit(topUnit)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除角色权限：" + roleCode));
        projectWriteGateManager.markChanged(applicationId);
        return null;
        });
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

    @GetMapping("/rolePower/target/{powerType}/{optApiId}")
    @WrapUpResponseBody
    @Operation(summary = "查询接口或模块的所有角色权限")
    public List<RolePower> listRolePowersByTarget(@PathVariable String powerType,
            @PathVariable String optApiId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = rolePowerManager.getPowerApplication(powerType, optApiId);
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(),
                application.getApplicationId(), currentUser.getUserCode());
        return rolePowerManager.listRolePowersByTarget(powerType, optApiId);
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
        ApplicationInfo applicationInfo = requireActivePermissionApplication(applicationId, currentUser);
        assertPermissionRoleApplication(roleInfo, applicationInfo);
        checkUserEditRolePower(applicationInfo.getTopUnit(), applicationInfo.getApplicationId(), currentUser);
        return rolePowerManager.getRoleApiPowers(roleCode, applicationId);
    }

    @PutMapping("/rolePower/{roleCode}/application/{applicationId}")
    @WrapUpResponseBody
    @Operation(summary = "原子同步角色在应用下的接口数据权限")
    @Transactional
    public RoleApiPowerSyncResult syncRoleApiPowers(
            @PathVariable String roleCode,
            @PathVariable String applicationId,
            @RequestBody RoleApiPowerSyncRequest syncRequest,
            HttpServletRequest request) {
        String generation = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return projectWriteGateManager.execute(applicationId, generation, currentUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
        RoleInfo roleInfo = rolePowerManager.getRoleByCode(roleCode);
        if (roleInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.role_not_found"));
        }
        ApplicationInfo applicationInfo = requireActivePermissionApplication(applicationId, currentUser);
        assertPermissionRoleApplication(roleInfo, applicationInfo);
        checkUserEditRolePower(applicationInfo.getTopUnit(), applicationId, currentUser);
        String beforeFingerprint = rolePowerManager.getRoleApiPowers(roleCode, applicationId).getFingerprint();
        RoleApiPowerSyncResult result = rolePowerManager.syncRoleApiPowers(
            roleCode, applicationId, currentUser.getUserCode(), syncRequest);
        OperationLogCenter.log(OperationLog.create()
            .module("rolePower").method("syncApiDataPower")
            .user(currentUser.getUserCode())
            .topUnit(applicationInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("同步角色接口数据权限：" + roleCode));
        if (!Objects.equals(beforeFingerprint, result.getFingerprint())) projectWriteGateManager.markChanged(applicationId);
        return result;
        });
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
