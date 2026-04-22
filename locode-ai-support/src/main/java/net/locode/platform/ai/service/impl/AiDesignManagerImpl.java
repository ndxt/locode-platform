package net.locode.platform.ai.service.impl;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import net.locode.platform.ai.dto.SimpleRequest;
import net.locode.platform.ai.service.AiDesignManager;
import net.locode.platform.ai.utils.AiRequestUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.MessageChatMemoryAdvisor;
import org.springframework.ai.chat.client.advisor.SimpleLoggerAdvisor;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * AI设计管理实现类
 * 使用Spring AI Alibaba集成阿里云的（灵积）平台(DashScope) 的通义千问大模型
 */
@Service
public class AiDesignManagerImpl implements AiDesignManager {

    private static final String DESIGN_SYSTEM_PROMPT = "你是低代码平台的需求分析与流程设计专家，擅长将业务描述转为结构化JSON。";
    private static final String WORKFLOW_SYSTEM_PROMPT = "你是工作流设计专家，擅长将业务流程描述转换为结构化JSON。";
    private static final String MODULES_SYSTEM_PROMPT = "你是业务需求分析专家，需要结合公开资料（请联网检索）给出模块规划与说明。";
    private static final String WORKFLOW_SPEC_RESOURCE = "template/workflowSpecification.json";
    private static final String WORKFLOW_EXAMPLE_RESOURCE = "template/workflowExample.json";
    private static final String MODULES_SPEC_RESOURCE = "template/modules.json";
    private static final String TABLE_STRUCT_PROMPT_RESOURCE = "prompt/tableDesignJson.md";
    private static final String ROLE_FORMULA_PROMPT_RESOURCE = "prompt/roleFormula.md";
    private static final String FORMULA_FUNC_DESC_RESOURCE = "prompt/funcDesc.md";
    private static final String FORMULA_SYSTEM_PROMPT = "你是表达式生成专家，擅长根据需求生成可执行的复杂表达式。";

    private final ChatClient chatClient;
    private final String workflowSpecification;
    private final String workflowExample;
    private final String modulesSpecification;
    private final String tableStructSystemPrompt;
    private final String roleFormulaSystemPrompt;
    private final String formulaFuncDesc;

    @Autowired
    public AiDesignManagerImpl(ChatClient.Builder chatClientBuilder, ChatMemory chatMemory) {
        this.chatClient = chatClientBuilder
                .defaultSystem(DESIGN_SYSTEM_PROMPT)
                .defaultAdvisors(
                        MessageChatMemoryAdvisor.builder(chatMemory)
                                .build(),
                        new SimpleLoggerAdvisor()
                )
                .defaultOptions(
                        DashScopeChatOptions.builder()
                                .temperature(0.7)
                                .topP(0.2)
                                .build()
                )
                .build();

        this.workflowSpecification = AiRequestUtils.readPromptFromResource(WORKFLOW_SPEC_RESOURCE);
        this.workflowExample = AiRequestUtils.readPromptFromResource(WORKFLOW_EXAMPLE_RESOURCE);
        this.modulesSpecification = AiRequestUtils.readPromptFromResource(MODULES_SPEC_RESOURCE);
        this.tableStructSystemPrompt = AiRequestUtils.readPromptFromResource(TABLE_STRUCT_PROMPT_RESOURCE);
        this.roleFormulaSystemPrompt = AiRequestUtils.readPromptFromResource(ROLE_FORMULA_PROMPT_RESOURCE);
        this.formulaFuncDesc = AiRequestUtils.readPromptFromResource(FORMULA_FUNC_DESC_RESOURCE);
    }

