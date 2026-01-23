package net.locode.platform.ai.service.impl;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ai.dto.SimpleRequest;
import net.locode.platform.ai.service.DdeAgentManager;
import net.locode.platform.ai.utils.AiRequestUtils;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;

@Service
public class DdeAgentManagerImpl implements DdeAgentManager {

    private static final Logger logger = LoggerFactory.getLogger(DdeAgentManagerImpl.class);

    private static final String AGENT_SYSTEM_PROMPT = "你是低代码平台业务逻辑编排Agent，"
            + "擅长将业务描述生成可运行的业务操作流程JSON。";
    private static final String FLOW_SPEC_RESOURCE = "template/optNodeSpecification.json";
    private static final String FLOW_EXAMPLE_RESOURCE = "template/optFlowExample.json";
    private static final String NODE_LIST_RESOURCE = "template/optNodeList.json";
    private static final String NODE_CALL_PARAMS_DIR = "template/nodeCallParams/";
    private static final int MAX_REPAIR_ATTEMPTS = 2;

    private static final String CONTROL_NODE_GUIDE = "控制节点类型：start、results、branch、cycle、jumpCycle、finishCycle。"
            + "start/results 必须存在；branch 后的边必须包含 expression；"
            + "cycle/jumpCycle/finishCycle 参考示例的 callParams。";

    private final ChatClient chatClient;
    private final ChatMemory chatMemory;
    private final String optNodeSpecification;
    private final String optFlowExample;
    private final Map<String, String> nodeTypeDescriptions;
    private final String nodeTypeSummary;

    @Autowired
    public DdeAgentManagerImpl(ChatClient.Builder chatClientBuilder) {
        this.chatMemory = MessageWindowChatMemory.builder()
                .chatMemoryRepository(new InMemoryChatMemoryRepository())
                .maxMessages(100)
                .build();

        this.chatClient = chatClientBuilder
                .defaultSystem(AGENT_SYSTEM_PROMPT)
                .defaultAdvisors(
                        MessageChatMemoryAdvisor.builder(chatMemory)
                                .build(),
                        new SimpleLoggerAdvisor()
                )
                .defaultOptions(
                        DashScopeChatOptions.builder()
                                .temperature(0.4)
                                .build()
                )
                .build();

        this.optNodeSpecification = readResource(FLOW_SPEC_RESOURCE);
        this.optFlowExample = readResource(FLOW_EXAMPLE_RESOURCE);
        this.nodeTypeDescriptions = readNodeTypeDescriptions(NODE_LIST_RESOURCE);
        this.nodeTypeSummary = buildNodeTypeSummary(this.nodeTypeDescriptions);
    }

    @Override
    public Object generateOptFlow(SimpleRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("业务描述不能为空");
        }

