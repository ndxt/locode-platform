package net.locode.platform.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.io.Serial;
import java.io.Serializable;

/**
 * 工作流生成请求参数
 */

@Data
@Schema(name = "工作流生成请求", description = "根据文字描述生成工作流JSON")
@EqualsAndHashCode(callSuper = true)
public class Text2SqlRequest extends AiRequestOptions implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(description = "数据库ID（resourceId），在这个数据库中的表中生成sql",  example = "resource123")
    private String databaseId;

    @Schema(description = "表id集合, 在这些表中生成sql，可以为空，优先级高于databaseId",  example = "[table001, table002]")
    private String [] tableIds;
    /**
     * 流程的文字描述
     */
    @Schema(description = "任务文字描述", example = "查询去年所有销售业绩为优秀（任务完成率>90%)的员工列表，并附上其销售总额和排名。")
    private String description;
}
