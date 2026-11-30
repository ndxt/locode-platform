package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Tag(name = "项目版本与交换", description = "版本发布、开发交换与持久操作核对")
@Controller
@RequestMapping("/app/version")
public class ApplicationVersionController extends BaseController {
    @Autowired private ApplicationVersionOperationManager operationManager;
    @Autowired private ProjectGitManager projectGitManager;
    @Autowired private ProjectReleaseManager releaseManager;
    @Autowired private ProjectExchangeManager exchangeManager;
    @Autowired private ProjectImportSessionManager importSessions;
    @Autowired private ProjectImportManager importManager;
    @Autowired private ProjectRestoreManager restoreManager;
    @Autowired private ProjectGitSyncManager syncManager;

    @Operation(summary = "明确停止后续手动Git同步", description = "保留已完成引用和未知结果证据，不回滚、不重放原步骤；后续操作需新预检")
    @PostMapping("/{applicationId}/operations/{operationId}/sync-abandonments")
    @WrapUpResponseBody
    public JSONObject abandonManualSync(@PathVariable String applicationId, @PathVariable String operationId,
                                       @RequestBody JSONObject body, HttpServletRequest request) {
        return operationManager.abandonManualGitSync(applicationId, operationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "预览固定开发提交或发布版本的研发态恢复", description = "sourceCommitId与versionId严格二选一；发布版本先转换为同项目草稿，列出增改删和保护诊断，不写项目内容")
    @PostMapping("/{applicationId}/restore-plans")
    @WrapUpResponseBody
    public JSONObject restorePlan(@PathVariable String applicationId, @RequestBody JSONObject body,
                                  HttpServletRequest request) throws Exception {
        if (body != null && body.keySet().equals(java.util.Set.of("sourceCommitId"))
                && body.get("sourceCommitId") instanceof String commitId && commitId.matches("[0-9a-f]{40}"))
            return restoreManager.plan(applicationId, commitId, SessionDataUtils.assertGetSessionUser(request));
        if (body != null && body.keySet().equals(java.util.Set.of("versionId"))
                && body.get("versionId") instanceof String versionId && versionId.matches("[A-Za-z0-9_-]{22}"))
            return restoreManager.planRelease(applicationId, versionId, SessionDataUtils.assertGetSessionUser(request));
        throw GitConfigValidator.error("invalid_request");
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
    public JSONObject releasePlan(@PathVariable String applicationId, @RequestBody(required = false) JSONObject unexpectedBody,
                                  HttpServletRequest request) throws Exception {
        if (unexpectedBody != null) throw GitConfigValidator.error("invalid_request");
        return releaseManager.plan(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "下载发布预览包", description = "计划创建者可在有效期内下载预览时冻结的正式快照")
    @GetMapping("/{applicationId}/release-plans/{planId}/archive")
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "application/zip",
            schema = @Schema(type = "string", format = "binary")))
    public void releasePlanArchive(@PathVariable String applicationId, @PathVariable String planId,
                                   HttpServletRequest request, HttpServletResponse response) throws Exception {
        byte[] bytes = releaseManager.downloadPlan(applicationId, planId, SessionDataUtils.assertGetSessionUser(request));
        UploadDownloadUtils.downloadZip(bytes, "project-release-preview.zip", response);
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
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "application/zip",
            schema = @Schema(type = "string", format = "binary")))
    public void releaseArchive(@PathVariable String applicationId, @PathVariable String versionId,
                               HttpServletRequest request, HttpServletResponse response) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        String label = releaseManager.get(applicationId, versionId, user).getString("versionLabel");
        byte[] bytes = ProjectArchiveIO.writeZip(releaseManager.getReleasedArchive(applicationId, versionId, user));
        UploadDownloadUtils.downloadZip(bytes, applicationId + "-" + label + ".zip", response);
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
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "application/zip",
            schema = @Schema(type = "string", format = "binary")))
    public void exportArchive(@PathVariable String applicationId, @PathVariable String planId,
                              HttpServletRequest request, HttpServletResponse response) throws Exception {
        byte[] bytes = exchangeManager.download(applicationId, planId, SessionDataUtils.assertGetSessionUser(request));
        UploadDownloadUtils.downloadZip(bytes, "project-package.zip", response);
    }

    @Operation(summary = "上传开发交换包并查看可选内容", description = "只校验与预览，不写入目标项目")
    @PostMapping(value = "/{applicationId}/uploads", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @WrapUpResponseBody
    public JSONObject upload(@PathVariable String applicationId, @RequestParam("file") MultipartFile file,
                             HttpServletRequest request) throws Exception {
        assertUploadSize(file);
        return exchangeManager.upload(applicationId, file.getBytes(), SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "冻结模块导入持久会话", description = "仅保存完整来源与选择，不写草稿、元数据或物理DDL")
    @PostMapping("/{applicationId}/import-sessions")
    @WrapUpResponseBody
    public JSONObject createImportSession(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importSessions.create(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "查询可续办的模块导入会话", description = "可按原创建幂等键核对未知结果；管理员可读取待接管会话安全摘要")
    @GetMapping("/{applicationId}/import-sessions")
    @WrapUpResponseBody
    public JSONArray importSessions(@PathVariable String applicationId, @RequestParam(required = false) String idempotencyKey, HttpServletRequest request) {
        return importSessions.list(applicationId, idempotencyKey, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "恢复冻结来源及模块导入阶段")
    @GetMapping("/{applicationId}/import-sessions/{sessionId}")
    @WrapUpResponseBody
    public JSONObject importSession(@PathVariable String applicationId, @PathVariable String sessionId, HttpServletRequest request) {
        return importSessions.get(applicationId, sessionId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "保存导入角色映射与跳过选择", description = "只保存会话选择；目标授权与绑定在导入预检中核验")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/decisions")
    @WrapUpResponseBody
    public JSONObject importDecisions(@PathVariable String applicationId, @PathVariable String sessionId,
                                     @RequestBody JSONObject body, HttpServletRequest request) {
        return importSessions.saveDecisions(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "重试未发布的导入草稿", description = "只处理发布失败或尚未执行项；每项独立提交，失败不会回滚导入")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/publication-retries")
    @WrapUpResponseBody
    public JSONObject retryImportPublications(@PathVariable String applicationId, @PathVariable String sessionId,
                                             @RequestBody JSONObject body, HttpServletRequest request) {
        return importSessions.retryPublications(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "预览逐来源数据库映射及真实设计草稿计划")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/design-plans")
    @WrapUpResponseBody
    public JSONObject importDesignPlan(@PathVariable String applicationId, @PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importSessions.designPlan(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "写入真实共享表草稿与设计文档", description = "不执行物理DDL或工件发布，等待用户正常发布及同步元数据")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/designs")
    @WrapUpResponseBody
    public JSONObject importDesign(@PathVariable String applicationId, @PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importSessions.design(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "只读核验物理数据库与元数据后持久记录证据")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/verifications")
    @WrapUpResponseBody
    public JSONObject verifyImport(@PathVariable String applicationId, @PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importSessions.verify(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "预览已核验数据库绑定后的依赖草稿导入计划")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/import-plans")
    @WrapUpResponseBody
    public JSONObject importPlan(@PathVariable String applicationId, @PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importSessions.importPlan(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "执行冻结的模块草稿导入", description = "页面及API只写草稿、流程只写0；不发布或执行物理DDL")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/imports")
    @WrapUpResponseBody
    public JSONObject importPackage(@PathVariable String applicationId, @PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return importSessions.execute(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "放弃已核对的模块导入会话", description = "不回滚已写设计或用户发布的DDL；未知原操作必须先核对，不允许换键绕过")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/abandon")
    @WrapUpResponseBody
    public JSONObject abandonImport(@PathVariable String applicationId, @PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) {
        return importSessions.abandon(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "管理员接管模块导入会话", description = "保留原创建人与已执行事实，记录接管人及理由，不重放写入")
    @PostMapping("/{applicationId}/import-sessions/{sessionId}/takeovers")
    @WrapUpResponseBody
    public JSONObject takeOverImport(@PathVariable String applicationId, @PathVariable String sessionId,
            @RequestBody JSONObject body, HttpServletRequest request) {
        return importSessions.takeOver(applicationId, sessionId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "恢复导入会话冻结的原始包", description = "只允许与原manifest摘要、内容摘要及来源身份完全相同的包，不改变原导入意图")
    @PostMapping(value = "/{applicationId}/import-sessions/{sessionId}/source-restorations", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @WrapUpResponseBody
    public JSONObject restoreImportSource(@PathVariable String applicationId, @PathVariable String sessionId,
            @RequestParam("file") MultipartFile file, HttpServletRequest request) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        assertUploadSize(file);
        try (java.io.InputStream input = file.getInputStream()) {
            return importSessions.restoreSource(applicationId, sessionId, input, user);
        }
    }

    private static void assertUploadSize(MultipartFile file) {
        if (file.isEmpty()) throw GitConfigValidator.error("invalid_request");
        if (file.getSize() > ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes())
            throw new com.centit.support.common.ObjectException(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.project_archive.limits",
                            "zip bytes: " + file.getSize() + " > " + ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes()));
    }

    @Operation(summary = "按原幂等键查询操作", description = "请求超时后核对原结果，不重新执行")
    @GetMapping("/{applicationId}/operations")
    @WrapUpResponseBody
    public Object operationByKey(@PathVariable String applicationId, @RequestParam(required = false) String idempotencyKey,
                                @RequestParam(defaultValue = "false") boolean pending, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        if (pending && idempotencyKey == null) return operationManager.listPending(applicationId, user);
        if (pending || idempotencyKey == null) throw GitConfigValidator.error("invalid_request");
        return operationManager.getByIdempotency(applicationId, idempotencyKey, user);
    }

    @Operation(summary = "核对未接受的原意图并关闭原幂等键")
    @PostMapping("/{applicationId}/operations/resolutions")
    @WrapUpResponseBody
    public JSONObject resolveOperation(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) {
        return operationManager.resolveUnaccepted(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "管理员核实损坏跟踪并失效尚未接受的旧代数请求")
    @PostMapping("/{applicationId}/operations/tracking-resets")
    @WrapUpResponseBody
    public JSONObject resetTracking(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) {
        return operationManager.resetTracking(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "核实导入提交事实并恢复原操作状态", description = "只核实平台事务，不重放内容或DDL")
    @PostMapping("/{applicationId}/operations/{operationId}/reconciliations")
    @WrapUpResponseBody
    public JSONObject reconcileOperation(@PathVariable String applicationId, @PathVariable String operationId,
                                        @RequestBody JSONObject body, HttpServletRequest request) {
        return operationManager.reconcile(applicationId, operationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "管理员显式接管原导入操作的核实和续办")
    @PostMapping("/{applicationId}/operations/{operationId}/takeovers")
    @WrapUpResponseBody
    public JSONObject takeOverOperation(@PathVariable String applicationId, @PathVariable String operationId,
                                       @RequestBody JSONObject body, HttpServletRequest request) {
        return operationManager.takeOver(applicationId, operationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "查询持久操作阶段与结果")
    @GetMapping("/{applicationId}/operations/{operationId}")
    @WrapUpResponseBody
    public JSONObject operation(@PathVariable String applicationId, @PathVariable String operationId, HttpServletRequest request) {
        return operationManager.getOperation(applicationId, operationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "停止自动Git操作的后续动作", description = "适用于保存、发布及已落库恢复；保留已完成或未知的提交/ref/tag、草稿与原证据，终态ABANDONED，不撤销或标为同步成功")
    @PostMapping("/{applicationId}/operations/{operationId}/abandon")
    @WrapUpResponseBody
    public JSONObject abandonGitSync(@PathVariable String applicationId, @PathVariable String operationId,
                                            @RequestBody JSONObject body, HttpServletRequest request) {
        return operationManager.abandonGitSync(applicationId, operationId, body, SessionDataUtils.assertGetSessionUser(request));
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
        if (original.getType() == ApplicationVersionOperation.Type.GIT_SYNC) return syncManager.retry(applicationId, operationId, user);
        throw GitConfigValidator.error("invalid_request");
    }

}
