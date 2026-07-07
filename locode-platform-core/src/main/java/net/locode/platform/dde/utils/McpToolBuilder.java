package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;

import java.util.LinkedHashMap;

/**
 * 把 OptApiInfo 信息转换为 MCP Tool 描述（见 03-mcp-tools-spec.md）。
 * <p>
 * 两种粒度：
 * - summary：{name, title, description, annotations}，首轮意图匹配（省 token）
 * - full：{..., inputSchema, outputSchema, _meta}，命中后取参数定义
 * <p>
 * 数据来源（listUserApis/getApiById 返回的 JSONObject，字段驼峰）：
 * optApiId/optName/optDesc/routeUrl/taskType/apiTag/applicationId/moduleId/
 * applicationName/moduleName/extProps。
 * <p>
 * D3 各司其职：MCP 调用用 runUrl；description 给出 gatewayUrl 作可读别名。
 */
public final class McpToolBuilder {

    private McpToolBuilder() {
    }

    /** 摘要级 MCP Tool（省 token，首轮匹配用） */
    public static JSONObject buildSummary(JSONObject apiRow) {
        JSONObject tool = new JSONObject(new LinkedHashMap<>());
        tool.put("name", ToolNameResolver.resolve(apiRow));
        if (StringUtils.isNotBlank(apiRow.getString("optName"))) {
            tool.put("title", apiRow.getString("optName"));
        }
        tool.put("description", buildDescription(apiRow));
        JSONObject annotations = buildAnnotations(apiRow);
        if (annotations != null) {
            tool.put("annotations", annotations);
        }
        return tool;
    }

    /** 完整 MCP Tool（含 inputSchema + outputSchema + _meta） */
    public static JSONObject buildFull(JSONObject apiRow) {
        JSONObject tool = buildSummary(apiRow);
        JSONObject extProps = apiRow.getJSONObject("extProps");
        tool.put("inputSchema", buildInputSchema(extProps));
        JSONObject outputSchema = buildOutputSchema(extProps);
        if (outputSchema != null) {
            tool.put("outputSchema", outputSchema);
        }
        tool.put("_meta", buildMeta(apiRow));
        return tool;
    }

    /**
     * 按 detail 粒度构建（见 03 §8.1）：
     * summary / full / input-only / output-only。默认 summary。
     */
    public static JSONObject buildByDetail(JSONObject apiRow, String detail) {
        if ("full".equalsIgnoreCase(detail)) {
            return buildFull(apiRow);
        }
        if ("input-only".equalsIgnoreCase(detail)) {
            JSONObject tool = buildSummary(apiRow);
            tool.put("inputSchema", buildInputSchema(apiRow.getJSONObject("extProps")));
            return tool;
        }
        if ("output-only".equalsIgnoreCase(detail)) {
            JSONObject tool = buildSummary(apiRow);
            JSONObject outputSchema = buildOutputSchema(apiRow.getJSONObject("extProps"));
            if (outputSchema != null) {
                tool.put("outputSchema", outputSchema);
            }
            return tool;
        }
        return buildSummary(apiRow);
    }

    /** description：优先 optDesc；始终追加结构化摘要（调用 run、路径别名 gateway） */
    private static String buildDescription(JSONObject apiRow) {
        String optDesc = apiRow.getString("optDesc");
        String optName = apiRow.getString("optName");
        String optApiId = apiRow.getString("optApiId");
        String appName = apiRow.getString("applicationName");
        String modName = apiRow.getString("moduleName");
        String taskType = apiRow.getString("taskType");
        String method = ApiDocAssembler.mapTaskTypeToHttp(taskType);
        String runUrl = StringUtils.isNotBlank(optApiId) ? "/dde/run/" + optApiId : null;
        String gatewayUrl = ApiDocAssembler.buildGatewayUrl(apiRow.getString("routeUrl"));

        StringBuilder sb = new StringBuilder();
        if (StringUtils.isNotBlank(optDesc)) {
            sb.append(optDesc);
        } else if (StringUtils.isNotBlank(optName)) {
            sb.append(optName).append("。");
        }
        sb.append("\n- 用途：").append(StringUtils.defaultIfBlank(optName, optApiId));
        sb.append("\n- 归属：").append(StringUtils.defaultIfBlank(appName, "?"))
                .append(" / ").append(StringUtils.defaultIfBlank(modName, "?"));
        if (method != null) {
            sb.append("\n- 调用：HTTP ").append(method).append(" ")
                    .append(StringUtils.defaultIfBlank(runUrl, ""));
            if (StringUtils.isNotBlank(gatewayUrl)) {
                sb.append("\n- 路径别名：").append(gatewayUrl);
            }
        }
        JSONObject extProps = apiRow.getJSONObject("extProps");
        sb.append("\n- 入参：").append(countInputParams(extProps)).append(" 个");
        sb.append("\n- 返回：").append(hasOutputSchema(extProps) ? "见 outputSchema" : "返回值结构未定义");
        return sb.toString();
    }

