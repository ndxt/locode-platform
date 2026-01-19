package net.locode.platform.ai.service;

import net.locode.platform.ai.dto.ChatRequest;
import net.locode.platform.ai.dto.WorkflowGenerateRequest;
import reactor.core.Disposable;

import java.util.function.Consumer;

/**
 * AI聊天管理接口
 * 提供聊天功能和上下文记录管理
 */
public interface AiChatManager {

    /**
     * 发送聊天消息并获取AI回复
     *
     * @param request 聊天请求参数
     * @return AI的回复内容
     */
    String chat(ChatRequest request);

    /**
     * 流式聊天，通过回调函数逐步返回AI生成的内容
     *
     * @param request 聊天请求参数
     * @param onNext 每次接收到新内容时的回调
     * @param onComplete 完成时的回调
     * @param onError 发生错误时的回调
     * @return Disposable 对象，用于取消订阅
     */
    Disposable streamChat(ChatRequest request,
                         Consumer<String> onNext,
                         Runnable onComplete,
                         Consumer<Throwable> onError);

    /**
     * 清除指定会话的聊天历史
     *
     * @param conversationId 会话ID
     */
    void clearChatHistory(String conversationId);

    /**
     * 根据文字描述生成工作流JSON
     *
     * @param request 工作流生成请求
     * @return 工作流JSON对象
     */
    Object generateWorkflow(WorkflowGenerateRequest request);
}
