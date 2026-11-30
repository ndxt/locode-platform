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
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import net.locode.platform.application.dto.GitConfigView;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.application.service.GitConfigManager;
import net.locode.platform.application.service.ProjectGitManager;
import net.locode.platform.application.service.ProjectGitSyncManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Tag(name = "项目Git版本管理", description = "HTTP Token配置、全量研发快照与固定提交读取")
@Controller
@RequestMapping("/app/git")
public class GitVersionController extends BaseController {
    @Autowired
    private GitConfigManager gitConfigManager;
    @Autowired
    private ProjectGitManager projectGitManager;
    @Autowired private ProjectGitSyncManager syncManager;

    @Operation(summary = "预览本项目Git手动同步", description = "固定本地和远端引用，只允许同分支快进和缺失tag补齐；冲突可逐项跳过，不写平台草稿")
    @PostMapping("/{applicationId}/sync-plans")
    @WrapUpResponseBody
    public JSONObject syncPlan(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return syncManager.plan(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "执行原预检的Git手动同步", description = "逐引用核对并持久记录结果；不强推、不合并开发和发布分支、不覆盖平台草稿")
    @PostMapping("/{applicationId}/syncs")
    @WrapUpResponseBody
    public JSONObject sync(@PathVariable String applicationId, @RequestBody JSONObject body, HttpServletRequest request) throws Exception {
        return syncManager.execute(applicationId, body, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "读取当前项目Git状态")
    @GetMapping("/{applicationId}/status")
    @WrapUpResponseBody
    public JSONObject getStatus(@PathVariable String applicationId, HttpServletRequest request) throws Exception {
        return projectGitManager.status(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "读取研发分支历史", description = "只读完整提交，不改变HEAD或工作区")
    @GetMapping("/{applicationId}/commits")
    @WrapUpResponseBody
    public JSONArray getCommits(@PathVariable String applicationId, @RequestParam(defaultValue = "30") int limit,
                               HttpServletRequest request) throws Exception {
        return projectGitManager.commits(applicationId, limit, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "读取当前对象的研发版本历史", description = "kind为page/api/flow/document；按页面、接口、流程原生主键或文档docId匹配清单，返回正文或位置发生变化的固定提交；不支持工作区状态等内部文档")
    @GetMapping("/{applicationId}/object-history")
    @WrapUpResponseBody
    public JSONObject getObjectHistory(@PathVariable String applicationId, @RequestParam String kind,
                                       @RequestParam String sourceId, @RequestParam(defaultValue = "30") int limit,
                                       HttpServletRequest request) throws Exception {
        return projectGitManager.objectHistory(applicationId, kind, sourceId, limit,
                SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "读取当前对象的原生正文", description = "kind为page/api/flow/document；只读当前页面及接口草稿、流程0，缺失时明确不可用；文档按docId读取CURRENT正文，支持需求、计划、数据库模型、本体及普通文档；不创建草稿或读取Git")
    @GetMapping("/{applicationId}/object-current")
    @WrapUpResponseBody
    public JSONObject getObjectCurrent(@PathVariable String applicationId, @RequestParam String kind,
                                       @RequestParam String sourceId, HttpServletRequest request) {
        return projectGitManager.objectCurrent(applicationId, kind, sourceId,
                SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "提交当前文档版本", description = "kind为page/api/flow/document；只提交当前已保存原生正文和必要目录元数据，保留Git中其他正文；配置远程时自动推送，返回可核对及重试的持久操作回执")
    @PostMapping("/{applicationId}/object-commits")
    @WrapUpResponseBody
    public JSONObject commitObject(@PathVariable String applicationId, @RequestBody JSONObject command,
                                   HttpServletRequest request) throws Exception {
        return projectGitManager.commitObject(applicationId, command, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "读取固定完整提交的归档清单")
    @GetMapping("/{applicationId}/commits/{commitId}")
    @WrapUpResponseBody
    public JSONObject getCommit(@PathVariable String applicationId, @PathVariable String commitId,
                                HttpServletRequest request) throws Exception {
        return projectGitManager.commit(applicationId, commitId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "下载指定研发提交的归档", description = "按完整 SHA 读取当前项目开发历史中的固定提交，保留该提交的归档范围")
    @GetMapping("/{applicationId}/commits/{commitId}/archive")
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "application/zip",
            schema = @Schema(type = "string", format = "binary")))
    public void commitArchive(@PathVariable String applicationId, @PathVariable String commitId,
                              HttpServletRequest request, HttpServletResponse response) throws Exception {
        byte[] bytes = projectGitManager.commitArchive(applicationId, commitId, SessionDataUtils.assertGetSessionUser(request));
        UploadDownloadUtils.downloadZip(bytes, applicationId + "-" + commitId.substring(0, 10) + ".zip", response);
    }

    @Operation(summary = "读取固定提交中的原始文件文本", description = "只允许清单中的相对文件路径，不解析或转换业务正文")
    @GetMapping("/{applicationId}/commits/{commitId}/files")
    @WrapUpResponseBody
    public JSONObject getFile(@PathVariable String applicationId, @PathVariable String commitId, @RequestParam String path,
                          HttpServletRequest request) throws Exception {
        return JSONObject.of("path", path, "text", projectGitManager.file(applicationId, commitId, path, SessionDataUtils.assertGetSessionUser(request)));
    }

    @Operation(summary = "比较两个完整提交的文件差异")
    @GetMapping("/{applicationId}/diffs")
    @WrapUpResponseBody
    public JSONArray getDiff(@PathVariable String applicationId, @RequestParam String oldCommit,
                            @RequestParam String newCommit, HttpServletRequest request) throws Exception {
        return projectGitManager.diff(applicationId, oldCommit, newCommit, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "预览全量研发快照", description = "只读冻结计划，不写Git或持久操作")
    @PostMapping("/{applicationId}/snapshot-plans")
    @WrapUpResponseBody
    public JSONObject snapshotPlan(@PathVariable String applicationId, @RequestBody(required = false) JSONObject unexpectedBody,
                                   HttpServletRequest request) throws Exception {
        if (unexpectedBody != null) throw GitConfigValidator.error("invalid_request");
        return projectGitManager.snapshotPlan(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "下载冻结的当前开发版本包", description = "仅计划创建者可下载有效期内的原始全量开发内容；不创建版本或改变Git")
    @GetMapping("/{applicationId}/snapshot-plans/{planId}/archive")
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "application/zip",
            schema = @Schema(type = "string", format = "binary")))
    public void snapshotPlanArchive(@PathVariable String applicationId, @PathVariable String planId,
                                    HttpServletRequest request, HttpServletResponse response) throws Exception {
        byte[] bytes = projectGitManager.snapshotPlanArchive(applicationId, planId, SessionDataUtils.assertGetSessionUser(request));
        UploadDownloadUtils.downloadZip(bytes, "development-" + applicationId + ".zip", response);
    }

    @Operation(summary = "保存原计划的全量研发快照", description = "固定内容、父提交与幂等键，返回持久操作回执")
    @PostMapping("/{applicationId}/snapshots")
    @WrapUpResponseBody
    public JSONObject snapshot(@PathVariable String applicationId, @RequestBody JSONObject command,
                               HttpServletRequest request) throws Exception {
        return projectGitManager.snapshot(applicationId, command, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "读取项目Git配置", description = "只返回公开配置与凭据状态")
    @GetMapping("/{applicationId}/config")
    @WrapUpResponseBody
    public GitConfigView getConfig(@PathVariable String applicationId, HttpServletRequest request) {
        return gitConfigManager.getGitConfig(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "保存项目Git配置", description = "独立配置修订校验及明确的凭据保留、替换或删除")
    @PutMapping("/{applicationId}/config")
    @WrapUpResponseBody
    public GitConfigView updateConfig(@PathVariable String applicationId, @RequestBody JSONObject body,
                                     HttpServletRequest request) {
        return gitConfigManager.updateGitConfig(applicationId, GitConfigUpdateRequest.fromJson(body),
                SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "测试项目Git读取连接", description = "ls-remote只读验证，不创建提交或标签，不验证写入权限")
    @PostMapping("/{applicationId}/connection-tests")
    @WrapUpResponseBody
    public GitConnectionTestResult testConnection(@PathVariable String applicationId,
            @RequestBody(required = false) JSONObject unexpectedBody, HttpServletRequest request) {
        if (unexpectedBody != null) throw GitConfigValidator.error("invalid_request");
        return gitConfigManager.testGitConnection(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }
}
