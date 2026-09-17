package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import org.apache.commons.lang3.StringUtils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Gateway 编辑器正文与运行图的离线转换；节点类型/端口契约由前端生成并做双端测试。 */
final class WorkspaceGatewayCodec {
    private static final JSONObject CONTRACT_DATA = loadContracts();
    private static final JSONObject CONTRACTS = CONTRACT_DATA.getJSONObject("contracts");
    private static final List<String> META_FIELDS = List.of("moduleId", "taskType", "routeUrl", "taskCron", "requestBodyType", "optDesc", "exitWhenError", "logLevel", "apiTag", "fakeData");
    private static final Map<String, String> JOB_FIELDS = Map.of("upstreamDeps", "jobUpstreamDeps", "businessDateExpr", "jobBusinessDateExpr",
        "retryCount", "jobRetryCount", "retryIntervalSeconds", "jobRetryIntervalSeconds", "timeoutSeconds", "jobTimeoutSeconds", "alertTargets", "jobAlertTargets");

    private WorkspaceGatewayCodec() { }

    static WorkspaceArchive.Artifact encode(JSONObject source) {
        JSONObject entity = copy(source);
        String id = required(entity, "optApiId");
        String name = required(entity, "optName");
        JSONObject schema = optionalObject(entity.get("schemaProps"));
        JSONObject graph = optionalObject(entity.get("dataOptDescJson"));
        JSONObject document;
        if (schema.get("gatewayEditorDocument") != null) document = copy(object(schema.get("gatewayEditorDocument")));
        else if ("api-gateway".equals(graph.getString("type"))) document = copy(graph);
        else document = fromRuntime(graph);
        document.put("id", id); document.put("name", name); document.put("type", "api-gateway");
        JSONObject meta = optionalObject(document.get("meta"));
        meta.putAll(copy(CONTRACT_DATA.getJSONObject("defaults")));
        for (String field : META_FIELDS) if (entity.get(field) != null) meta.put(field, entity.get(field));
        if (meta.get("taskType") instanceof String task) meta.put("taskType", task.trim().toUpperCase(java.util.Locale.ROOT));
        JSONObject ext = optionalObject(entity.get("extProps"));
        if (entity.get("extProps") instanceof JSONObject) document.put("extProps", copy(ext));
        JSONObject job = optionalObject(ext.get("job"));
        for (Map.Entry<String, String> field : JOB_FIELDS.entrySet()) {
            Object value = job.get(field.getKey());
            if (value instanceof JSONArray list) meta.put(field.getValue(), String.join(",", list.stream().filter(item -> item instanceof String text && !text.isBlank()).map(Object::toString).toList()));
            else if (value != null) meta.put(field.getValue(), value.toString());
        }
        if (ext.get("params") instanceof JSONObject params && !params.isEmpty()) document.put("params", params);
        document.put("meta", meta);
        normalize(document);
        validate(document);
        entity.remove("dataOptDescJson");
        entity.put("archiveApiGraph", graph);
        schema.remove("gatewayEditorDocument");
        entity.put("schemaProps", schema);
        return new WorkspaceArchive.Artifact(id, "api", name, null, entity, JSON.toJSONString(document, JSONWriter.Feature.PrettyFormat));
    }

