package net.locode.platform.application.controller;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import org.springframework.transaction.annotation.Transactional;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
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
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.creationApplication(moduleInfo.getApplicationId(), moduleInfo.getPreModuleId());
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertCreationScope(writeApplicationId, moduleInfo.getApplicationId(), moduleInfo.getPreModuleId());
            moduleInfo.setApplicationId(writeApplicationId);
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
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleId, request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            ModuleInfo moduleInfo = checkModuleAndPower(moduleId, currentUser, true);
            moduleManager.deleteModule(moduleInfo);
            OperationLogCenter.log(OperationLog.create()
                .module("appModule").method("delete")
                .user(currentUser.getUserCode())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("删除模块：" + moduleInfo.getModuleName() + "(" + moduleId + ")"));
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
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleInfo.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleInfo.getModuleId(), request);
            if (moduleInfo.getPreModuleId() != null && !moduleInfo.getPreModuleId().isBlank())
                projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleInfo.getPreModuleId(), request);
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
