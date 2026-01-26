package net.locode.platform.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 模块生成请求参数
 */
@Data
public abstract class AiRequestOptions {
    /**
     * 会话ID，用于区分不同的对话上下文
     */
    @Schema(description = "会话ID，用于区分不同的对话上下文",  example = "user123")
    private String conversationId;

    /**
     * 是否使用网页搜索（可选），默认false
     */
    @Schema(description = "是否使用网页搜索（可选），默认false")
    Boolean useWebSearch;

    /**
     * 温度参数（可选），控制回复的随机性，范围0-1，默认0.7
     */
    @Schema(description = "温度参数，控制回复的随机性，范围0-1", example = "0.7")
    private Double temperature;

    public boolean needSearchWeb(){
        return useWebSearch != null && useWebSearch;
    }
}