    static JSONObject decode(JSONObject entry, String content) {
        JSONObject document = copy(object(content));
        if (!"api-gateway".equals(document.getString("type")) || !required(entry, "remoteId").equals(document.getString("id"))) throw invalid("接口正文类型或身份与索引不一致");
        validate(document);
        normalize(document);
        validate(document);
        JSONObject entity = copy(object(entry.get("metadata")));
        JSONObject original = optionalObject(entity.remove("archiveApiGraph"));
        JSONObject graph = copy(original);
        JSONObject meta = object(document.get("meta"));
        Map<String, JSONObject> oldNodes = byId(array(original, "nodes"));
        Map<String, JSONObject> oldEdges = byId(array(original, "edges"));
        Map<String, JSONObject> nodesById = byId(array(document, "nodes"));
        JSONArray nodes = new JSONArray();
        for (Object value : array(document, "nodes")) {
            JSONObject node = object(value);
            String kind = required(node, "kind");
            JSONObject config = copy(object(node.get("config")));
            JSONObject raw = copy(oldNodes.getOrDefault(node.getString("id"), new JSONObject()));
            raw.put("id", node.get("id")); raw.put("type", contract(kind).get("backendType")); raw.put("name", node.get("label"));
            raw.remove("description");
            if (StringUtils.isNotBlank(config.getString("description"))) raw.put("description", config.getString("description").trim());
            raw.put("exceptionAsError", Boolean.TRUE.equals(config.get("exceptionAsError")));
            int level = meta.getIntValue("logLevel");
            raw.put("logLevel", StringUtils.defaultIfBlank(config.getString("logLevel"), level >= 7 ? "debug" : level >= 3 ? "info" : "error").trim());
            for (String key : List.of("description", "exceptionAsError", "logLevel", "name")) config.remove(key);
            if ("start".equals(kind)) { config.remove("path"); config.remove("httpMethod"); }
            if ("branch".equals(kind)) { config.remove("conditions"); config.remove("elseBranch"); }
            if (("query".equals(kind) || "update".equals(kind)) && config.get("relations") instanceof JSONArray && Integer.valueOf(1).equals(config.get("withChildrenDeep"))) config.remove("withChildrenDeep");
            if ("loop-break".equals(kind)) config.put("endType", "break");
            if ("loop-continue".equals(kind)) config.put("endType", "continue");
            raw.put("callParams", config); raw.put("position", node.get("position")); nodes.add(raw);
        }
        JSONArray edges = new JSONArray();
        int edgeIndex = 0;
        for (Object value : array(document, "edges")) {
            JSONObject edge = object(value);
            JSONObject source = nodesById.get(edge.getString("source"));
            JSONObject target = nodesById.get(edge.getString("target"));
            JSONObject raw = copy(oldEdges.getOrDefault(edge.getString("id"), new JSONObject()));
            raw.put("id", edge.get("id")); raw.put("sourceNodeId", edge.get("source")); raw.put("targetNodeId", edge.get("target"));
            raw.putIfAbsent("edgeType", "T");
            raw.put("stepOrder", Integer.toString(++edgeIndex)); raw.remove("label"); raw.remove("expression");
            if ("branch".equals(source.getString("kind"))) {
                JSONArray conditions = object(source.get("config")).getJSONArray("conditions");
                String handle = edge.getString("sourceHandle");
                if ("else".equals(handle)) {
                    if (Boolean.FALSE.equals(source.getJSONObject("config").get("elseBranch"))) throw invalid("接口分支已禁用 ELSE 出口");
                    raw.put("label", "否则"); raw.put("expression", "else"); raw.put("stepOrder", Integer.toString(conditions.size() + 1));
                } else {
                    JSONObject condition = conditions.stream().map(WorkspaceGatewayCodec::object).filter(item -> handle.equals(item.getString("id"))).findFirst()
                        .orElseThrow(() -> invalid("接口分支连线未匹配条件出口"));
                    raw.put("label", condition.get("name"));
                    raw.put("expression", StringUtils.defaultIfEmpty(condition.getString("expression"), handle));
                    raw.put("stepOrder", numberText(condition.get("order")));
                }
            }
            JSONObject a = object(source.get("position")); JSONObject b = object(target.get("position"));
            raw.put("layout", JSONObject.of("labelPoint", JSONObject.of("x", jsonNumber((a.getDoubleValue("x") + b.getDoubleValue("x")) / 2),
                "y", jsonNumber((a.getDoubleValue("y") + b.getDoubleValue("y")) / 2)), "pointsList", JSONArray.of(copy(a), copy(b))));
            edges.add(raw);
        }
        graph.put("description", StringUtils.defaultIfEmpty(meta.getString("optDesc"), required(document, "name")));
        graph.put("nodes", nodes); graph.put("edges", edges);
        entity.put("optApiId", entry.get("remoteId")); entity.put("optName", required(document, "name"));
        for (String field : META_FIELDS) { entity.remove(field); if (meta.containsKey(field)) entity.put(field, meta.get(field)); }
        JSONObject schema = optionalObject(entity.get("schemaProps")); schema.put("gatewayEditorDocument", document);
        entity.put("schemaProps", schema); entity.put("dataOptDescJson", graph);
        JSONObject ext = optionalObject(entity.get("extProps"));
        if (document.get("extProps") instanceof JSONObject documentExt) ext.putAll(copy(documentExt));
        if (!(ext.get("params") instanceof JSONArray)
            && document.get("params") instanceof JSONObject params && !params.isEmpty()) ext.put("params", params);
        JSONObject job = optionalObject(ext.get("job"));
        for (Map.Entry<String, String> field : JOB_FIELDS.entrySet()) {
            if (!meta.containsKey(field.getValue())) continue;
            String text = StringUtils.trimToEmpty(meta.getString(field.getValue()));
            job.remove(field.getKey());
            if (text.isEmpty()) continue;
            if (List.of("upstreamDeps", "alertTargets").contains(field.getKey())) {
                job.put(field.getKey(), java.util.Arrays.stream(text.split(",")).map(String::trim).filter(item -> !item.isEmpty()).distinct().toList());
            } else if ("businessDateExpr".equals(field.getKey())) job.put(field.getKey(), text);
            else {
                try { job.put(field.getKey(), new java.math.BigDecimal(text)); }
                catch (NumberFormatException error) { throw invalid("接口作业参数必须为数值：" + field.getKey()); }
            }
        }
        if (!job.isEmpty()) ext.put("job", job); else ext.remove("job");
        if (!ext.isEmpty()) entity.put("extProps", ext); else entity.remove("extProps");
        return entity;
    }

