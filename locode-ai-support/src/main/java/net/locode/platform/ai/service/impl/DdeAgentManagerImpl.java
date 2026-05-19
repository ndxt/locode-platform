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
    private static final double DDE_TEMPERATURE = 0.4;

    private static final String CONTROL_NODE_GUIDE = "控制节点类型：start、results、branch、cycle、jumpCycle、finishCycle。"
            + "start/results 必须存在；branch 后的边必须包含 expression；"
            + "cycle/jumpCycle/finishCycle 参考示例的 callParams。";

    private static final List<String> CONTROL_NODE_TYPES = List.of(
            "start", "results", "branch", "cycle", "jumpCycle", "finishCycle", "callModule");


    private final ChatClient chatClient;
    private final String optNodeSpecification;
    private final String optFlowExample;
    private final Map<String, String> nodeTypeDescriptions;
    private final String nodeTypeSummary;

    @Autowired
    public DdeAgentManagerImpl(ChatClient.Builder chatClientBuilder, ChatMemory chatMemory) {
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

        this.optNodeSpecification = AiRequestUtils.readPromptFromResource(FLOW_SPEC_RESOURCE);
        this.optFlowExample = AiRequestUtils.readPromptFromResource(FLOW_EXAMPLE_RESOURCE);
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

    private List<String> planNodeTypes(String description, SimpleRequest request) {
        String prompt = "请根据业务描述选择需要的操作节点类型，仅输出JSON数组，例如：[\"sqlQuery\",\"filter\"]。\n"
                + "只能从下列操作节点类型中选择，不要输出控制节点：\n"
                + nodeTypeSummary + "\n"
                + "业务描述:\n" + description + "\n";
        // 使用独立的conversationId，避免Step 1的对话历史污染Step 2
        String originalConvId = request.getConversationId();
        request.setConversationId(originalConvId + "-plan");
        String response = callAgent(request, AGENT_SYSTEM_PROMPT, prompt);
        request.setConversationId(originalConvId);
        String cleaned = AiRequestUtils.cleanJsonOutput(response);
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
        String cleaned = AiRequestUtils.cleanJsonOutput(response);
        JSONObject flow = tryParseFlow(cleaned);
        ValidationResult result = validateFlow(flow);
        int attempts = 0;
        while (result.hasError() && attempts < MAX_REPAIR_ATTEMPTS) {
            String repairPrompt = buildRepairPrompt(description, cleaned, result.errors, selectedTypes);
            response = callAgent(request, AGENT_SYSTEM_PROMPT, repairPrompt);
            cleaned = AiRequestUtils.cleanJsonOutput(response);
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

        // --- 节点校验 ---
        Map<String, JSONObject> nodeIndex = new LinkedHashMap<>();
        Set<String> nodeIds = new HashSet<>();
        Set<String> cycleNodeIds = new HashSet<>();
        Set<String> finishCycleNodeIds = new HashSet<>();
        Set<String> branchNodeIds = new HashSet<>();
        boolean hasStart = false;
        boolean hasResults = false;
        String startNodeId = null;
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
                } else if (!isValidNodeType(type)) {
                    errors.add("nodes[" + i + "].type不合法: " + type
                            + "，必须是控制节点或已注册的操作节点类型");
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
                    startNodeId = id;
                }
                if ("results".equals(type)) {
                    hasResults = true;
                }
                if ("cycle".equals(type) && id != null) {
                    cycleNodeIds.add(id);
                }
                if ("finishCycle".equals(type) && id != null) {
                    finishCycleNodeIds.add(id);
                }
                if ("branch".equals(type) && id != null) {
                    branchNodeIds.add(id);
                }
            }
        }
        if (!hasStart) {
            errors.add("缺少start节点");
        }
        if (!hasResults) {
            errors.add("缺少results节点");
        }
        // cycle/finishCycle配对检查
        if (!cycleNodeIds.isEmpty() && finishCycleNodeIds.isEmpty()) {
            errors.add("存在cycle节点但缺少finishCycle节点，循环体必须有结束节点");
        }

        // --- 边校验 ---
        // 构建邻接表用于连通性检查
        Map<String, Set<String>> adjacency = new HashMap<>();
        // 记录branch节点的出边
        Map<String, List<JSONObject>> branchOutEdges = new HashMap<>();
        for (String bid : branchNodeIds) {
            branchOutEdges.put(bid, new ArrayList<>());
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
                // branch节点后的边必须有expression
                if (StringUtils.isNotBlank(sourceNodeId)) {
                    JSONObject sourceNode = nodeIndex.get(sourceNodeId);
                    if (sourceNode != null && "branch".equals(sourceNode.getString("type"))
                            && StringUtils.isBlank(edge.getString("expression"))) {
                        errors.add("branch节点后的边必须填写expression");
                    }
                    // 收集branch出边
                    if (branchOutEdges.containsKey(sourceNodeId)) {
                        branchOutEdges.get(sourceNodeId).add(edge);
                    }
                }
                // 构建邻接表
                if (StringUtils.isNotBlank(sourceNodeId) && StringUtils.isNotBlank(targetNodeId)) {
                    adjacency.computeIfAbsent(sourceNodeId, k -> new HashSet<>()).add(targetNodeId);
                }
            }
        }

        // branch节点应至少有2条出边（含一条else）
        for (Map.Entry<String, List<JSONObject>> entry : branchOutEdges.entrySet()) {
            List<JSONObject> outEdges = entry.getValue();
            if (outEdges.size() < 2) {
                errors.add("branch节点 " + entry.getKey() + " 应至少有2条出边（含else分支）");
            } else {
                boolean hasElse = outEdges.stream()
                        .anyMatch(e -> "else".equalsIgnoreCase(
                                StringUtils.trimToEmpty(e.getString("expression"))));
                if (!hasElse) {
                    errors.add("branch节点 " + entry.getKey() + " 建议包含一条expression为\"else\"的兜底分支");
                }
            }
        }

        // 图连通性检查：从start出发BFS，所有节点应可达
        if (startNodeId != null && !nodeIndex.isEmpty()) {
            Set<String> reachable = new HashSet<>();
            Queue<String> queue = new LinkedList<>();
            queue.add(startNodeId);
            reachable.add(startNodeId);
            while (!queue.isEmpty()) {
                String current = queue.poll();
                Set<String> neighbors = adjacency.getOrDefault(current, Collections.emptySet());
                for (String neighbor : neighbors) {
                    if (reachable.add(neighbor)) {
                        queue.add(neighbor);
                    }
                }
            }
            for (String nodeId : nodeIndex.keySet()) {
                if (!reachable.contains(nodeId)) {
                    errors.add("节点 " + nodeId + " 从start不可达，可能是孤立节点");
                }
            }
        }

        return new ValidationResult(errors);
    }

    private boolean isValidNodeType(String type) {
        return CONTROL_NODE_TYPES.contains(type) || nodeTypeDescriptions.containsKey(type);
    }

    private String buildFlowPrompt(String description, List<String> selectedTypes) {
        String controlContext = buildCallParamsContext(CONTROL_NODE_TYPES);
        String callParamsContext = buildCallParamsContext(selectedTypes);
        String filteredSummary = buildFilteredNodeTypeSummary(selectedTypes);
        return "请根据业务描述生成业务操作流JSON，只输出JSON，不要任何解释或代码块。\n"
                + "业务描述:\n" + description + "\n\n"
                + CONTROL_NODE_GUIDE + "\n\n"
                + "控制节点callParams模板:\n" + controlContext + "\n\n"
                + "操作节点类型说明(必须从中选择):\n" + filteredSummary + "\n\n"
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
        String controlContext = buildCallParamsContext(CONTROL_NODE_TYPES);
        String filteredSummary = buildFilteredNodeTypeSummary(selectedTypes);
        return "请修复下面的业务操作流JSON，使其完全符合规范，仅输出修复后的JSON，不要任何解释。\n"
                + "业务描述:\n" + description + "\n\n"
                + "问题列表:\n" + errBuilder + "\n"
                + "原始JSON:\n" + originalJson + "\n\n"
                + CONTROL_NODE_GUIDE + "\n\n"
                + "控制节点callParams模板:\n" + controlContext + "\n\n"
                + "操作节点类型说明(必须从中选择):\n" + filteredSummary + "\n\n"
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
        return builder.isEmpty() ? "无" : builder.toString();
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
        // 若调用方未指定温度，使用DDE Agent默认温度0.4（低随机性，提高JSON生成稳定性）
        if (request.getTemperature() == null) {
            request.setTemperature(DDE_TEMPERATURE);
        }
        return chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(systemPrompt)
                .user(userPrompt)
                .options(AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
    }

    private static Map<String, String> readNodeTypeDescriptions(String resourcePath) {
        String content = AiRequestUtils.readPromptFromResource(resourcePath);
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

    private String buildFilteredNodeTypeSummary(List<String> selectedTypes) {
        if (selectedTypes == null || selectedTypes.isEmpty()) {
            return nodeTypeSummary;
        }
        StringBuilder builder = new StringBuilder();
        for (String type : selectedTypes) {
            String desc = nodeTypeDescriptions.get(type);
            if (desc != null) {
                builder.append("- ").append(type).append(": ").append(desc).append('\n');
            }
        }
        return builder.isEmpty() ? nodeTypeSummary : builder.toString();
    }

    private record ValidationResult(List<String> errors) {
        private boolean hasError() {
                return errors != null && !errors.isEmpty();
            }
        }
}
