package net.locode.platform.ai.service.impl;

import com.alibaba.cloud.ai.dashscope.chat.DashScopeChatOptions;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ai.dto.Text2SqlRequest;
import net.locode.platform.ai.service.Text2SqlManager;
import net.locode.platform.ai.utils.AiRequestUtils;
import net.locode.platform.resource.dao.MetaTableDao;
import org.apache.commons.lang3.StringUtils;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.MessageChatMemoryAdvisor;
import org.springframework.ai.chat.client.advisor.SimpleLoggerAdvisor;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class Text2SqlManagerImpl implements Text2SqlManager {

    private static final String PARAM_DRIVER_SQL_PROMPT_RESOURCE = "prompt/ParamDriverSql.md";
    private static final String TABLE_PICK_SYSTEM_PROMPT = "你是数据库分析助手，负责根据任务描述在表摘要中选择相关表。";

    private final ChatClient chatClient;
    private final String paramDriverSqlPrompt;

    @Autowired
    private MetaTableDao metaTableDao;

    @Autowired
    public Text2SqlManagerImpl(ChatClient.Builder chatClientBuilder,
                               ChatMemory chatMemory) {
        this.chatClient = chatClientBuilder
                .defaultSystem("你是SQL助手。")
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
        this.paramDriverSqlPrompt = AiRequestUtils.readPromptFromResource(PARAM_DRIVER_SQL_PROMPT_RESOURCE);
    }

    @Override
    public Object generateParamsDriverSql(Text2SqlRequest request) {
        String description = StringUtils.trimToEmpty(request.getDescription());
        if (StringUtils.isBlank(description)) {
            throw new IllegalArgumentException("任务描述不能为空");
        }

        String[] tableIds = normalizeTableIds(request.getTableIds());
        if (tableIds == null || tableIds.length == 0) {
            String databaseId = StringUtils.trimToEmpty(request.getDatabaseId());
            if (StringUtils.isBlank(databaseId)) {
                throw new IllegalArgumentException("数据库ID不能为空");
            }
            JSONArray tableSummary = metaTableDao.listTableSummary(databaseId);
            if (tableSummary == null || tableSummary.isEmpty()) {
                throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "数据库表摘要为空");
            }
            tableIds = resolveTableIds(description, tableSummary, request);
        }

        JSONArray metaTables = metaTableDao.listMetaTableForAi(tableIds);
        if (metaTables == null || metaTables.isEmpty()) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "未获取到表结构信息");
        }

        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(paramDriverSqlPrompt)
                .user(buildSqlPrompt(description, metaTables))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = cleanJsonOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "AI未返回有效的参数驱动SQL");
        }
        try {
            return JSON.parse(cleaned);
        } catch (Exception ex) {
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED, "AI返回的参数驱动SQL格式无法解析", ex);
        }
    }

    private String[] resolveTableIds(String description, JSONArray tableSummary, Text2SqlRequest request) {
        String response = chatClient.prompt()
                .advisors(advisorSpec ->
                        advisorSpec.param("conversationId", request.getConversationId()))
                .system(TABLE_PICK_SYSTEM_PROMPT)
                .user(buildTableSelectionPrompt(description, tableSummary))
                .options(
                        AiRequestUtils.buildChatOptions(request))
                .call()
                .content();
        String cleaned = cleanJsonOutput(response);
        if (StringUtils.isBlank(cleaned)) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "AI未返回有效的表选择结果");
        }

        JSONArray selected;
        try {
            selected = JSON.parseArray(cleaned);
        } catch (Exception ex) {
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED, "AI返回的表选择结果无法解析", ex);
        }
        if (selected == null || selected.isEmpty()) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "未选择到相关表");
        }

        Set<String> availableIds = new HashSet<>();
        Map<String, String> nameIndex = new HashMap<>();
        for (int i = 0; i < tableSummary.size(); i++) {
            JSONObject item = tableSummary.getJSONObject(i);
            if (item == null) {
                continue;
            }
            String tableId = StringUtils.trimToEmpty(item.getString("tableId"));
            if (StringUtils.isNotBlank(tableId)) {
                availableIds.add(tableId);
            }
            String tableName = StringUtils.trimToEmpty(item.getString("tableName"));
            if (StringUtils.isNotBlank(tableName) && StringUtils.isNotBlank(tableId)) {
                nameIndex.put(tableName.toLowerCase(Locale.ROOT), tableId);
            }
        }

        List<String> resolved = new ArrayList<>();
        for (int i = 0; i < selected.size(); i++) {
            String candidate = StringUtils.trimToEmpty(selected.getString(i));
            if (StringUtils.isBlank(candidate)) {
                continue;
            }
            if (availableIds.contains(candidate)) {
                resolved.add(candidate);
                continue;
            }
            String byName = nameIndex.get(candidate.toLowerCase(Locale.ROOT));
            if (StringUtils.isNotBlank(byName)) {
                resolved.add(byName);
            }
        }

        if (resolved.isEmpty()) {
            throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION, "未解析出有效的表ID");
        }
        return resolved.toArray(new String[0]);
    }

    private static String[] normalizeTableIds(String[] tableIds) {
        if (tableIds == null || tableIds.length == 0) {
            return null;
        }
        List<String> normalized = new ArrayList<>();
        for (String tableId : tableIds) {
            String trimmed = StringUtils.trimToEmpty(tableId);
            if (StringUtils.isNotBlank(trimmed)) {
                normalized.add(trimmed);
            }
        }
        return normalized.isEmpty() ? null : normalized.toArray(new String[0]);
    }

    private static String buildTableSelectionPrompt(String description, JSONArray tableSummary) {
        return "请根据任务描述，从下列表摘要中选择相关表，只输出JSON数组，元素为TABLE_ID。\n"
                + "任务描述:\n" + description + "\n\n"
                + "表摘要(JSON数组):\n" + tableSummary.toJSONString() + "\n";
    }

    private static String buildSqlPrompt(String description, JSONArray metaTables) {
        return "请根据任务描述和表结构信息生成参数驱动SQL。\n"
                + "任务描述:\n" + description + "\n\n"
                + "表结构信息(JSON数组):\n" + metaTables.toJSONString() + "\n";
    }

    private static String cleanJsonOutput(String content) {
        if (StringUtils.isBlank(content )) {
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
        int arrStart = trimmed.indexOf('[');
        int arrEnd = trimmed.lastIndexOf(']');
        int objStart = trimmed.indexOf('{');
        int objEnd = trimmed.lastIndexOf('}');
        if (arrStart >= 0 && arrEnd > arrStart && (objStart < 0 || arrStart < objStart)) {
            return trimmed.substring(arrStart, arrEnd + 1).trim();
        }
        if (objStart >= 0 && objEnd > objStart) {
            return trimmed.substring(objStart, objEnd + 1).trim();
        }
        return trimmed;
    }

}