    private static JSONObject fromRuntime(JSONObject graph) {
        JSONArray nodes = new JSONArray();
        for (Object value : array(graph, "nodes")) {
            JSONObject raw = object(value);
            JSONObject config = copy(optionalObject(raw.get("callParams")));
            String backendType = required(raw, "type");
            String kind = backendKind(backendType, config);
            if ("jumpCycle".equals(backendType)) config.remove("endType");
            for (String key : List.of("description", "exceptionAsError", "logLevel")) if (raw.containsKey(key)) config.put(key, raw.get(key));
            if ("branch".equals(kind)) {
                JSONArray conditions = new JSONArray(); boolean hasElse = false;
                List<JSONObject> outgoing = array(graph, "edges").stream().map(WorkspaceGatewayCodec::object)
                    .filter(edge -> raw.getString("id").equals(edge.getString("sourceNodeId")))
                    .sorted(Comparator.comparingDouble(edge -> numeric(edge.get("stepOrder"), 0))).toList();
                for (JSONObject edge : outgoing) {
                    if ("else".equalsIgnoreCase(edge.getString("expression"))) { hasElse = true; continue; }
                    double order = numeric(edge.get("stepOrder"), conditions.size() + 1);
                    if (order == 0) order = conditions.size() + 1;
                    String orderText = numberText(order);
                    conditions.add(JSONObject.of("id", "condition-" + orderText, "name", StringUtils.defaultIfBlank(edge.getString("label"), "条件 " + orderText).trim(),
                        "expression", StringUtils.defaultString(edge.getString("expression")), "order", jsonNumber(order)));
                }
                config.put("conditions", conditions); config.put("elseBranch", hasElse);
                normalizeConfig(kind, config);
            }
            nodes.add(JSONObject.of("id", required(raw, "id"), "kind", kind, "label", StringUtils.defaultIfEmpty(raw.getString("name"), backendType),
                "position", raw.getOrDefault("position", JSONObject.of("x", 0, "y", 0)), "config", config));
        }
        Map<String, JSONObject> nodeMap = byId(nodes);
        JSONArray edges = new JSONArray();
        for (Object value : array(graph, "edges")) {
            JSONObject raw = object(value);
            JSONObject source = nodeMap.get(raw.getString("sourceNodeId")); JSONObject target = nodeMap.get(raw.getString("targetNodeId"));
            if (source == null || target == null) throw invalid("接口运行图包含悬空连线");
            String sourceHandle = contract(source.getString("kind")).getString("output");
            if ("branch".equals(source.getString("kind"))) {
                if ("else".equalsIgnoreCase(raw.getString("expression"))) sourceHandle = "else";
                else {
                    JSONArray conditions = source.getJSONObject("config").getJSONArray("conditions");
                    JSONObject condition = conditions.stream().map(WorkspaceGatewayCodec::object).filter(item -> java.util.Objects.equals(item.getString("expression"), raw.getString("expression")))
                        .findFirst().orElse(null);
                    if (condition == null) condition = conditions.stream().map(WorkspaceGatewayCodec::object)
                        .filter(item -> numeric(item.get("order"), -1) == numeric(raw.get("stepOrder"), -1)).findFirst().orElse(null);
                    sourceHandle = condition == null ? "condition-" + StringUtils.defaultIfBlank(raw.getString("stepOrder"), "1") : condition.getString("id");
                }
            }
            edges.add(JSONObject.of("id", required(raw, "id"), "source", raw.get("sourceNodeId"), "sourceHandle", sourceHandle,
                "target", raw.get("targetNodeId"), "targetHandle", contract(target.getString("kind")).get("input")));
        }
        return JSONObject.of("nodes", nodes, "edges", edges);
    }

