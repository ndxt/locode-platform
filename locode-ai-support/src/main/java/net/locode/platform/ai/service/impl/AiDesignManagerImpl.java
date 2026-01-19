package net.locode.platform.ai.service.impl;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.fastjson2.JSON;
import net.locode.platform.ai.dto.WorkflowGenerateRequest;
import net.locode.platform.ai.service.AiDesignManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.SimpleLoggerAdvisor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StreamUtils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * AI设计管理实现类
 * 使用Spring AI Alibaba集成通义千问大模型(DashScope)
 */
@Service
public class AiDesignManagerImpl implements AiDesignManager {

    private static final String WORKFLOW_SYSTEM_PROMPT = "你是工作流设计专家，擅长将业务流程描述转换为结构化JSON。";
    private static final String WORKFLOW_SPEC_RESOURCE = "template/workflowSpecification.json";
    private static final String WORKFLOW_EXAMPLE_RESOURCE = "template/workflowExample.json";

    private final ChatClient chatClient;
    private final String workflowSpecification;
    private final String workflowExample;

    @Autowired
    public AiDesignManagerImpl(ChatClient.Builder chatClientBuilder) {
        this.chatClient = chatClientBuilder
                .defaultSystem(WORKFLOW_SYSTEM_PROMPT)
                .defaultAdvisors(new SimpleLoggerAdvisor())
                .defaultOptions(
                        DashScopeChatOptions.builder()
                                .topP(0.2)
                                .build()
                )
                .build();

        this.workflowSpecification = readResource(WORKFLOW_SPEC_RESOURCE);
        this.workflowExample = readResource(WORKFLOW_EXAMPLE_RESOURCE);
    }

    @Override
    public Object generateWorkflow(WorkflowGenerateRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("流程描述不能为空");
        }

        String response = chatClient.prompt()
                .user(buildWorkflowPrompt(description))
                .call()
                .content();
        String cleaned = cleanJsonOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new IllegalStateException("AI未返回有效的工作流JSON");
        }
        return JSON.parse(cleaned);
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