    /** inputSchema：扁平 type/format/enum/items；跳过 paramIn=header */
    private static JSONObject buildInputSchema(JSONObject extProps) {
        JSONObject schema = new JSONObject(new LinkedHashMap<>());
        schema.put("type", "object");
        JSONObject properties = new JSONObject();
        JSONArray required = new JSONArray();
        if (extProps != null) {
            JSONArray params = extProps.getJSONArray("params");
            if (params != null) {
                for (Object item : params) {
                    if (!(item instanceof JSONObject p)) {
                        continue;
                    }
                    if ("header".equalsIgnoreCase(p.getString("paramIn"))) {
                        continue;
                    }
                    String name = p.getString("paramName");
                    if (StringUtils.isBlank(name)) {
                        continue;
                    }
                    properties.put(name, buildFieldSchema(p));
                    if (Boolean.TRUE.equals(p.getBoolean("required"))) {
                        required.add(name);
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

    private static JSONObject buildFieldSchema(JSONObject p) {
        JSONObject field = new JSONObject(new LinkedHashMap<>());
        String type = StringUtils.defaultIfBlank(p.getString("type"), "string");
        if ("array".equals(type)) {
            field.put("type", "array");
            Object items = p.get("items");
            if (items instanceof JSONObject) {
                field.put("items", items);
            } else {
                JSONObject defaultItems = new JSONObject(new LinkedHashMap<>());
                defaultItems.put("type", "string");
                field.put("items", defaultItems);
            }
        } else {
            field.put("type", mapType(type));
        }
        String format = p.getString("format");
        if (StringUtils.isNotBlank(format)) {
            field.put("format", format);
        }
        field.put("description", StringUtils.defaultIfBlank(p.getString("description"), p.getString("paramName")));
        JSONArray enumVals = p.getJSONArray("enum");
        if (enumVals != null && !enumVals.isEmpty()) {
            field.put("enum", enumVals);
        }
        Object defaultValue = p.get("defaultValue");
        if (defaultValue != null) {
            field.put("default", defaultValue);
        }
        return field;
    }

    private static String mapType(String type) {
        switch (type) {
            case "number":
                return "number";
            case "integer":
                return "integer";
            case "boolean":
                return "boolean";
            case "string":
            default:
                return "string";
        }
    }

    /** outputSchema：首个 2xx response 的 schema；无则不输出 */
    private static JSONObject buildOutputSchema(JSONObject extProps) {
        if (extProps == null) {
            return null;
        }
        JSONArray responses = extProps.getJSONArray("responses");
        if (responses == null) {
            return null;
        }
        for (Object item : responses) {
            if (!(item instanceof JSONObject r)) {
                continue;
            }
            String code = r.getString("statusCode");
            if (code != null && (code.equals("200") || code.startsWith("2"))) {
                Object schema = r.get("schema");
                if (schema instanceof JSONObject) {
                    return (JSONObject) schema;
                }
                return null;
            }
        }
        return null;
    }

    /** annotations：按 taskType 推断 readOnly/destructive/idempotent；T/M/S 返回 null */
    private static JSONObject buildAnnotations(JSONObject apiRow) {
        String taskType = apiRow.getString("taskType");
        if (taskType == null) {
            return null;
        }
        JSONObject a = new JSONObject(new LinkedHashMap<>());
        if (StringUtils.isNotBlank(apiRow.getString("optName"))) {
            a.put("title", apiRow.getString("optName"));
        }
        switch (taskType.toUpperCase()) {
            case "G":
                a.put("readOnlyHint", true);
                a.put("destructiveHint", false);
                a.put("idempotentHint", true);
                break;
            case "P":
                a.put("readOnlyHint", false);
                a.put("destructiveHint", false);
                a.put("idempotentHint", false);
                break;
            case "U":
                a.put("readOnlyHint", false);
                a.put("destructiveHint", false);
                a.put("idempotentHint", true);
                break;
            case "D":
                a.put("readOnlyHint", false);
                a.put("destructiveHint", true);
                a.put("idempotentHint", true);
                break;
            default:
                return null;
        }
        a.put("openWorldHint", false);
        return a;
    }

    private static JSONObject buildMeta(JSONObject apiRow) {
        JSONObject meta = new JSONObject(new LinkedHashMap<>());
        meta.put("optApiId", apiRow.getString("optApiId"));
        meta.put("applicationId", apiRow.getString("applicationId"));
        meta.put("applicationName", apiRow.getString("applicationName"));
        meta.put("moduleId", apiRow.getString("moduleId"));
        meta.put("moduleName", apiRow.getString("moduleName"));
        meta.put("taskType", apiRow.getString("taskType"));
        meta.put("httpMethod", ApiDocAssembler.mapTaskTypeToHttp(apiRow.getString("taskType")));
        meta.put("gatewayUrl", ApiDocAssembler.buildGatewayUrl(apiRow.getString("routeUrl")));
        meta.put("runUrl", "/dde/run/" + apiRow.getString("optApiId"));
        if (apiRow.getString("apiTag") != null) {
            meta.put("apiTag", apiRow.getString("apiTag"));
        }
        return meta;
    }

    private static int countInputParams(JSONObject extProps) {
        if (extProps == null) {
            return 0;
        }
        JSONArray params = extProps.getJSONArray("params");
        if (params == null) {
            return 0;
        }
        int n = 0;
        for (Object item : params) {
            if (item instanceof JSONObject p && !"header".equalsIgnoreCase(p.getString("paramIn"))) {
                n++;
            }
        }
        return n;
    }

    private static boolean hasOutputSchema(JSONObject extProps) {
        return buildOutputSchema(extProps) != null;
    }
}
