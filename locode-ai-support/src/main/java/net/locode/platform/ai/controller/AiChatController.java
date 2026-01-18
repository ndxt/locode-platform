package net.locode.platform.ai.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.ai.po.ChatRequest;
import net.locode.platform.ai.service.AiChatManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

/**
 * AI聊天控制器
 * 提供AI聊天接口
 */
@Controller
@RequestMapping("/ai/chat")
@Tag(name = "AI聊天服务", description = "提供AI聊天和上下文管理功能")
public class AiChatController extends BaseController {

    @Autowired
    private AiChatManager aiChatManager;

    /**
     * 发送聊天消息
     *
     * @param request 聊天请求参数
     * @return AI的回复内容
     */
    @PostMapping("/send")
    @WrapUpResponseBody
    @Operation(summary = "发送聊天消息", description = "发送消息给AI并获取回复，支持上下文记忆")
    public String chat(@RequestBody ChatRequest request) {
        return aiChatManager.chat(request);
    }

    /**
     * 清除聊天历史
     *
     * @param conversationId 会话ID
     */
    @DeleteMapping("/history/{conversationId}")
    @WrapUpResponseBody
    @Operation(summary = "清除聊天历史", description = "清除指定会话的所有聊天记录")
    public void clearHistory(
            @Parameter(description = "会话ID", required = true)
            @PathVariable String conversationId) {
        aiChatManager.clearChatHistory(conversationId);
    }
}
