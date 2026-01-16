package net.locode.platform.ai.service.impl;


import net.locode.platform.ai.service.AiChatManager;
import net.locode.platform.config.ApplicationProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * AI聊天管理实现类
 * 使用Spring AI Alibaba集成通义千问大模型(DashScope)
 * 使用Redis存储聊天上下文
 */
@Service
public class AiChatManagerImpl implements AiChatManager {


    @Autowired
    private ApplicationProperties applicationProperties;

}
