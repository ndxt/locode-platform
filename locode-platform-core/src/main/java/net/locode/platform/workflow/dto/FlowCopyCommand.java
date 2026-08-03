package net.locode.platform.workflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 复制流程命令。
 */
@Schema(description = "复制流程命令")
@Data
public class FlowCopyCommand {

    @Schema(title = "源流程代码")
    private String flowCode;

    @Schema(title = "源流程版本，0 或空 表示最新版本")
    private Integer version;

    @Schema(title = "新流程名称")
    private String flowName;
}