    @Override
    public Object generateWorkflow(SimpleRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("流程描述不能为空");
        }

        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(WORKFLOW_SYSTEM_PROMPT)
                .user(buildWorkflowPrompt(description))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = AiRequestUtils.cleanJsonOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new IllegalStateException("AI未返回有效的工作流JSON");
        }
        return JSON.parse(cleaned);
    }

    @Override
    public Object generateModules(SimpleRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("应用描述不能为空");
        }
        // 使用网页搜索 相关领域知识
        request.setUseWebSearch(true);
        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(MODULES_SYSTEM_PROMPT)
                .user(buildModulesPrompt(description))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = AiRequestUtils.cleanJsonOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new IllegalStateException("AI未返回有效的模块JSON");
        }
        return JSON.parse(cleaned);
    }

    @Override
    public Object generateTableStruct(SimpleRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("模块功能描述不能为空");
        }
        // 使用网页搜索 相关领域知识
        request.setUseWebSearch(true);
        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(tableStructSystemPrompt)
                .user(buildTableStructPrompt(description))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = AiRequestUtils.cleanJsonOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "AI未返回有效的表结构JSON");
        }
        return JSON.parse(cleaned);
    }

    @Override
    public String generatePermissionExpression(SimpleRequest request) {
        String prompt = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(prompt)) {
            throw new IllegalArgumentException("权限表达式提示不能为空");
        }
        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(roleFormulaSystemPrompt)
                .user(buildPermissionExpressionPrompt(prompt))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = AiRequestUtils.cleanTextOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "AI未返回有效的权限表达式");
        }
        return cleaned;
    }

    @Override
    public String generateFormula(SimpleRequest request) {
        String prompt = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(prompt)) {
            throw new IllegalArgumentException("表达式提示不能为空");
        }
        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(FORMULA_SYSTEM_PROMPT)
                .user(buildFormulaPrompt(prompt))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = AiRequestUtils.cleanTextOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "AI未返回有效的表达式");
        }
        return cleaned;
    }

    private String buildWorkflowPrompt(String description) {
        return "请根据下面的流程描述生成工作流JSON，只输出JSON，不要任何解释或代码块。\n"
                + "流程描述:\n" + description + "\n\n"
                + "工作流格式说明(必须遵循):\n" + workflowSpecification + "\n\n"
                + "参考示例(字段命名和结构对齐，LineAttrs使用示例中的字段名):\n" + workflowExample + "\n";
    }

    private String buildModulesPrompt(String description) {
        return "请根据下面的应用描述生成模块描述JSON，只输出JSON，不要任何解释或代码块。\n"
                + "要求：尽量结合公开资料进行分析（如无法检索，基于常识合理推断）。\n"
                + "应用描述:\n" + description + "\n\n"
                + "模块JSON格式说明(必须遵循):\n" + modulesSpecification + "\n";
    }

    private String buildTableStructPrompt(String description) {
        return "请根据下面的模块功能描述生成表结构JSON，只输出JSON，不要任何解释或代码块。\n"
                + "模块功能描述:\n" + description + "\n\n"
                + "要求：设计与该模块相关的核心表与关系；字段命名使用大写下划线；主键与外键明确；"
                + "modules.tables、relations 与 tables.tableInfo 中的 tableId/tableName 保持一致；"
                + "关系坐标可使用简单的递增数值，但必须是有效数字。\n";
    }

    private String buildPermissionExpressionPrompt(String prompt) {
        return "需求描述:\n" + prompt + "\n";
    }

    private String buildFormulaPrompt(String prompt) {
        return "需求描述:\n" + prompt + "\n\n"
                + "生成要求:\n"
                + "1) 仅输出表达式本身，不要解释或代码块。\n"
                + "2) 表达式可以包含 + - * / 四则运算。\n"
                + "3) 表达式可以包含比较运算符 (>, >=, <, <=, <>)。\n"
                + "4) 表达式可以包含逻辑运算符 &&、||、!。\n"
                + "5) 表达式可以包含内置函数调用。\n"
                + "6) 可以使用括号控制优先级，优先使用需求中提到的变量或字段。\n\n"
                + "内置函数说明:\n" + formulaFuncDesc + "\n";
    }

}
