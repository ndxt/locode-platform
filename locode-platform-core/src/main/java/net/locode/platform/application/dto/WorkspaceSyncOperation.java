package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSON;
import net.locode.platform.application.po.ApplicationDocument;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;

@Data
@Schema(title = "工作区同步操作")
public class WorkspaceSyncOperation implements Serializable {
    private static final long serialVersionUID = 1L;

    @Schema(title = "操作类型", description = "upsert、metadata、delete、restore 或 replaceManifest")
    private String kind;

    @Schema(title = "节点ID")
    private String nodeId;

    @Schema(title = "远端草稿ID")
    private String remoteId;

    @Schema(title = "文件类型")
    private String fileType;

    @Schema(title = "预期节点版本")
    private String expectedNodeRevision;

    @Schema(title = "预期内容版本")
    private String expectedContentRevision;

    @Schema(title = "节点元数据")
    private JSONObject node;

    @Schema(title = "删除墓碑")
    private JSONObject tombstone;

    @Schema(title = "草稿负载")
    private JSONObject draft;

    @Schema(title = "完整工作区清单，用于目录替换及离线导入")
    private JSONObject manifest;


    @Schema(title = "保存后是否发布")
    private Boolean publish;

    public static WorkspaceSyncOperation artifact(String kind, String fileType, String remoteId,
            String name, Object draft) {
        WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
        operation.setKind(kind);
        operation.setFileType(fileType);
        operation.setRemoteId(remoteId);
        operation.setNode(new JSONObject());
        if (name != null) operation.getNode().put("name", name);
        operation.setDraft(draft == null ? null : (JSONObject) JSON.toJSON(draft));
        return operation;
    }

    public static WorkspaceSyncOperation document(String kind, ApplicationDocument document, String parentId) {
        String fileType = switch (document.getDocType()) {
            case ApplicationDocument.DOC_TYPE_REQUIREMENT, ApplicationDocument.DOC_TYPE_DEVELOP_PLAN -> "md";
            case ApplicationDocument.DOC_TYPE_TABLE_DESIGN -> "db";
            case ApplicationDocument.DOC_TYPE_ONTOLOGY -> "ontology";
            default -> "document";
        };
        WorkspaceSyncOperation operation = artifact(kind, fileType, document.getDocId(), document.getDocName(),
                "create".equals(kind) || "update".equals(kind) ? document : null);
        operation.getNode().put("docType", document.getDocType());
        operation.getNode().put("parentId", parentId);
        return operation;
    }
}
