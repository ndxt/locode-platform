package net.locode.platform.workflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

/**
 * 强制修改流程状态的命令。
 */
@Schema(description = "强制修改流程状态命令")
@Data
public class FlowStateUpdateCommand {

    @Schema(title = "流程实例ID（单条，与 flowInstIds 二选一）")
    private String flowInstId;

    @Schema(title = "流程实例ID列表（批量，与 flowInstId 二选一）")
    private List<String> flowInstIds;

    @Schema(title = "目标状态")
    private String instState;

    @Schema(title = "操作说明")
    private String desc;
}