        List<String> selectedTypes = planNodeTypes(description, request);
        String response = callAgent(
                request,
                AGENT_SYSTEM_PROMPT,
                buildFlowPrompt(description, selectedTypes));
        return parseAndRepairFlow(request, description, response, selectedTypes);
    }

    @Override
    public void clearHistory(String conversationId) {
        chatMemory.clear(conversationId);
    }

    private List<String> planNodeTypes(String description, SimpleRequest request) {
        String prompt = "请根据业务描述选择需要的操作节点类型，仅输出JSON数组，例如：[\"sqlQuery\",\"filter\"]。\n"
                + "只能从下列操作节点类型中选择，不要输出控制节点：\n"
                + nodeTypeSummary + "\n"
                + "业务描述:\n" + description + "\n";
        String response = callAgent(request, AGENT_SYSTEM_PROMPT, prompt);
        String cleaned = cleanJsonOutput(response);
        List<String> types = new ArrayList<>();
        try {
            JSONArray array = JSON.parseArray(cleaned);
            for (int i = 0; i < array.size(); i++) {
                String type = StringUtils.trimToEmpty(array.getString(i));
                if (nodeTypeDescriptions.containsKey(type) && !types.contains(type)) {
                    types.add(type);
                }
            }
        } catch (Exception ex) {
            logger.warn("Failed to parse selected types, fall back to empty list. content={}", cleaned, ex);
        }
        return types;
    }

    private Object parseAndRepairFlow(SimpleRequest request,
                                      String description,
                                      String response,
                                      List<String> selectedTypes) {
        String cleaned = cleanJsonOutput(response);
        JSONObject flow = tryParseFlow(cleaned);
        ValidationResult result = validateFlow(flow);
        int attempts = 0;
        while (result.hasError() && attempts < MAX_REPAIR_ATTEMPTS) {
            String repairPrompt = buildRepairPrompt(description, cleaned, result.errors, selectedTypes);
            response = callAgent(request, AGENT_SYSTEM_PROMPT, repairPrompt);
            cleaned = cleanJsonOutput(response);
            flow = tryParseFlow(cleaned);
            result = validateFlow(flow);
            attempts++;
        }
        if (result.hasError()) {
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                    "AI生成的业务操作流不符合规范: " + String.join("; ", result.errors));
        }
        return flow;
    }

    private JSONObject tryParseFlow(String content) {
        if (StringUtils.isBlank(content)) {
            return null;
        }
        try {
            return JSON.parseObject(content);
        } catch (Exception ex) {
            logger.warn("Failed to parse flow JSON.", ex);
            return null;
        }
    }

    private ValidationResult validateFlow(JSONObject flow) {
        List<String> errors = new ArrayList<>();
        if (flow == null) {
            errors.add("无法解析JSON");
            return new ValidationResult(errors);
        }

        JSONArray nodes = flow.getJSONArray("nodes");
        JSONArray edges = flow.getJSONArray("edges");
        if (nodes == null || nodes.isEmpty()) {
            errors.add("nodes不能为空");
        }
        if (edges == null || edges.isEmpty()) {
            errors.add("edges不能为空");
        }

        Map<String, JSONObject> nodeIndex = new LinkedHashMap<>();
        Set<String> nodeIds = new HashSet<>();
        boolean hasStart = false;
        boolean hasResults = false;
        if (nodes != null) {
            for (int i = 0; i < nodes.size(); i++) {
                JSONObject node = nodes.getJSONObject(i);
                if (node == null) {
                    errors.add("nodes[" + i + "]为空");
                    continue;
                }
                String id = node.getString("id");
                String type = node.getString("type");
                if (StringUtils.isBlank(id)) {
                    errors.add("nodes[" + i + "].id不能为空");
                } else if (!nodeIds.add(id)) {
                    errors.add("节点id重复: " + id);
                } else {
                    nodeIndex.put(id, node);
                }
                if (StringUtils.isBlank(type)) {
                    errors.add("nodes[" + i + "].type不能为空");
                }
                if (node.getString("name") == null) {
                    errors.add("nodes[" + i + "].name不能为空");
                }
                if (node.getString("description") == null) {
                    errors.add("nodes[" + i + "].description不能为空");
                }
                if (node.get("exceptionAsError") == null) {
                    errors.add("nodes[" + i + "].exceptionAsError不能为空");
                }
                if (node.get("logLevel") == null) {
                    errors.add("nodes[" + i + "].logLevel不能为空");
                }
                if (node.getJSONObject("callParams") == null) {
                    errors.add("nodes[" + i + "].callParams必须是对象");
                }
                if (node.getJSONObject("position") == null) {
                    errors.add("nodes[" + i + "].position不能为空");
                }
                if ("start".equals(type)) {
                    hasStart = true;
                }
                if ("results".equals(type)) {
                    hasResults = true;
                }
            }
        }
        if (!hasStart) {
            errors.add("缺少start节点");
        }
        if (!hasResults) {
            errors.add("缺少results节点");
        }

        if (edges != null) {
            for (int i = 0; i < edges.size(); i++) {
                JSONObject edge = edges.getJSONObject(i);
                if (edge == null) {
                    errors.add("edges[" + i + "]为空");
                    continue;
                }
                if (StringUtils.isBlank(edge.getString("id"))) {
                    errors.add("edges[" + i + "].id不能为空");
                }
                if (edge.get("label") == null) {
                    errors.add("edges[" + i + "].label不能为空");
                }
                if (edge.get("expression") == null) {
                    errors.add("edges[" + i + "].expression不能为空");
                }
                if (edge.get("description") == null) {
                    errors.add("edges[" + i + "].description不能为空");
                }
                Object stepOrder = edge.get("stepOrder");
                if (stepOrder == null) {
                    errors.add("edges[" + i + "].stepOrder不能为空");
                }
                String edgeType = edge.getString("edgeType");
                if (!"P".equals(edgeType) && !"T".equals(edgeType)) {
                    errors.add("edges[" + i + "].edgeType必须是P或T");
                }
                String sourceNodeId = edge.getString("sourceNodeId");
                String targetNodeId = edge.getString("targetNodeId");
                if (StringUtils.isBlank(sourceNodeId)) {
                    errors.add("edges[" + i + "].sourceNodeId不能为空");
                } else if (!nodeIndex.containsKey(sourceNodeId)) {
                    errors.add("edges[" + i + "].sourceNodeId不存在: " + sourceNodeId);
                }
                if (StringUtils.isBlank(targetNodeId)) {
                    errors.add("edges[" + i + "].targetNodeId不能为空");
                } else if (!nodeIndex.containsKey(targetNodeId)) {
                    errors.add("edges[" + i + "].targetNodeId不存在: " + targetNodeId);
                }
                JSONObject layout = edge.getJSONObject("layout");
                if (layout == null) {
                    errors.add("edges[" + i + "].layout不能为空");
                } else {
                    if (layout.getJSONObject("labelPoint") == null) {
                        errors.add("edges[" + i + "].layout.labelPoint不能为空");
                    }
                    if (layout.getJSONArray("pointsList") == null) {
                        errors.add("edges[" + i + "].layout.pointsList不能为空");
                    }
                }
                if (StringUtils.isNotBlank(sourceNodeId)) {
                    JSONObject sourceNode = nodeIndex.get(sourceNodeId);
                    if (sourceNode != null && "branch".equals(sourceNode.getString("type"))
                            && StringUtils.isBlank(edge.getString("expression"))) {
                        errors.add("branch节点后的边必须填写expression");
                    }
                }
            }
        }

        return new ValidationResult(errors);
    }

    private String buildFlowPrompt(String description, List<String> selectedTypes) {
        String callParamsContext = buildCallParamsContext(selectedTypes);
        return "请根据业务描述生成业务操作流JSON，只输出JSON，不要任何解释或代码块。\n"
                + "业务描述:\n" + description + "\n\n"
                + CONTROL_NODE_GUIDE + "\n\n"
                + "操作节点类型说明(必须从中选择):\n" + nodeTypeSummary + "\n\n"
                + "操作节点callParams模板(若无模板则callParams用空对象{}):\n" + callParamsContext + "\n\n"
                + "业务操作流格式说明(必须遵循):\n" + optNodeSpecification + "\n\n"
                + "参考示例(字段命名和结构必须对齐):\n" + optFlowExample + "\n";
    }

    private String buildRepairPrompt(String description,
                                     String originalJson,
                                     List<String> errors,
                                     List<String> selectedTypes) {
        StringBuilder errBuilder = new StringBuilder();
        for (int i = 0; i < errors.size(); i++) {
            errBuilder.append(i + 1).append(". ").append(errors.get(i)).append('\n');
        }
        return "请修复下面的业务操作流JSON，使其完全符合规范，仅输出修复后的JSON，不要任何解释。\n"
                + "业务描述:\n" + description + "\n\n"
                + "问题列表:\n" + errBuilder + "\n"
                + "原始JSON:\n" + originalJson + "\n\n"
                + CONTROL_NODE_GUIDE + "\n\n"
                + "操作节点类型说明(必须从中选择):\n" + nodeTypeSummary + "\n\n"
                + "操作节点callParams模板(若无模板则callParams用空对象{}):\n"
                + buildCallParamsContext(selectedTypes) + "\n\n"
                + "业务操作流格式说明(必须遵循):\n" + optNodeSpecification + "\n\n"
                + "参考示例(字段命名和结构必须对齐):\n" + optFlowExample + "\n";
    }

    private String buildCallParamsContext(List<String> selectedTypes) {
        if (selectedTypes == null || selectedTypes.isEmpty()) {
            return "无";
        }
        StringBuilder builder = new StringBuilder();
        for (String type : selectedTypes) {
            String template = readNodeCallParams(type);
            if (StringUtils.isBlank(template)) {
                continue;
            }
            builder.append("[").append(type).append("]\n");
            builder.append(template).append("\n\n");
        }
        return builder.length() == 0 ? "无" : builder.toString();
    }

    private String readNodeCallParams(String type) {
        if (StringUtils.isBlank(type)) {
            return null;
        }
        String path = NODE_CALL_PARAMS_DIR + type + ".json";
        ClassPathResource resource = new ClassPathResource(path);
        if (!resource.exists()) {
            return null;
        }
        try (InputStream inputStream = resource.getInputStream()) {
            return StreamUtils.copyToString(inputStream, StandardCharsets.UTF_8);
        } catch (IOException e) {
            logger.warn("Failed to load callParams template: {}", path, e);
            return null;
        }
    }

    private String callAgent(SimpleRequest request, String systemPrompt, String userPrompt) {
        //关闭检索
        request.setUseWebSearch(false);
        return chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(systemPrompt)
                .user(userPrompt)
                .options(AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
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

    private static Map<String, String> readNodeTypeDescriptions(String resourcePath) {
        String content = readResource(resourcePath);
        JSONObject jsonObject = JSON.parseObject(content);
        Map<String, String> map = new LinkedHashMap<>();
        for (String key : jsonObject.keySet()) {
            map.put(key, jsonObject.getString(key));
        }
        return map;
    }

    private static String buildNodeTypeSummary(Map<String, String> descriptions) {
        StringBuilder builder = new StringBuilder();
        for (Map.Entry<String, String> entry : descriptions.entrySet()) {
            builder.append("- ").append(entry.getKey()).append(": ")
                    .append(entry.getValue()).append('\n');
        }
        return builder.toString();
    }

    private record ValidationResult(List<String> errors) {
        private boolean hasError() {
                return errors != null && !errors.isEmpty();
            }
        }
}
