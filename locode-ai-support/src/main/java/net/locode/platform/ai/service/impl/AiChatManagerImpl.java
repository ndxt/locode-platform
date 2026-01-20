package net.locode.platform.ai.service.impl;


import com.alibaba.cloud.ai.dashscope.api.DashScopeApi;
import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatModel;
import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.cloud.ai.dashscope.spec.DashScopeApiSpec;
import net.locode.platform.ai.dto.ChatRequest;
import net.locode.platform.ai.service.AiChatManager;
import net.locode.platform.ai.utils.AiRequestUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.MessageChatMemoryAdvisor;
import org.springframework.ai.chat.client.advisor.SimpleLoggerAdvisor;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.ai.chat.memory.InMemoryChatMemoryRepository;
import org.springframework.ai.chat.memory.MessageWindowChatMemory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.Disposable;

import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/**
 * AI聊天管理实现类
 * 使用Spring AI Alibaba集成阿里云的（灵积）平台(DashScope) 的通义千问大模型
 * 使用内存存储聊天上下文
 */
@Service
public class AiChatManagerImpl implements AiChatManager {

    private static final String DEFAULT_SYSTEM_PROMPT = "你是程序设计高手，擅长整理各种格式的文件，特别是自定义json格式！";

    private final ChatClient chatClient;
    private final ChatMemory chatMemory;

    @Autowired
    public AiChatManagerImpl(ChatClient.Builder chatClientBuilder) {
        // 创建聊天记忆存储，最多保留100条消息
        this.chatMemory = MessageWindowChatMemory.builder()
                .chatMemoryRepository(new InMemoryChatMemoryRepository())
                .maxMessages(100)
                .build();

        // 构建ChatClient
        this.chatClient = chatClientBuilder
                .defaultSystem(DEFAULT_SYSTEM_PROMPT)
                // 添加聊天记忆Advisor
                .defaultAdvisors(
                        MessageChatMemoryAdvisor.builder(chatMemory)
                                .build()
                )
                // 添加日志Advisor
                .defaultAdvisors(
                        new SimpleLoggerAdvisor()
                )
                // 设置DashScope选项
                .defaultOptions(
                        DashScopeChatOptions.builder()
                                .topP(0.7)
                                .build()
                )
                .build();
    }

    /**
     * 构建聊天请求的Prompt
     *
     * @param request 聊天请求参数
     * @return 配置好的ChatClient请求规范
     */
    private ChatClient.ChatClientRequestSpec buildPrompt(ChatRequest request) {
        // 使用conversationId作为会话标识，Spring AI会自动管理上下文
        var promptBuilder = chatClient.prompt()
                .user(request.getMessage())
                .advisors(advisorSpec -> advisorSpec
                        .param("conversationId", request.getConversationId()));

        // 如果指定了自定义系统提示词，则使用自定义提示词
        if (StringUtils.isNotBlank(request.getSystemPrompt())) {
            promptBuilder.system(request.getSystemPrompt());
        }

        // 如果指定了温度参数，则使用自定义温度； 不支持在extraBody添加plugins参数
        promptBuilder.options(
                AiRequestUtils.buildChatOptions(request));

        return promptBuilder;
    }

    @Override
    public String chat(ChatRequest request) {
        return buildPrompt(request).call().content();
    }

    @Override
    public Disposable streamChat(ChatRequest request,
                                 Consumer<String> onNext,
                                 Runnable onComplete,
                                 Consumer<Throwable> onError) {
        try {
            // 使用 stream() 方法获取流式响应
            return buildPrompt(request)
                    .stream()
                    .content()
                    .subscribe(
                        onNext,      // 每个 chunk 的处理
                        onError,     // 错误处理
                        onComplete   // 完成处理
                    );
        } catch (Exception e) {
            onError.accept(e);
            return () -> {}; // 返回空的 Disposable
        }
    }

    @Override
    public void clearChatHistory(String conversationId) {
        chatMemory.clear(conversationId);
    }
}
