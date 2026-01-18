package net.locode.platform.ai.service;

import net.locode.platform.ai.po.ChatRequest;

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
     * 清除指定会话的聊天历史
     *
     * @param conversationId 会话ID
     */
    void clearChatHistory(String conversationId);
}
