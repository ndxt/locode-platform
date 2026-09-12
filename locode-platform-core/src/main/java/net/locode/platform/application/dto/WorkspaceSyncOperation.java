package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSONObject;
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

    @Schema(title = "兼容 Manifest，仅迁移工具可使用")
    private JSONObject manifest;

    @Schema(title = "保持未归类", description = "仅更新已有未登记对象的草稿，不创建目录引用")
    private Boolean unclassified;

    @Schema(title = "保存后是否发布")
    private Boolean publish;
}