    private static void normalize(JSONObject document) {
        JSONObject meta = copy(CONTRACT_DATA.getJSONObject("defaults"));
        JSONObject supplied = optionalObject(document.get("meta")); meta.putAll(supplied);
        if (supplied.containsKey("taskType")) required(supplied, "taskType");
        JSONObject start = array(document, "nodes").stream().map(WorkspaceGatewayCodec::object).filter(node -> "start".equals(node.getString("kind"))).findFirst().orElse(null);
        JSONObject startConfig = start == null ? new JSONObject() : object(start.get("config"));
        if (!supplied.containsKey("taskType")) meta.put("taskType", switch (StringUtils.defaultString(startConfig.getString("httpMethod")).toUpperCase(java.util.Locale.ROOT)) {
            case "POST" -> "P"; case "PUT" -> "U"; case "DELETE" -> "D"; default -> "G";
        });
        String method = switch (meta.getString("taskType")) { case "G" -> "GET"; case "P" -> "POST"; case "U" -> "PUT"; case "D" -> "DELETE"; default -> null; };
        String route = StringUtils.trimToNull(supplied.getString("routeUrl"));
        if (route == null && method != null) route = StringUtils.trimToNull(startConfig.getString("path"));
        meta.put("routeUrl", route == null ? "/" : route);
        for (Object value : array(document, "nodes")) {
            JSONObject node = object(value); String kind = required(node, "kind"); JSONObject config = object(node.get("config"));
            normalizeConfig(kind, config);
            if ("start".equals(kind)) { config.put("path", meta.get("routeUrl")); if (method != null) config.put("httpMethod", method); }
        }
        document.put("meta", meta);
    }

    private static void normalizeConfig(String kind, JSONObject config) {
        if ("end".equals(kind)) { if (!(config.get("returnData") instanceof String) && config.get("resultDataName") instanceof String text && !text.isBlank()) config.put("returnData", text.trim()); config.remove("resultDataName"); }
        if ("script".equals(kind)) { alias(config, "code", "scriptText"); if (StringUtils.isBlank(config.getString("scriptType"))) config.put("scriptType", "js"); config.remove("code"); config.remove("variableName"); }
        if ("define-data".equals(kind)) { alias(config, "value", "jsonValue"); config.remove("value"); config.remove("variableName"); }
        if ("loop-start".equals(kind)) { alias(config, "source", "loopObject"); alias(config, "loopObject", "source"); }
        if ("call-module".equals(kind)) { alias(config, "moduleOptId", "optApiId"); alias(config, "paramsData", "requestParams"); config.remove("moduleOptId"); config.remove("paramsData"); }
        String valueField = List.of("update", "filter").contains(kind) ? "data" : List.of("append", "check").contains(kind) ? "targetData" : null;
        if (valueField != null && config.get(valueField) instanceof String text && !text.isBlank()) config.put(valueField, JSONObject.of("__type__", "data".equals(valueField) ? "variable" : "leftValue", "value", text.trim()));
        if ("branch".equals(kind)) {
            JSONArray conditions = new JSONArray(); int index = 0;
            for (Object value : array(config, "conditions")) {
                index++; JSONObject condition = object(value);
                conditions.add(JSONObject.of("id", StringUtils.defaultIfBlank(condition.getString("id"), "condition-" + index).trim(),
                    "name", StringUtils.defaultIfBlank(condition.getString("name"), "条件 " + index).trim(), "expression", StringUtils.defaultString(condition.getString("expression")),
                    "order", jsonNumber(numeric(condition.getOrDefault("order", condition.get("stepOrder")), index))));
            }
            if (conditions.isEmpty()) conditions.addAll(List.of(JSONObject.of("id", "true", "name", "是", "expression", "", "order", 1), JSONObject.of("id", "false", "name", "否", "expression", "", "order", 2)));
            conditions.sort(Comparator.comparingDouble(value -> object(value).getDoubleValue("order")));
            config.put("conditions", conditions); config.put("elseBranch", !Boolean.FALSE.equals(config.get("elseBranch")));
        }
    }

