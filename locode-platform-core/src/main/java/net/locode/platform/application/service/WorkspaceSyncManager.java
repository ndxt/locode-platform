package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.system.po.UserInfo;

public interface WorkspaceSyncManager {
    /** 服务端领域入口：锁定当前目录后创建、更新、删除、恢复或彻底删除单个工件。 */
    Object commitArtifact(String applicationId, WorkspaceSyncOperation operation, UserInfo currentUser);

    JSONObject getSnapshot(String applicationId);

    JSONObject getChanges(String applicationId, String sinceRevision);

    JSONObject getContents(String applicationId, JSONArray items);

    /** A missing receipt is unknown, not proof that a request was never committed. */
    JSONObject getOperationReceipt(String applicationId, String operationId);

    /** Resolve only a provably absent new API draft; persist a fence, never replay the write. */
    JSONObject resolveUncertainOperation(String applicationId, String operationId, String originalRequestJson, UserInfo currentUser);

    JSONObject previewReconciliation(String applicationId, String parentId);

    JSONObject previewConsistency(String applicationId, String parentId);
    /** Read-only validation of the entire target tree after a frozen import node projection. */
    void validateImportNodes(String applicationId, java.util.List<JSONObject> nodes);

    JSONObject reconcile(String applicationId, JSONObject command, UserInfo currentUser);

    JSONObject commit(String applicationId, WorkspaceSyncCommitCommand command, UserInfo currentUser);

    /** 仅供离线导入在同一事务内提交完整目录和全部草稿，不暴露为 HTTP 接口。 */
    JSONObject commitArchive(String applicationId, WorkspaceSyncCommitCommand command, UserInfo currentUser);

}
