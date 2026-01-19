package net.locode.platform.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.io.Serial;
import java.io.Serializable;

/**
 * AI聊天请求参数
 */
@Data
@Schema(name = "AI聊天请求", description = "AI聊天请求参数")
@EqualsAndHashCode(callSuper = true)
public class ChatRequest extends AiRequestOptions implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 会话ID，用于区分不同的对话上下文
     */
    @Schema(description = "会话ID，用于区分不同的对话上下文",  example = "user123")
    private String conversationId;

    /**
     * 用户输入的消息内容
     */
    @Schema(description = "用户输入的消息内容",  example = "你好，请介绍一下你自己")
    private String message;

    /**
     * 系统提示词（可选），如果不指定则使用默认提示词
     */
    @Schema(description = "系统提示词（可选），如果不指定则使用默认提示词")
    private String systemPrompt;

    /**
     * 温度参数（可选），控制回复的随机性，范围0-1，默认0.7
     */
    @Schema(description = "温度参数，控制回复的随机性，范围0-1", example = "0.7")
    private Double temperature;
}
