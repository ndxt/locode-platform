package net.locode.platform.ai.service.impl;


import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.fastjson2.JSON;
import net.locode.platform.ai.dto.ChatRequest;
import net.locode.platform.ai.dto.WorkflowGenerateRequest;
import net.locode.platform.ai.service.AiChatManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.MessageChatMemoryAdvisor;
import org.springframework.ai.chat.client.advisor.SimpleLoggerAdvisor;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.ai.chat.memory.InMemoryChatMemoryRepository;
import org.springframework.ai.chat.memory.MessageWindowChatMemory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StreamUtils;
import reactor.core.Disposable;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

/**
 * AI聊天管理实现类
 * 使用Spring AI Alibaba集成通义千问大模型(DashScope)
 * 使用内存存储聊天上下文
 */
@Service
public class AiChatManagerImpl implements AiChatManager {

    private static final String DEFAULT_SYSTEM_PROMPT = "你是程序设计高手，擅长整理各种格式的文件，特别是自定义json格式！";
    private static final String WORKFLOW_SYSTEM_PROMPT = "你是工作流设计专家，擅长将业务流程描述转换为结构化JSON。";
    private static final String WORKFLOW_SPEC_RESOURCE = "template/workflowSpecification.json";
    private static final String WORKFLOW_EXAMPLE_RESOURCE = "template/workflowExample.json";

    private final ChatClient chatClient;
    private final ChatMemory chatMemory;
    private final String workflowSpecification;
    private final String workflowExample;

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

        this.workflowSpecification = readResource(WORKFLOW_SPEC_RESOURCE);
        this.workflowExample = readResource(WORKFLOW_EXAMPLE_RESOURCE);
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

        // 如果指定了温度参数，则使用自定义温度
        if (request.getTemperature() != null) {
            promptBuilder.options(DashScopeChatOptions.builder()
                    .topP(request.getTemperature())
                    .build());
        }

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

    @Override
    public Object generateWorkflow(WorkflowGenerateRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("流程描述不能为空");
        }

        String conversationId = "workflow_gen_" + System.nanoTime();
        try {
            String response = chatClient.prompt()
                    .system(WORKFLOW_SYSTEM_PROMPT)
                    .user(buildWorkflowPrompt(description))
                    .advisors(advisorSpec -> advisorSpec.param("conversationId", conversationId))
                    .options(DashScopeChatOptions.builder()
                            .topP(0.2)
                            .build())
                    .call()
                    .content();
            String cleaned = cleanJsonOutput(response);
            if (StringUtils.isBlank(cleaned)) {
                throw new IllegalStateException("AI未返回有效的工作流JSON");
            }
            return JSON.parse(cleaned);
        } finally {
            chatMemory.clear(conversationId);
        }
    }

    private String buildWorkflowPrompt(String description) {
        return "请根据下面的流程描述生成工作流JSON，只输出JSON，不要任何解释或代码块。\n"
                + "流程描述:\n" + description + "\n\n"
                + "工作流格式说明(必须遵循):\n" + workflowSpecification + "\n\n"
                + "参考示例(字段命名和结构对齐，LineAttrs使用示例中的字段名):\n" + workflowExample + "\n";
    }

    private static String cleanJsonOutput(String content) {
        if (content == null) {
            return "";
        }
        String trimmed = content.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            int lastFence = trimmed.lastIndexOf("```");
            if (firstNewline > -1 && lastFence > firstNewline) {
                trimmed = trimmed.substring(firstNewline + 1, lastFence).trim();
            }
        }
        int start = trimmed.indexOf('{');
        int end = trimmed.lastIndexOf('}');
        if (start >= 0 && end > start) {
            trimmed = trimmed.substring(start, end + 1).trim();
        }
        return trimmed;
    }

    private static String readResource(String path) {
        ClassPathResource resource = new ClassPathResource(path);
        try (InputStream inputStream = resource.getInputStream()) {
            return StreamUtils.copyToString(inputStream, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("无法加载资源: " + path, e);
        }
    }
}
