package net.locode.platform.application.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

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
    private ApplicationProperties applicationProperties;

    @Autowired
    private ApplicationManager applicationManager;

    /**
     * 1. 新增应用（项目）：创建项目、项目组成员、内置模块（应用入口和通用模块）
     */
    @Operation(summary = "新增应用", description = "创建新的应用项目，包括项目组成员和内置模块")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "applicationInfo.topUnit")
    public ResponseData createApplication(
            @Parameter(description = "应用信息") @RequestBody ApplicationInfo applicationInfo,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String applicationId = applicationManager.createApplication(applicationInfo, currentUser);
        return ResponseData.makeResponseData(applicationId);
    }

    /**
     * 2. 修改应用基本信息
     */
    @Operation(summary = "修改应用基本信息", description = "更新应用的基本信息")
    @PutMapping("/{applicationId}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "applicationInfo.topUnit")
    public ResponseData updateApplication(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "应用信息") @RequestBody ApplicationInfo applicationInfo,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.updateApplicationInfo(applicationId, applicationInfo, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 3. 删除应用
     */
    @Operation(summary = "删除应用", description = "删除指定的应用项目")
    @DeleteMapping("/{applicationId}")
    @WrapUpResponseBody
    public ResponseData deleteApplication(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertTenantAdmin(applicationInfo.getTopUnit(), currentUser.getUserCode());
        applicationManager.deleteApplication(applicationId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 4. 获取应用列表
     */
    @Operation(summary = "获取应用列表", description = "分页获取应用列表")
    @GetMapping
    @WrapUpResponseBody
    public ResponseMapData listApplications(
            @Parameter(description = "租户代码") String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterParams = BaseController.collectRequestParameters(request);
        return applicationManager.listApplications(topUnit, pageDesc, filterParams);
    }

    /**
     * 5. 获取应用详情
     */
    @Operation(summary = "获取应用详情", description = "根据应用ID获取详细信息")
    @GetMapping("/{applicationId}")
    @WrapUpResponseBody
    public ResponseData getApplicationDetail(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        return ResponseData.makeResponseData(applicationInfo);
    }

    /**
     * 6. 修改应用前端相关配置信息
     */
    @Operation(summary = "修改应用前端配置", description = "更新应用的前端相关配置信息")
    @PutMapping("/{applicationId}/frontend-config")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public ResponseData updateApplicationFrontendConfig(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "前端配置信息") @RequestBody String frontendConfig,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.updateApplicationFrontendConfig(applicationId, frontendConfig, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 7. 更换应用负责人（项目经理）
     */
    @Operation(summary = "更换应用负责人", description = "更换应用的项目经理")
    @PutMapping("/{applicationId}/manager")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public ResponseData changeApplicationManager(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "新负责人用户ID", required = true) @RequestParam String newManagerId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.changeApplicationManager(applicationId, newManagerId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 8. 配置项目资源（不包括国际化资源）
     */
    @Operation(summary = "配置项目资源", description = "为应用分配项目资源")
    @PostMapping("/{applicationId}/resources")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public ResponseData configureApplicationResources(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "资源配置信息") @RequestBody ApplicationResources applicationResources,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.configureApplicationResources(applicationId, applicationResources, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 9. 获取应用资源列表
     */
    @Operation(summary = "获取应用资源列表", description = "获取应用配置的资源列表")
    @GetMapping("/{applicationId}/resources")
    @WrapUpResponseBody
    public ResponseMapData getApplicationResources(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "分页信息") PageDesc pageDesc) {
        return applicationManager.getApplicationResources(applicationId, pageDesc);
    }

    /**
     * 10. 统计应用中的模块和接口信息
     */
    @Operation(summary = "统计应用信息", description = "统计应用中的模块和接口数量信息")
    @GetMapping("/{applicationId}/statistics")
    @WrapUpResponseBody
    public ResponseData getApplicationStatistics(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId) {
        return applicationManager.getApplicationStatistics(applicationId);
    }

}
