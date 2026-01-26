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
     * 用户输入的消息内容
     */
    @Schema(description = "用户输入的消息内容",  example = "你好，请介绍一下你自己")
    private String message;

    /**
     * 是否需要检索帮助文档
     */
    @Schema(description = "是否需要检索帮助文档（可选），默认false")
    Boolean needHelpDoc;

    /**
     * 系统提示词（可选），如果不指定则使用默认提示词
     */
    @Schema(description = "系统提示词（可选），如果不指定则使用默认提示词")
    private String systemPrompt;

    public boolean needSearchHelpDoc(){
        return needHelpDoc != null && needHelpDoc;
    }
}
