package net.locode.platform.ai.service;

import net.locode.platform.ai.dto.SimpleRequest;

public interface DdeAgentManager {
    /**
     * 根据业务描述生成业务操作流JSON
     *
     * @param request 生成请求
     * @return 业务操作流JSON对象
     */
    Object generateOptFlow(SimpleRequest request);

    /**
     * 清除指定会话历史
     *
     * @param conversationId 会话ID
     */
    void clearHistory(String conversationId);
}
