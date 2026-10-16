package net.locode.platform.dde.controller;


import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.dde.service.OptDataScopeManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 */
@Tag(name ="接口数据操作范围维护，用于权限和角色关联")
@RestController
@RequestMapping(value = "/dde/optScope")
public class OptScopeController extends DoApiController {
    @Autowired private ProjectWriteGateManager projectWriteGateManager;
    @Autowired private ProjectWriteTargetResolver projectWriteTargetResolver;

    @Autowired
    private OptDataScopeManager optDataScopeManager;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ApplicationManager applicationManager;

    private String checkOptModulePowerAndGetTopUnit(String moduleId, UserInfo currentUser) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.module_not_found", moduleId));
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        assert applicationInfo != null;
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                moduleInfo.getApplicationId(), currentUser.getUserCode());
        return applicationInfo.getTopUnit();
    }

    @Operation(summary = "新增数据权限范围", description = "创建新的数据权限范围")
    @PostMapping
    @WrapUpResponseBody
    @Transactional
    public OptDataScope createOptDataScope(
            @Parameter(description = "数据权限范围信息", required = true) @RequestBody OptDataScope optDataScope,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", optDataScope.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", optDataScope.getModuleId(), request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            String topUnit = checkOptModulePowerAndGetTopUnit(optDataScope.getModuleId(), currentUser);
            optDataScope.setLastUpdator(currentUser.getUserCode());
            OptDataScope result = optDataScopeManager.createOptDataScope(optDataScope);
            OperationLogCenter.log(OperationLog.create()
                .module("dataScope").method("create")
                .user(currentUser.getUserCode())
                .topUnit(topUnit).loginIp(WebOptUtils.getRequestAddr(request))
                .content("创建数据权限范围：" + optDataScope.getOptScopeCode()));
            projectWriteGateManager.markChanged(writeApplicationId);
            return result;

        });
    }

    @Operation(summary = "修改数据权限范围", description = "更新已有的数据权限范围")
    @PutMapping
    @WrapUpResponseBody
    @Transactional
    public OptDataScope updateOptDataScope(
            @Parameter(description = "数据权限范围信息", required = true) @RequestBody OptDataScope optDataScope,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("data-scope", optDataScope.getOptScopeCode(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "data-scope", optDataScope.getOptScopeCode(), request);
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", optDataScope.getModuleId(), request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            String topUnit = checkOptModulePowerAndGetTopUnit(optDataScope.getModuleId(), currentUser);
            optDataScope.setLastUpdator(currentUser.getUserCode());
            OptDataScope result = optDataScopeManager.updateOptDataScope(optDataScope);
            OperationLogCenter.log(OperationLog.create()
                .module("dataScope").method("update")
                .user(currentUser.getUserCode())
                .topUnit(topUnit).loginIp(WebOptUtils.getRequestAddr(request))
                .content("修改数据权限范围：" + optDataScope.getOptScopeCode()));
            projectWriteGateManager.markChanged(writeApplicationId);
            return result;

        });
    }

    @Operation(summary = "删除数据权限范围", description = "删除指定的数据权限范围")
    @DeleteMapping("/{optScopeCode}")
    @WrapUpResponseBody
    @Transactional
    public void deleteOptDataScope(
            @Parameter(description = "数据权限代码", required = true) @PathVariable String optScopeCode,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("data-scope", optScopeCode, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "data-scope", optScopeCode, request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            OptDataScope optDataScope = optDataScopeManager.getOptDataScope(optScopeCode);
            String topUnit = checkOptModulePowerAndGetTopUnit(optDataScope.getModuleId(), currentUser);
            optDataScopeManager.deleteOptDataScope(optScopeCode);
            OperationLogCenter.log(OperationLog.create()
                .module("dataScope").method("delete")
                .user(currentUser.getUserCode())
                .topUnit(topUnit)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("删除数据权限范围：" + optScopeCode));

            projectWriteGateManager.markChanged(writeApplicationId);
            return null;
        });
    }

    @Operation(summary = "按模块查询数据权限范围", description = "根据模块ID查询数据权限范围列表")
    @GetMapping("/module/{moduleId}")
    @WrapUpResponseBody
    public List<OptDataScope> listOptDataScopesByModule(
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkOptModulePowerAndGetTopUnit(moduleId, currentUser);
        return optDataScopeManager.listOptDataScopesByModule(moduleId);
    }

    @Operation(summary = "按应用查询数据权限范围", description = "列出应用下所有模块的数据权限范围，供角色授权界面选择")
    @GetMapping("/application/{applicationId}")
    @WrapUpResponseBody
    public List<OptDataScope> listOptDataScopesByApplication(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(applicationInfo.getAppStatus())
                || StringUtils.isBlank(applicationInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("dde.604.application_not_found", applicationId));
        }
        SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                applicationId, currentUser.getUserCode());
        return optDataScopeManager.listOptDataScopesByApplication(applicationId);
    }
}