    private static void validate(JSONObject document) {
        if (!(document.get("nodes") instanceof JSONArray) || !(document.get("edges") instanceof JSONArray)) throw invalid("接口正文缺少节点或连线数组");
        Map<String, JSONObject> nodes = byId(array(document, "nodes"));
        for (JSONObject node : nodes.values()) {
            contract(required(node, "kind")); object(node.get("config"));
            if ("branch".equals(node.getString("kind"))) byId(array(node.getJSONObject("config"), "conditions"));
            JSONObject position = object(node.get("position"));
            if (!(position.get("x") instanceof Number) || !(position.get("y") instanceof Number)) throw invalid("接口节点坐标必须为数值");
        }
        for (JSONObject edge : byId(array(document, "edges")).values()) {
            if (!nodes.containsKey(edge.getString("source")) || !nodes.containsKey(edge.getString("target"))) throw invalid("接口连线引用不存在的节点");
            required(edge, "sourceHandle"); required(edge, "targetHandle");
        }
    }

    private static String backendKind(String type, JSONObject config) {
        if ("jumpCycle".equals(type)) return "break".equals(config.getString("endType")) ? "loop-break" : "loop-continue";
        for (String kind : CONTRACTS.keySet()) if (type.equals(contract(kind).getString("backendType"))) return kind;
        throw invalid("未知接口运行节点类型：" + type);
    }
    private static JSONObject contract(String kind) { JSONObject result = CONTRACTS.getJSONObject(kind); if (result == null) throw invalid("未知接口节点类型：" + kind); return result; }
    private static void alias(JSONObject config, String oldKey, String key) { if (!config.containsKey(key) && config.containsKey(oldKey)) config.put(key, config.get(oldKey)); }
    private static JSONObject optionalObject(Object value) { return value == null ? new JSONObject() : copy(object(value)); }
    private static JSONObject object(Object value) {
        try { Object parsed = value instanceof String text ? JSON.parse(text) : value; if (parsed instanceof JSONObject object) return object; } catch (RuntimeException ignored) { }
        throw invalid("接口字段必须为 JSON 对象");
    }
    private static JSONArray array(JSONObject object, String key) { Object value = object.get(key); if (value == null) return new JSONArray(); if (value instanceof JSONArray array) return array; throw invalid("接口字段必须为数组：" + key); }
    private static JSONObject copy(JSONObject object) { return JSON.parseObject(object.toJSONString()); }
    private static String required(JSONObject object, String key) { String value = object.getString(key); if (StringUtils.isBlank(value)) throw invalid("接口缺少字段：" + key); return value; }
    private static Object jsonNumber(double value) { return JSON.parse(numberText(value)); }
    private static String numberText(Object value) { return new java.math.BigDecimal(value.toString()).stripTrailingZeros().toPlainString(); }
    private static double numeric(Object value, double fallback) { try { double n = Double.parseDouble(String.valueOf(value)); return Double.isFinite(n) ? n : fallback; } catch (NumberFormatException error) { return fallback; } }
    private static Map<String, JSONObject> byId(JSONArray values) { Map<String, JSONObject> result = new LinkedHashMap<>(); for (Object value : values) { JSONObject item = object(value); if (result.put(required(item, "id"), item) != null) throw invalid("接口图 ID 重复"); } return result; }
    private static JSONObject loadContracts() {
        try (InputStream input = WorkspaceGatewayCodec.class.getResourceAsStream("/workspace/gateway-codec-contracts.json")) {
            if (input == null) throw new IllegalStateException("缺少 Gateway 离线格式契约");
            return JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException error) { throw new IllegalStateException("无法读取 Gateway 离线格式契约", error); }
    }
    private static ObjectException invalid(String message) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message); }
}
