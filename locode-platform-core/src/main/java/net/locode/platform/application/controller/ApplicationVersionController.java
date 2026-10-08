package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.service.ProjectGitManager;
import net.locode.platform.application.service.ProjectImportManager;
import net.locode.platform.application.service.ProjectImportPlanManager;
import net.locode.platform.application.service.ProjectReleaseManager;
import net.locode.platform.application.service.ProjectRestoreManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;

@Tag(name = "项目版本与交换", description = "版本发布、开发交换与持久操作核对")
@Controller
@RequestMapping("/app/version")
public class ApplicationVersionController extends BaseController {
    @Autowired private ApplicationVersionOperationManager operationManager;
    @Autowired private ProjectGitManager projectGitManager;
    @Autowired private ProjectReleaseManager releaseManager;
    @Autowired private ProjectExchangeManager exchangeManager;
    @Autowired private ProjectImportPlanManager importPlans;
    @Autowired private ProjectImportManager importManager;
    @Autowired private ProjectRestoreManager restoreManager;

    @Operation(summary = "预览固定提交的全项目开发态恢复", description = "同项目FULL DRAFT原键恢复，列出新增、修改、移除和保护诊断，不写项目内容")
    @PostMapping("/{applicationId}/restore-plans")
    @WrapUpResponseBody
    public JSONObject restorePlan(@PathVariable String applicationId, @RequestBody JSONObject body,
                                  HttpServletRequest request) throws Exception {
        if (body == null || !body.keySet().equals(java.util.Set.of("sourceCommitId"))
                || !(body.get("sourceCommitId") instanceof String commitId) || !commitId.matches("[0-9a-f]{40}")) {
            throw GitConfigValidator.error("invalid_request");
        }
        return restoreManager.plan(applicationId, commitId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "执行冻结的全项目开发态恢复", description = "原键开发内容、代数、确切恢复产物和回执同事务提交，随后创建向前Git提交，不执行发布或物理DDL")
    @PostMapping("/{applicationId}/restores")
    @WrapUpResponseBody
    public JSONObject restore(@PathVariable String applicationId, @RequestBody JSONObject body,
                              HttpServletRequest request) throws Exception {
        return restoreManager.execute(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "预览全量发布计划", description = "冻结已发布页面、接口、流程与元数据表结构，不创建提交或标签")
    @PostMapping("/{applicationId}/release-plans")
    @WrapUpResponseBody
    public JSONObject releasePlan(@PathVariable String applicationId, @RequestBody JSONObject body,
                                  HttpServletRequest request) throws Exception {
        return releaseManager.plan(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "执行冻结发布计划")
    @PostMapping("/{applicationId}/releases")
    @WrapUpResponseBody
    public JSONObject release(@PathVariable String applicationId, @RequestBody JSONObject body,
                              HttpServletRequest request) throws Exception {
        return releaseManager.execute(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "查询应用发布版本")
    @GetMapping("/{applicationId}/releases")
    @WrapUpResponseBody
    public JSONArray releases(@PathVariable String applicationId, @RequestParam(defaultValue = "30") int limit,
                           HttpServletRequest request) {
        return releaseManager.list(applicationId, limit, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "查询应用发布版本详情")
    @GetMapping("/{applicationId}/releases/{versionId}")
    @WrapUpResponseBody
    public JSONObject releaseVersion(@PathVariable String applicationId, @PathVariable String versionId,
                                     HttpServletRequest request) {
        return releaseManager.get(applicationId, versionId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "下载固定发布版本完整归档")
    @GetMapping("/{applicationId}/releases/{versionId}/archive")
    public ResponseEntity<byte[]> releaseArchive(@PathVariable String applicationId, @PathVariable String versionId,
                                                HttpServletRequest request) throws Exception {
        return zip(ProjectArchiveIO.writeVersionZip(releaseManager.getReleasedArchive(applicationId, versionId,
                SessionDataUtils.assertGetSessionUser(request))), "project-release.zip");
    }

    @Operation(summary = "查询开发交换可选择的源内容")
    @GetMapping("/{applicationId}/export-sources")
    @WrapUpResponseBody
    public JSONObject exportSources(@PathVariable String applicationId, @RequestParam String sourceType,
                                    @RequestParam(required = false) String versionId, HttpServletRequest request) throws Exception {
        return exchangeManager.exportSources(applicationId, sourceType, versionId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "冻结整体或选定目录和对象的导出包")
    @PostMapping("/{applicationId}/export-plans")
    @WrapUpResponseBody
    public JSONObject exportPlan(@PathVariable String applicationId, @RequestBody JSONObject body,
                                 HttpServletRequest request) throws Exception {
        return exchangeManager.exportPlan(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "下载冻结的开发交换包")
    @GetMapping("/{applicationId}/exports/{planId}/archive")
    public ResponseEntity<byte[]> exportArchive(@PathVariable String applicationId, @PathVariable String planId,
                                               HttpServletRequest request) throws Exception {
        return zip(exchangeManager.download(applicationId, planId, SessionDataUtils.assertGetSessionUser(request)), "project-package.zip");
    }

    @Operation(summary = "上传开发交换包并查看可选内容", description = "只校验与预览，不写入目标项目")
    @PostMapping(value = "/{applicationId}/uploads", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @WrapUpResponseBody
    public JSONObject upload(@PathVariable String applicationId, @RequestParam("file") MultipartFile file,
                             HttpServletRequest request) throws Exception {
        if (file.isEmpty() || file.getSize() > ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes()) throw GitConfigValidator.error("invalid_request");
        return exchangeManager.upload(applicationId, file.getBytes(), SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "预览增量导入计划", description = "选择源内容、目标目录及资源绑定，不覆盖整个项目")
    @PostMapping("/{applicationId}/import-plans")
    @WrapUpResponseBody
    public JSONObject importPlan(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) {
        return importPlans.plan(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "执行冻结的增量导入计划", description = "写入草稿，替换主键和明确的引用；不执行发布或物理DDL")
    @PostMapping("/{applicationId}/imports")
    @WrapUpResponseBody
    public JSONObject importPackage(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importManager.execute(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "按原幂等键查询操作", description = "请求超时后核对原结果，不重新执行")
    @GetMapping("/{applicationId}/operations")
    @WrapUpResponseBody
    public JSONObject operationByKey(@PathVariable String applicationId, @RequestParam String idempotencyKey,
                                    HttpServletRequest request) {
        return operationManager.getByIdempotency(applicationId, idempotencyKey, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "查询持久操作阶段与结果")
    @GetMapping("/{applicationId}/operations/{operationId}")
    @WrapUpResponseBody
    public JSONObject operation(@PathVariable String applicationId, @PathVariable String operationId, HttpServletRequest request) {
        return operationManager.getOperation(applicationId, operationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "核对并重试原操作", description = "核验冻结包与Git证据，只继续确切缺项")
    @PostMapping("/{applicationId}/operations/{operationId}/retries")
    @WrapUpResponseBody
    public JSONObject retry(@PathVariable String applicationId, @PathVariable String operationId,
                           @RequestBody(required = false) JSONObject unexpectedBody, HttpServletRequest request) throws Exception {
        if (unexpectedBody != null) throw GitConfigValidator.error("invalid_request");
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        ApplicationVersionOperation original = operationManager.getInternal(applicationId, operationId, user);
        if (original.getType() == ApplicationVersionOperation.Type.SNAPSHOT) return projectGitManager.retrySnapshot(applicationId, operationId, user);
        if (original.getType() == ApplicationVersionOperation.Type.RELEASE) return releaseManager.retry(applicationId, operationId, user);
        if (original.getType() == ApplicationVersionOperation.Type.IMPORT) return importManager.retry(applicationId, operationId, user);
        if (original.getType() == ApplicationVersionOperation.Type.RESTORE) return restoreManager.retry(applicationId, operationId, user);
        throw GitConfigValidator.error("invalid_request");
    }

    private static ResponseEntity<byte[]> zip(byte[] bytes, String filename) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(filename, StandardCharsets.UTF_8).build().toString())
                .header("X-Archive-SHA256", ProjectArchiveSupport.sha256(bytes))
                .cacheControl(CacheControl.noStore()).contentLength(bytes.length).body(bytes);
    }
}
