package net.locode.platform.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 模块生成请求参数
 */
@Data
public abstract class AiRequestOptions {

    @Schema(description = "是否使用网页搜索（可选），默认false")
    Boolean useWebSearch;

    /**
     * 温度参数（可选），控制回复的随机性，范围0-1，默认0.7
     */
    @Schema(description = "温度参数，控制回复的随机性，范围0-1", example = "0.7")
    private Double temperature;
}
