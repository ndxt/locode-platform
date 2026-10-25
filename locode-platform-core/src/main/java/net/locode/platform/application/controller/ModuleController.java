package net.locode.platform.application.controller;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dto.MenuMutationRequest;
import net.locode.platform.application.dto.MenuSnapshot;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 模块定义接口。
 */
@Tag(name = "应用模块管理", description = "应用模块信息维护、设计文档、表结构设计")
@Controller
@RequestMapping("/app/module")
public class ModuleController extends BaseController {
    @Autowired private ProjectWriteGateManager projectWriteGateManager;
    @Autowired private ProjectWriteTargetResolver projectWriteTargetResolver;


    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ApplicationManager applicationManager;

    private ApplicationInfo assertMenuDeveloper(String applicationId, UserInfo user) {
        ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);
        if (application == null || !"T".equals(application.getAppStatus())
                || StringUtils.isBlank(application.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertTenantUser(application.getTopUnit(), user.getUserCode());
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, user.getUserCode());
        return application;
    }

    @Operation(summary = "获取可编辑菜单快照", description = "读取当前应用完整业务模块目录，包括隐藏菜单及服务端内容指纹")
    @GetMapping("/menu/{applicationId}")
    @WrapUpResponseBody
    public MenuSnapshot getMenuSnapshot(@PathVariable String applicationId, HttpServletRequest request) {
        String targetApplicationId = ArtifactIdentity.normalize(applicationId);
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        assertMenuDeveloper(targetApplicationId, user);
        return moduleManager.getMenuSnapshot(targetApplicationId);
    }

    @Operation(summary = "原子提交菜单变更", description = "按项目代数和完整菜单内容指纹校验，批量创建、局部修改和删除业务模块")
    @PutMapping("/menu/{applicationId}")
    @WrapUpResponseBody
    @Transactional
    public MenuSnapshot mutateMenus(@PathVariable String applicationId,
            @RequestBody MenuMutationRequest command, HttpServletRequest request) {
        String targetApplicationId = ArtifactIdentity.normalize(applicationId);
        String expectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        return projectWriteGateManager.execute(targetApplicationId, expectedGeneration, user,
                ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                    assertMenuDeveloper(targetApplicationId, user);
                    MenuSnapshot result = moduleManager.mutateMenus(targetApplicationId, command, user);
                    if (!result.getFingerprint().equals(command.getExpectedFingerprint())) {
                        projectWriteGateManager.markChanged(targetApplicationId);
                    }
                    return result;
                });
    }

    private ModuleInfo checkModuleAndPower(String moduleId, UserInfo currentUser, boolean needDeveloper) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.module_not_found"));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.application_not_found"));
        }
        if(needDeveloper) {
            SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                    moduleInfo.getApplicationId(), currentUser.getUserCode());
        }else{
            SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(),
                    currentUser.getUserCode());
        }
        return moduleInfo;
    }

    /**
     * 1. 新建一个模块
     */
    @Operation(summary = "新建模块", description = "创建模块基础信息")
    @PostMapping
    @WrapUpResponseBody
    @Transactional
    public ModuleInfo createModule(
            @Parameter(description = "模块信息") @RequestBody ModuleInfo moduleInfo,
            HttpServletRequest request) {
        moduleInfo.setApplicationId(ArtifactIdentity.normalize(moduleInfo.getApplicationId()));
        moduleInfo.setModuleId(ArtifactIdentity.normalize(moduleInfo.getModuleId()));
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.creationApplication(moduleInfo.getApplicationId());
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            applicationManager.checkApplicationDeveloper(moduleInfo.getApplicationId(), currentUser.getUserCode());
            ApplicationInfo appInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
            ModuleInfo result = moduleManager.createModule(moduleInfo, currentUser);
            OperationLogCenter.log(OperationLog.create()
                .module("appModule").method("create")
                .user(currentUser.getUserCode())
                .topUnit(appInfo != null ? appInfo.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("创建模块：" + moduleInfo.getModuleName()));
            projectWriteGateManager.markChanged(writeApplicationId);
            return result;

        });
    }

    /**
     * 2. 删除一个模块
     */
    @Operation(summary = "删除模块", description = "删除指定模块")
    @DeleteMapping("/{moduleId}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteModule(
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        String targetModuleId = ArtifactIdentity.normalize(moduleId);
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", targetModuleId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", targetModuleId, request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            ModuleInfo moduleInfo = checkModuleAndPower(targetModuleId, currentUser, true);
            moduleManager.deleteModule(moduleInfo);
            OperationLogCenter.log(OperationLog.create()
                .module("appModule").method("delete")
                .user(currentUser.getUserCode())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("删除模块：" + moduleInfo.getModuleName() + "(" + targetModuleId + ")"));
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    /**
     * 3. 获取一个模块
     */
    @Operation(summary = "获取模块", description = "获取指定模块信息")
    @GetMapping("/{moduleId}")
    @WrapUpResponseBody
    public ModuleInfo getModule(
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return checkModuleAndPower(moduleId, currentUser, true);
    }

    /**
     * 4. 修改模块基本信息
     */
    @Operation(summary = "修改模块信息", description = "更新模块的基础信息")
    @PutMapping
    @WrapUpResponseBody
    @Transactional
    public ResponseData updateModule(
            @Parameter(description = "模块信息") @RequestBody ModuleInfo moduleInfo,
            HttpServletRequest request) {
        moduleInfo.setModuleId(ArtifactIdentity.normalize(moduleInfo.getModuleId()));
        moduleInfo.setApplicationId(ArtifactIdentity.normalize(moduleInfo.getApplicationId()));
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleInfo.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleInfo.getModuleId(), request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            ModuleInfo dbModule = checkModuleAndPower(moduleInfo.getModuleId(), currentUser, true);
            moduleManager.updateModuleInfo(dbModule, moduleInfo, currentUser);
            ApplicationInfo appInfo = applicationManager.getApplicationInfoById(dbModule.getApplicationId());
            OperationLogCenter.log(OperationLog.create()
                .module("appModule").method("update")
                .user(currentUser.getUserCode())
                .topUnit(appInfo != null ? appInfo.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("修改模块：" + moduleInfo.getModuleName()));
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    /**
     * 9. 按应用获取模块列表（树状结构）
     */
    @Operation(summary = "按应用获取模块列表", description = "获取应用下的模块树")
    @GetMapping("/list/{applicationId}")
    @WrapUpResponseBody
    public List<ModuleInfo> listModulesByApp(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId, String onlyMenu,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        return moduleManager.listModulesByApp(applicationId, BooleanBaseOpt.castObjectToBoolean(onlyMenu, false));
    }

    /**
     * 10. 获取子功能（层级获取、树状结构）
     */
    @Operation(summary = "获取指定目录下的子模块列表", description = "获取指定目录下的子模块列表")
    @GetMapping("/subModules/{parentModuleId}")
    @WrapUpResponseBody
    public List<ModuleInfo> listSubModules(
            @Parameter(description = "父目录ID", required = true) @PathVariable String parentModuleId, String onlyMenu,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModuleAndPower(parentModuleId, currentUser, false);
        return moduleManager.listSubModules(parentModuleId, BooleanBaseOpt.castObjectToBoolean(onlyMenu, false));
    }
}
