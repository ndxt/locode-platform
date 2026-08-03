package net.locode.platform.workflow.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 流程版本迁移命令。
 */
@Schema(description = "流程版本迁移命令")
@Data
public class FlowVersionUpgradeCommand {

    @Schema(title = "目标版本号，0 或空 表示最新版本")
    private Integer newVersion;

    @Schema(title = "原版本号，0 或空 表示最新版本")
    private Integer oldVersion;
}
