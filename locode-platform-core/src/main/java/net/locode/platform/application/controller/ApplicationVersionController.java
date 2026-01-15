package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "应用版本管理", description = "维护应用的版本，和git关联")
@Controller
@RequestMapping("/app/version")
public class ApplicationVersionController extends BaseController {

    @Autowired
    private ApplicationVersionManager applicationVersionManager;

    @Autowired
    private ApplicationManager applicationManager;

    //TODO: 相关接口
    // 1. 从草稿创建版本
    // 2. 从运行环境创建版本
    // 3. 版本列表
    // 4. Git同步
    // 5. 从Git拉取版本
    // 6. 导入版本到开发环境
    // 7. 导入版本到运行环境
    // 8. 下载版本
    // 9. 上传版本
    // 10. 删除版本

    /**
     * 1. 从开发环境（草稿）创建版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     */
    @Operation(summary = "从草稿创建版本", description = "将应用的所有开发数据导出为JSON文件并提交到Git本地仓库")
    @PostMapping("/draft/{applicationId}")
    @WrapUpResponseBody
    public ResponseData createVersionFromDraft(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "版本信息") @RequestBody ApplicationVersion appVersion,
            HttpServletRequest request) throws Exception {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        // 设置应用ID和创建人
        appVersion.setApplicationId(applicationId);
        appVersion.setCreator(currentUser.getUserCode());
        JSONObject result = applicationVersionManager.createVersionFromDraft(appVersion);
        return ResponseData.makeResponseData(result);
    }

    /**
     * 2. 从运行环境（正式）创建版本
     * 将应用的所有运行数据导出为JSON文件并提交到Git本地仓库
     */
    @Operation(summary = "从运行环境创建版本", description = "将应用的所有运行数据导出为JSON文件并提交到Git本地仓库")
    @PostMapping("/published/{applicationId}")
    @WrapUpResponseBody
    public ResponseData createVersionFromPublished(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "版本信息") @RequestBody ApplicationVersion appVersion,
            HttpServletRequest request) throws Exception {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        // 设置应用ID和创建人
        appVersion.setApplicationId(applicationId);
        appVersion.setCreator(currentUser.getUserCode());
        JSONObject result = applicationVersionManager.createVersionFromPublished(appVersion);
        return ResponseData.makeResponseData(result);
    }

    /**
     * 3. 获取应用版本列表
     * 分页查询指定应用的版本列表
     */
    @Operation(summary = "获取应用版本列表", description = "分页查询指定应用的版本列表")
    @GetMapping("/list/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<ApplicationVersion> listVersions(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            throw new IllegalArgumentException("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        Map<String, Object> filterParams = BaseController.collectRequestParameters(request);
        List<ApplicationVersion> versions = applicationVersionManager.listVersions(applicationId, pageDesc, filterParams);
        return PageQueryResult.createResult(versions, pageDesc);
    }

    /**
     * 4. Git同步 - 将本地Git仓库的更改推送到远程仓库
     */
    @Operation(summary = "Git同步", description = "将本地Git仓库的更改推送到远程仓库")
    @PostMapping("/sync/{applicationId}")
    @WrapUpResponseBody
    public ResponseData gitSync(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        JSONObject result = applicationVersionManager.gitSync(applicationId, currentUser.getUserCode());
        return ResponseData.makeResponseData(result);
    }

    /**
     * 5. 从Git拉取版本 - 从远程Git仓库拉取最新版本到本地并创建版本记录
     */
    @Operation(summary = "从Git拉取版本", description = "从远程Git仓库拉取最新版本到本地并创建版本记录")
    @PostMapping("/pull/{applicationId}")
    @WrapUpResponseBody
    public ResponseData pullVersionFromGit(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "版本信息") @RequestBody ApplicationVersion appVersion,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        // 设置应用ID和创建人
        appVersion.setApplicationId(applicationId);
        appVersion.setCreator(currentUser.getUserCode());
        JSONObject result = applicationVersionManager.pullVersionFromGit(appVersion);
        return ResponseData.makeResponseData(result);
    }

    /**
     * 6. 导入版本到开发环境 - 从指定版本导入数据到开发环境（草稿）
     */
    @Operation(summary = "导入版本到开发环境", description = "从指定版本导入数据到开发环境（草稿）")
    @PostMapping("/import/draft/{applicationId}/{versionId}")
    @WrapUpResponseBody
    public ResponseData importVersionToDraft(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "版本ID", required = true) @PathVariable String versionId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        applicationVersionManager.importVersionToDraft(applicationId, versionId, currentUser.getUserCode());
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 7. 导入版本到运行环境 - 从指定版本导入数据到运行环境（发布）
     */
    @Operation(summary = "导入版本到运行环境", description = "从指定版本导入数据到运行环境（发布）")
    @PostMapping("/import/published/{applicationId}/{versionId}")
    @WrapUpResponseBody
    public ResponseData importVersionToPublished(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "版本ID", required = true) @PathVariable String versionId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        applicationVersionManager.importVersionToPublished(applicationId, versionId, currentUser.getUserCode());
        return ResponseData.makeSuccessResponse();
    }

    /**
     * 8. 下载版本 - 创建版本的备份文件并返回下载路径
     */
    @Operation(summary = "下载版本", description = "创建版本的备份文件并返回下载路径")
    @GetMapping("/download/{versionId}")
    @WrapUpResponseBody
    public ResponseData downloadVersion(
            @Parameter(description = "版本ID", required = true) @PathVariable String versionId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        // 权限检查在service层进行
        String filePath = applicationVersionManager.downloadVersion(versionId);
        return ResponseData.makeResponseData(filePath);
    }

    /**
     * 9 上传版本 - 上传ZIP包并导入到本地Git仓库
     */
    @Operation(summary = "上传版本", description = "上传ZIP包并导入到本地Git仓库")
    @PostMapping("/upload/{applicationId}")
    @WrapUpResponseBody
    public ResponseData uploadVersion(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "ZIP文件路径", required = true) @RequestParam String zipFilePath,
            @Parameter(description = "版本标签", required = true) @RequestParam String versionLabel,
            @Parameter(description = "备注信息") @RequestParam(required = false) String noteInfo,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        JSONObject result = applicationVersionManager.uploadVersion(applicationId, zipFilePath, versionLabel, noteInfo, currentUser.getUserCode());
        return ResponseData.makeResponseData(result);
    }

    /**
     * 10. 删除版本 - 删除版本记录和备份文件
     */
    @Operation(summary = "删除版本", description = "删除版本记录和备份文件")
    @DeleteMapping("/{versionId}")
    @WrapUpResponseBody
    public ResponseData deleteVersion(
            @Parameter(description = "版本ID", required = true) @PathVariable String versionId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        // 权限检查在service层进行
        applicationVersionManager.deleteVersion(versionId, currentUser.getUserCode());
        return ResponseData.makeSuccessResponse();
    }

}
