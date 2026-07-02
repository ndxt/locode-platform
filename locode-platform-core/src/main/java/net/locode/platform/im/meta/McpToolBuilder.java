package net.locode.platform.im.meta;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

/**
 * 将 OptApiInfo 信息转换为 MCP Tool 描述（符合 MCP Tools 规范）
 * <p>
 * 两种粒度：
 *  - summary：{name, description}，用于 Agent 首轮意图匹配（省 token）
 *  - full：{name, description, inputSchema, _meta}，用于命中后取参数定义
 * <p>
 * 数据来源（OptApiInfoDao 返回的 JSONArray 行，字段驼峰）：
 *  optApiId/optName/optDesc/routeUrl/taskType/apiTag/applicationId/moduleId/extProps
 */
public final class McpToolBuilder {

    private McpToolBuilder() {
    }

    /**
     * 构建摘要级 MCP Tool（name + description）
     */
    public static JSONObject buildSummary(JSONObject apiRow) {
        JSONObject tool = new JSONObject();
        tool.put("name", apiRow.getString("optApiId"));
        tool.put("description", buildDescription(apiRow));
        return tool;
    }

    /**
     * 构建完整 MCP Tool（含 inputSchema + _meta）
     */
    public static JSONObject buildFull(JSONObject apiRow) {
        JSONObject tool = buildSummary(apiRow);
        tool.put("inputSchema", buildInputSchema(apiRow.getJSONObject("extProps")));

        JSONObject meta = new JSONObject();
        meta.put("optApiId", apiRow.getString("optApiId"));
        meta.put("applicationId", apiRow.getString("applicationId"));
        meta.put("moduleId", apiRow.getString("moduleId"));
        meta.put("routeUrl", apiRow.getString("routeUrl"));
        meta.put("taskType", apiRow.getString("taskType"));
        if (apiRow.getString("apiTag") != null) {
            meta.put("apiTag", apiRow.getString("apiTag"));
        }
        tool.put("_meta", meta);
        return tool;
    }

    /**
     * 生成 description：优先 optDesc（API 设计者手写），降级用模板
     */
    private static String buildDescription(JSONObject apiRow) {
        String optDesc = apiRow.getString("optDesc");
        if (optDesc != null && !optDesc.isBlank()) {
            return optDesc;
        }
        String optName = apiRow.getString("optName");
        String routeUrl = apiRow.getString("routeUrl");
        String taskType = apiRow.getString("taskType");
        StringBuilder sb = new StringBuilder();
        if (optName != null && !optName.isBlank()) {
            sb.append(optName).append("。");
        }
        if (taskType != null) {
            sb.append("HTTP ").append(taskType);
            if (routeUrl != null && !routeUrl.isBlank()) {
                sb.append(" ").append(routeUrl);
            }
            sb.append("。");
        }
        String apiTag = apiRow.getString("apiTag");
        if (apiTag != null && !apiTag.isBlank()) {
            sb.append("标签：").append(apiTag).append("。");
        }
        return sb.length() > 0 ? sb.toString() : apiRow.getString("optApiId");
    }

    /**
     * 将 extProps.params 转换为 JSON Schema
     * <p>
     * extProps 结构：{params:[{paramName, paramType(S/N/T), defaultValue,
     *                       description?, required?, enumValues?}]}
     */
    private static JSONObject buildInputSchema(JSONObject extProps) {
        JSONObject schema = new JSONObject();
        schema.put("type", "object");
        JSONObject properties = new JSONObject();
        JSONArray required = new JSONArray();

        if (extProps != null) {
            JSONArray params = extProps.getJSONArray("params");
            if (params != null) {
                for (Object item : params) {
                    if (!(item instanceof JSONObject param)) {
                        continue;
                    }
                    String paramName = param.getString("paramName");
                    if (paramName == null || paramName.isBlank()) {
                        continue;
                    }
                    JSONObject fieldSchema = new JSONObject();
                    String jsonType = mapParamType(param.getString("paramType"));
                    fieldSchema.put("type", jsonType);
                    if ("T".equals(param.getString("paramType"))) {
                        fieldSchema.put("format", "date-time");
                    }
                    String desc = param.getString("description");
                    if (desc != null && !desc.isBlank()) {
                        fieldSchema.put("description", desc);
                    } else {
                        fieldSchema.put("description", paramName);
                    }
                    JSONArray enumValues = param.getJSONArray("enumValues");
                    if (enumValues != null && !enumValues.isEmpty()) {
                        fieldSchema.put("enum", enumValues);
                    }
                    Object defaultValue = param.get("defaultValue");
                    if (defaultValue != null && (! (defaultValue instanceof String) || !((String) defaultValue).isEmpty())) {
                        fieldSchema.put("default", defaultValue);
                    }
                    properties.put(paramName, fieldSchema);

                    Boolean requiredFlag = param.getBoolean("required");
                    if (Boolean.TRUE.equals(requiredFlag)) {
                        required.add(paramName);
                    }
                }
            }
        }
        schema.put("properties", properties);
        if (!required.isEmpty()) {
            schema.put("required", required);
        }
        return schema;
    }

    /**
     * paramType 映射：S→string, N→number, T→string(date-time)
     */
    private static String mapParamType(String paramType) {
        if (paramType == null) {
            return "string";
        }
        return switch (paramType) {
            case "N" -> "number";
            case "T" -> "string";
            default -> "string";
        };
    }
}
