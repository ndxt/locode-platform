package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationConfigurationMigrationManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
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
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 应用信息控制器
 * 用于处理应用信息和资源维护相关的HTTP请求
 */
@Tag(name = "应用信息、资源维护", description = "应用信息、资源分配")
@Controller
@RequestMapping("/app/info")
public class ApplicationController  extends BaseController {

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ApplicationConfigurationMigrationManager applicationConfigurationMigrationManager;

    @Autowired
    private WorkGroupManager workGroupManager;

    /**
     * 1. 新增应用（项目）：创建项目、项目组成员、通用模块
     *
     * @return 创建后的应用信息（含生成的应用ID）
     */
    @Operation(summary = "新增应用", description = "创建新的应用项目，包括项目组成员和内置模块")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "applicationInfo.topUnit")
    public ApplicationInfo createApplication(
            @Parameter(description = "应用信息") @RequestBody ApplicationInfo applicationInfo,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo result = applicationManager.createApplication(applicationInfo, currentUser);
        OperationLogCenter.log(OperationLog.create().module("application").method("create")
                .user(currentUser.getUserCode()).topUnit(result.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request)).content("创建应用：" + result.getApplicationId()));
        return result;
    }

    /**
     * 2. 修改应用基本信息
     */
    @Operation(summary = "修改应用基本信息", description = "更新应用的基本信息")
    @PutMapping
    @WrapUpResponseBody
    public void updateApplication(
            @Parameter(description = "项目资料、appSetUp及字符串projectRevision") @RequestBody JSONObject input,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo patch = applicationPatch(input);
        applicationManager.updateApplicationInfo(patch, ProjectWriteTargetResolver.expectedGeneration(request), currentUser);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(patch.getApplicationId());
        OperationLogCenter.log(OperationLog.create().module("application").method("update")
                .user(currentUser.getUserCode()).topUnit(applicationInfo.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request)).content("修改应用：" + patch.getApplicationId()));
    }

    /**
     * 3. 删除应用
     */
    @Operation(summary = "删除应用", description = "删除指定的应用项目")
    @DeleteMapping("/{applicationId}")
    @WrapUpResponseBody
    public void deleteApplication(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "二次确认的应用ID", required = true) @RequestParam String confirmApplicationId,
            @Parameter(description = "二次确认的应用名称", required = true) @RequestParam String confirmAppName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertTenantOrSystemAdmin(applicationInfo.getTopUnit(), currentUser.getUserCode());
        if (!Strings.CS.equals(applicationId, confirmApplicationId) ||
                !Strings.CS.equals(applicationInfo.getAppName(), confirmAppName)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.application_delete_confirm_mismatch"));
        }
        applicationManager.deleteApplication(applicationId, currentUser);
        OperationLogCenter.log(OperationLog.create()
            .module("application").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(applicationInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除应用：" + applicationInfo.getAppName() + "(" + applicationId + ")"));
    }

    /**
     * 4. 获取应用列表
     */
    @Operation(summary = "获取应用列表", description = "分页获取应用列表")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public PageQueryResult<Object> listApplications(
            @Parameter(description = "租户代码") String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterParams = BaseController.collectRequestParameters(request);
        filterParams.put("userCode", SessionDataUtils.getSessionUserCode(request));
        JSONArray applications = applicationManager.listApplications(topUnit, pageDesc, filterParams);
        return PageQueryResult.createJSONArrayResult(applications, pageDesc);
    }

    /**
     * 5. 获取应用详情
     */
    @Operation(summary = "获取应用详情, 包括所有信息，用于开发只有开发人员可以调用", description = "根据应用ID获取详细信息")
    @GetMapping("/detail/{applicationId}")
    @WrapUpResponseBody
    public ApplicationInfo getApplicationDetail(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                applicationInfo.getApplicationId(), currentUser.getUserCode());
        return applicationInfo;
    }

    /**
     * 5. 获取应用详情
     */
    @Operation(summary = "获取应用运行时详情, 用于运行时没有权限限制", description = "根据应用ID获取详细信息")
    @GetMapping("/{applicationId}")
    @WrapUpResponseBody
    public ApplicationInfo getApplicationRunningInfo(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId) {
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        return applicationInfo;
    }

    /**
     * 5. 获取应用项目经理
     */
    @Operation(summary = "获取应用项目经理", description = "获取应用项目经理")
    @GetMapping("/manager/{applicationId}")
    @WrapUpResponseBody
    public Object getApplicationManager(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId, HttpServletRequest request) {
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), SessionDataUtils.assertGetSessionUserCode(request));
        List<WorkGroup> members = workGroupManager.listMembersByRole(applicationId, ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER);
        if(members==null || members.isEmpty()){
            return null;
        }
        return DictionaryMapUtils.objectToJSON(applicationInfo.getTopUnit(), members.get(0));
    }

    /**
     * 6. 修改应用前端相关配置信息
     */
    @Operation(summary = "修改应用前端配置", description = "更新应用的前端相关配置信息")
    @PutMapping("/config/{applicationId}")
    @WrapUpResponseBody
    public void updateApplicationFrontendConfig(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "appSetUp补丁与字符串expectedProjectRevision") @RequestBody JSONObject input,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        if (input == null || !(input.get("appSetUp") instanceof JSONObject)) throw invalidConfiguration();
        applicationManager.updateApplicationFrontendConfig(applicationId, input.getJSONObject("appSetUp"),
                ApplicationConfigurationFields.parseRevision(input, "expectedProjectRevision"), ProjectWriteTargetResolver.expectedGeneration(request), currentUser);
        OperationLogCenter.log(OperationLog.create()
            .module("application").method("update")
            .user(currentUser.getUserCode())
            .topUnit(applicationInfo != null ? applicationInfo.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("修改应用前端配置：" + applicationId));
    }

    @Operation(summary = "一次性项目配置迁移预检", description = "管理员手动预检字段归属，仅返回字段名与摘要")
    @PostMapping("/configuration-migrations/{applicationId}/preflight")
    @WrapUpResponseBody
    public JSONObject preflightConfigurationMigration(@PathVariable String applicationId,
            @RequestBody JSONObject input, HttpServletRequest request) {
        if (input == null || input.keySet().stream().anyMatch(key -> !"fieldOwners".equals(key))
                || (input.get("fieldOwners") != null && !(input.get("fieldOwners") instanceof JSONObject))) {
            throw invalidConfiguration();
        }
        return applicationConfigurationMigrationManager.preflight(applicationId, input.getJSONObject("fieldOwners"),
                SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "执行一次性项目配置迁移", description = "管理员核对预检摘要与三个字符串修订号后显式执行")
    @PostMapping("/configuration-migrations/{applicationId}/apply")
    @WrapUpResponseBody
    public JSONObject applyConfigurationMigration(@PathVariable String applicationId,
            @RequestBody JSONObject input, HttpServletRequest request) {
        return applicationConfigurationMigrationManager.apply(applicationId, input,
                SessionDataUtils.assertGetSessionUser(request));
    }

    private static ApplicationInfo applicationPatch(JSONObject input) {
        if (input == null || !(input.get("applicationId") instanceof String applicationId)
                || StringUtils.isBlank(applicationId) || applicationId.length() > 32) throw invalidConfiguration();
        ApplicationInfo patch = new ApplicationInfo();
        patch.setApplicationId(applicationId);
        patch.setProjectRevision(ApplicationConfigurationFields.parseRevision(input, "projectRevision"));
        for (String field : new String[]{"appName", "logoFileId", "applicationDesc"}) {
            if (input.get(field) != null && !(input.get(field) instanceof String)) throw invalidConfiguration();
        }
        if (input.get("appSetUp") != null && !(input.get("appSetUp") instanceof JSONObject)) throw invalidConfiguration();
        patch.setAppName(input.getString("appName"));
        patch.setLogoFileId(input.getString("logoFileId"));
        patch.setApplicationDesc(input.getString("applicationDesc"));
        patch.setAppSetUp(input.getJSONObject("appSetUp"));
        return patch;
    }

    private static ObjectException invalidConfiguration() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.application_config.invalid_request"));
    }

    /**
     * 7. 更换应用负责人（项目经理）
     */
    @Operation(summary = "更换应用负责人", description = "更换应用的项目经理")
    @PutMapping("/chgPM/{applicationId}")
    @WrapUpResponseBody
    public void changeApplicationManager(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @RequestBody JSONObject requestBody,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantAdmin(applicationInfo.getTopUnit(), currentUser.getUserCode());
        boolean result = applicationManager.changeApplicationManager(applicationId, requestBody.getString("newManagerId"), currentUser);
        if(result) { // false 说明前后一样无需更换
            OperationLogCenter.log(OperationLog.create()
                    .module("application").method("changePM")
                    .user(currentUser.getUserCode())
                    .topUnit(applicationInfo.getTopUnit())
                    .loginIp(WebOptUtils.getRequestAddr(request))
                    .content("更换应用负责人：" + applicationId));
        }
    }

    /**
     * 8. 配置项目资源（不包括国际化资源）
     */
    @Operation(summary = "配置项目资源", description = "为应用分配项目资源")
    @PostMapping("/resources")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN, topUnit = "applicationResources.topUnit")
    @RecordOperationLog(content = "配置项目资源：{applicationResources.applicationId}", module = "application", method = "configResources", topUnit = "applicationResources.topUnit")
    public void configureApplicationResources(
            @Parameter(description = "资源配置信息") @RequestBody ApplicationResources applicationResources,
            HttpServletRequest request) {
        String expectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationResourcesManager.configureApplicationResources(applicationResources, expectedGeneration, currentUser);
    }

    @Operation(summary = "读取资源配置项目状态", description = "按资源管理员权限读取配置写入所需的项目代数")
    @GetMapping("/resources/{applicationId}/state")
    @WrapUpResponseBody
    public JSONObject getResourceConfigurationState(@PathVariable String applicationId, HttpServletRequest request) {
        return applicationResourcesManager.getResourceConfigurationState(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "配置项目资源", description = "为应用分配项目资源")
    @DeleteMapping("/resources/{applicationId}/{resourceId}")
    @WrapUpResponseBody
    public void deleteApplicationResources(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "资源ID", required = true) @PathVariable String resourceId,
            HttpServletRequest request) {
        String expectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        applicationResourcesManager.deleteApplicationResource(applicationId, resourceId, expectedGeneration, currentUser);
    }

    /**
     * 10. 统计应用中的模块和接口信息
     */
    @Operation(summary = "统计应用信息", description = "统计应用中的模块和接口数量信息")
    @GetMapping("/{applicationId}/statistics")
    @WrapUpResponseBody
    public Map<String, Object> getApplicationStatistics(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest  request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (!SecurityMetadata.isSystemAdmin(currentUser.getUserCode())) {
            SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        }
        return applicationResourcesManager.getApplicationStatistics(applicationId);
    }

    /**
     * 11. 获取应用的数据服务资源列表
     */
    @Operation(summary = "获取应用数据服务资源列表", description = "获取应用配置的数据服务资源列表")
    @GetMapping("/resources/services/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listApplicationDataServices(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        String serviceType = request.getParameter("serviceType");
        if(StringUtils.isBlank(serviceType)){
            serviceType = "A";
        }
        JSONArray resources = applicationManager.listApplicationDataServices(applicationId, serviceType, pageDesc);
        return PageQueryResult.createJSONArrayResult(resources, pageDesc);
    }

    /**
     * 12. 获取应用的数据字典资源列表
     */
    @Operation(summary = "获取应用数据字典资源列表", description = "获取应用配置的数据字典资源列表")
    @GetMapping("/resources/dictionaries/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listApplicationDataCatalogs(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        JSONArray catalogs = applicationManager.listApplicationDataCatalogs(applicationId, pageDesc);
        return PageQueryResult.createJSONArrayResult(catalogs, pageDesc);
    }

    /**
     * 13. 获取应用的规则引擎资源列表
     */
    @Operation(summary = "获取应用规则引擎资源列表", description = "获取应用配置的规则引擎资源列表")
    @GetMapping("/resources/checkRules/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listApplicationDataCheckRules(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        JSONArray rules = applicationManager.listApplicationDataCheckRules(applicationId, pageDesc);
        return PageQueryResult.createJSONArrayResult(rules, pageDesc);
    }

    /**
     * 14. 获取应用的权限表达式资源列表
     */
    @Operation(summary = "获取应用权限表达式资源列表", description = "获取应用配置的权限表达式资源列表")
    @GetMapping("/resources/roleFormulas/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listApplicationRoleFormulas(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        JSONArray formulas = applicationManager.listApplicationRoleFormulas(applicationId, pageDesc);
        return PageQueryResult.createJSONArrayResult(formulas, pageDesc);
    }


}
