package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Tag(name = "工作区同步", description = "VFS 与后台草稿的版本化增量同步")
@Controller
@RequestMapping("/app/workspace")
public class WorkspaceSyncController extends BaseController {

    @Autowired
    private WorkspaceSyncManager workspaceSyncManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "读取工作区元数据快照")
    @GetMapping("/{applicationId}/snapshot")
    @WrapUpResponseBody
    public JSONObject getSnapshot(
            @Parameter(description = "应用ID") @PathVariable String applicationId,
            HttpServletRequest request,
            HttpServletResponse response) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        JSONObject snapshot = workspaceSyncManager.getSnapshot(applicationId);
        response.setHeader("ETag", "\"workspace-" + snapshot.getString("revision") + "\"");
        return snapshot;
    }

    @Operation(summary = "读取工作区增量")
    @GetMapping("/{applicationId}/changes")
    @WrapUpResponseBody
    public JSONObject getChanges(
            @PathVariable String applicationId,
            @RequestParam(required = false) String sinceRevision,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        return workspaceSyncManager.getChanges(applicationId, sinceRevision);
    }

    @Operation(summary = "批量读取文件草稿内容")
    @PostMapping("/{applicationId}/contents:batch")
    @WrapUpResponseBody
    public JSONObject getContents(
            @PathVariable String applicationId,
            @RequestBody JSONArray items,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        return workspaceSyncManager.getContents(applicationId, items);
    }

    @Operation(summary = "原子提交工作区操作")
    @PostMapping("/{applicationId}/commit")
    @WrapUpResponseBody
    public JSONObject commit(
            @PathVariable String applicationId,
            @RequestBody JSONObject input,
            HttpServletRequest request,
            HttpServletResponse response) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        try {
            WorkspaceSyncCommitCommand command = WorkspaceSyncCommitCommand.fromJson(input);
            return workspaceSyncManager.commit(applicationId, command, currentUser);
        } catch (ObjectException e) {
            return writeConflictIfPresent(e, response);
        }
    }

    @Operation(summary = "读取工作区提交回执", description = "回执不存在只代表结果未知，不能据此丢弃发送记录")
    @GetMapping("/{applicationId}/operations/{operationId}")
    @CertificateFilter
    @WrapUpResponseBody
    public JSONObject getOperationReceipt(@PathVariable String applicationId, @PathVariable String operationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        return workspaceSyncManager.getOperationReceipt(applicationId, operationId);
    }

    @Operation(summary = "核验并封闭未知的新增API或计划更新", description = "持有原写入锁核验完整保留历史及原冻结请求；仅封闭原操作，不保存计划或重放原写入，人工后续保存不受影响")
    @PostMapping("/{applicationId}/operations/{operationId}/resolve-uncertain")
    @CertificateFilter
    @WrapUpResponseBody
    public JSONObject resolveUncertainOperation(@PathVariable String applicationId, @PathVariable String operationId,
            @RequestBody JSONObject input, HttpServletRequest request, HttpServletResponse response) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        try {
            return workspaceSyncManager.resolveUncertainOperation(applicationId, operationId,
                input != null && input.get("originalRequestJson") instanceof String
                    ? input.getString("originalRequestJson") : null, currentUser);
        } catch (ObjectException error) {
            return writeConflictIfPresent(error, response);
        }
    }

    @Operation(summary = "检查后台文件目录登记", description = "scope=consistency 双向核对真实记录与目录及回收状态；省略 scope 保留补登记模式，不返回正文")
    @GetMapping("/{applicationId}/reconciliation")
    @WrapUpResponseBody
    public JSONObject previewReconciliation(@PathVariable String applicationId,
            @RequestParam(required = false) String parentId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        String scope = request.getParameter("scope");
        if ("consistency".equals(scope)) return workspaceSyncManager.previewConsistency(applicationId, parentId);
        return workspaceSyncManager.previewReconciliation(applicationId, parentId);
    }

    @Operation(summary = "修复选中的目录登记", description = "scope=consistency 仅修复目录及回收元数据；省略 scope 保留补登记模式，不保存、恢复或发布正文")
    @PostMapping("/{applicationId}/reconciliation")
    @WrapUpResponseBody
    public JSONObject reconcile(@PathVariable String applicationId, @RequestBody JSONObject command,
            HttpServletRequest request, HttpServletResponse response) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        try {
            return workspaceSyncManager.reconcile(applicationId, command, currentUser);
        } catch (ObjectException e) {
            return writeConflictIfPresent(e, response);
        }
    }

    /**
     * 工作区冲突（409）：冲突负载存放在 ObjectException 的 objectData 中，原样返回给前端
     */
    private JSONObject writeConflictIfPresent(ObjectException e, HttpServletResponse response) {
        if (e.getExceptionCode() == HttpServletResponse.SC_CONFLICT
                && e.getObjectData() instanceof JSONObject conflict) {
            response.setStatus(HttpServletResponse.SC_CONFLICT);
            return conflict;
        }
        throw e;
    }
}
