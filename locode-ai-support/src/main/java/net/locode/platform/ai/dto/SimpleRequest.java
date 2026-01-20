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
public class SimpleRequest extends AiRequestOptions implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 流程的文字描述
     */
    @Schema(description = "任务文字描述", example = "员工请假需要人事和部门领导审批，都同意后才可以通过，否则员工可放弃或修改后再次申请。")
    private String description;
}
