package net.locode.platform.application.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

@Data
@Schema(title = "工作区同步提交")
public class WorkspaceSyncCommitCommand implements Serializable {
    private static final long serialVersionUID = 1L;

    @Schema(title = "幂等操作ID")
    private String operationId;

    @Schema(title = "本地事务ID")
    private String transactionId;

    @Schema(title = "客户端ID")
    private String clientId;

    @Schema(title = "提交基准版本")
    private String baseRevision;

    @Schema(title = "操作列表")
    private List<WorkspaceSyncOperation> operations = new ArrayList<>();
}
