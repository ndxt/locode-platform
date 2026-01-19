package net.locode.platform.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

/**
 * 模块生成请求参数
 */
@Data
@Schema(name = "模块生成请求", description = "根据文字描述生成应用模块列表JSON")
public class ModuleGenerateRequest implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 应用的文字描述
     */
    @Schema(description = "应用的文字描述", example = "生成一个关于风险投资项目的投后管理系统")
    private String description;
}
