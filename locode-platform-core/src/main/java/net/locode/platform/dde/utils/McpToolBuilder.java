package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

import java.util.LinkedHashMap;

/**
 * 把 OptApiInfo 信息转换为 MCP Tool 描述（见 03-mcp-tools-spec.md）。
 * <p>
 * 两种粒度：
 * - summary：{name, title, description, annotations, _meta}，轻量标识与首轮意图匹配
 * - full：{..., inputSchema, outputSchema, _meta}，命中后取参数定义
 * <p>
 * 数据来源（已授权列表/详情返回的 JSONObject，字段驼峰）：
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
        tool.put("_meta", buildSummaryMeta(apiRow));
        return tool;
    }

    private static JSONObject buildSummaryMeta(JSONObject apiRow) {
        JSONObject meta = new JSONObject(new LinkedHashMap<>());
        for (String key : new String[]{"optApiId", "topUnit", "applicationId", "moduleId", "definitionDigest"}) {
            meta.put(key, apiRow.getString(key));
        }
        JSONObject extProps = apiRow.getJSONObject("extProps");
        JSONObject agent = extProps == null ? null : extProps.getJSONObject("x-agent");
        JSONObject execution = agent == null ? null : agent.getJSONObject("execution");
        String effect = execution == null ? null : execution.getString("effect");
        meta.put("asyncRun", BooleanBaseOpt.castObjectToBoolean(apiRow.get("asyncRun"), false));
        meta.put("execution", JSONObject.of("effect",
            "read".equals(effect) || "write".equals(effect) ? effect : "unknown"));
        return meta;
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
        String gatewayUrl = ApiDocAssembler.buildGatewayUrl(apiRow.getString("applicationId"), apiRow.getString("routeUrl"));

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

    /** Preserve parameter schemas and the explicit body envelope; authentication headers are platform-owned. */
    private static JSONObject buildInputSchema(JSONObject extProps) {
        JSONObject schema = new JSONObject(new LinkedHashMap<>());
        schema.put("type", "object");
        JSONObject properties = new JSONObject();
        JSONArray required = new JSONArray();
        if (extProps != null) {
            JSONArray params = ExtPropsSupport.normalizedParams(extProps);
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
                    if (Boolean.TRUE.equals(p.get("required")) || "path".equalsIgnoreCase(p.getString("paramIn"))) {
                        required.add(name);
                    }
                }
            }
            JSONObject body = extProps.getJSONObject("requestBody");
            if (body != null && body.get("schema") instanceof JSONObject bodySchema) {
                if (properties.containsKey("body")) {
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        I18nSupport.getMessage("dde.611.tool_body_argument_conflict"));
                }
                properties.put("body", JSON.parseObject(bodySchema.toJSONString()));
                required.remove("body");
                if (Boolean.TRUE.equals(body.getBoolean("required"))) required.add("body");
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
        for (String key : new String[]{"type", "format", "enum", "const", "items", "properties",
                "additionalProperties", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
                "multipleOf", "minLength", "maxLength", "pattern", "minItems", "maxItems", "uniqueItems",
                "minProperties", "maxProperties", "oneOf", "anyOf", "allOf", "$ref", "$defs"}) {
            if (p.containsKey(key)) field.put(key, p.get(key));
        }
        if (p.get("required") instanceof JSONArray nestedRequired) field.put("required", nestedRequired);
        String type = StringUtils.defaultIfBlank(p.getString("type"), "string");
        if ("array".equals(type)) {
            field.put("type", "array");
            Object items = p.get("items");
            if (items instanceof JSONObject) {
                field.put("items", items);
            } else {
                // Unknown item structure must not be invented as string[].
                field.put("items", new JSONObject());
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
        return JSON.parseObject(field.toJSONString());
    }

    private static String mapType(String type) {
        return switch (type) {
            case "number" -> "number";
            case "integer" -> "integer";
            case "boolean" -> "boolean";
            case "object" -> "object";
            case "null" -> "null";
            default -> "string";
        };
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
        JSONObject extProps = apiRow.getJSONObject("extProps");
        JSONObject agent = extProps == null ? null : extProps.getJSONObject("x-agent");
        JSONObject execution = agent == null ? null : agent.getJSONObject("execution");
        String effect = execution == null ? null : execution.getString("effect");
        if ("read".equals(effect) || "write".equals(effect)) {
            boolean readOnly = "read".equals(effect);
            return JSONObject.of("title", apiRow.getString("optName"), "readOnlyHint", readOnly,
                "destructiveHint", !readOnly, "idempotentHint", readOnly || Boolean.TRUE.equals(execution.getBoolean("idempotent")),
                "openWorldHint", Boolean.TRUE.equals(execution.getBoolean("openWorld")));
        }
        String taskType = apiRow.getString("taskType");
        if (taskType == null) {
            return null;
        }
        JSONObject a = new JSONObject(new LinkedHashMap<>());
        if (StringUtils.isNotBlank(apiRow.getString("optName"))) {
            a.put("title", apiRow.getString("optName"));
        }
        switch (taskType.toUpperCase()) {
            case "G" -> {
                a.put("readOnlyHint", true);
                a.put("destructiveHint", false);
                a.put("idempotentHint", true);
            }
            case "P" -> {
                a.put("readOnlyHint", false);
                a.put("destructiveHint", false);
                a.put("idempotentHint", false);
            }
            case "U" -> {
                a.put("readOnlyHint", false);
                a.put("destructiveHint", false);
                a.put("idempotentHint", true);
            }
            case "D" -> {
                a.put("readOnlyHint", false);
                a.put("destructiveHint", true);
                a.put("idempotentHint", true);
            }
            default -> {
                return null;
            }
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
        meta.put("asyncRun", BooleanBaseOpt.castObjectToBoolean(apiRow.get("asyncRun"), false));
        meta.put("httpMethod", ApiDocAssembler.mapTaskTypeToHttp(apiRow.getString("taskType")));
        meta.put("gatewayUrl", ApiDocAssembler.buildGatewayUrl(apiRow.getString("applicationId"), apiRow.getString("routeUrl")));
        meta.put("runUrl", "/dde/run/" + apiRow.getString("optApiId"));
        meta.put("definitionDigest", apiRow.getString("definitionDigest"));
        JSONObject extProps = apiRow.getJSONObject("extProps");
        JSONObject locations = new JSONObject();
        JSONArray warnings = new JSONArray();
        for (Object item : ExtPropsSupport.normalizedParams(extProps)) {
            JSONObject param = (JSONObject) item;
            String name = param.getString("paramName");
            if (StringUtils.isBlank(name) || "header".equalsIgnoreCase(param.getString("paramIn"))) continue;
            String location = param.getString("paramIn");
            if (StringUtils.isBlank(location)) {
                boolean legacyBody = param.containsKey("name") && !"G".equalsIgnoreCase(apiRow.getString("taskType"));
                location = legacyBody ? "body" : "query";
                if (legacyBody) warnings.add("LEGACY_BODY_PARAMETER:" + name);
            }
            locations.put(name, JSONObject.of("in", location, "name", name));
            if ("array".equals(param.getString("type")) && !(param.get("items") instanceof JSONObject)) {
                warnings.add("MISSING_ARRAY_ITEMS:" + name);
            }
        }
        if (extProps != null && extProps.get("requestBody") instanceof JSONObject body && body.get("schema") instanceof JSONObject) {
            locations.put("body", JSONObject.of("in", "body", "wholeBody", true));
        }
        if (!hasOutputSchema(extProps)) warnings.add("MISSING_OUTPUT_SCHEMA");
        meta.put("inputBindings", locations);
        meta.put("contractWarnings", warnings);
        JSONObject agent = extProps == null ? null : extProps.getJSONObject("x-agent");
        if (agent != null && agent.get("execution") instanceof JSONObject execution) {
            meta.put("execution", JSON.parseObject(execution.toJSONString()));
        }
        if (apiRow.getString("apiTag") != null) {
            meta.put("apiTag", apiRow.getString("apiTag"));
        }
        return meta;
    }

    private static int countInputParams(JSONObject extProps) {
        if (extProps == null) {
            return 0;
        }
        return buildInputSchema(extProps).getJSONObject("properties").size();
    }

    private static boolean hasOutputSchema(JSONObject extProps) {
        return buildOutputSchema(extProps) != null;
    }
}
