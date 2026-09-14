package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import org.apache.commons.lang3.StringUtils;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 与 workflow/flow-backend-format.ts 一致的离线流程图转换。 */
final class WorkspaceFlowCodec {
    private static final Map<String, String> NODE_TYPES = Map.of(
        "start", "A", "commonly", "C", "auto", "D", "child", "S", "synchro", "E", "end", "F");
    private static final Map<String, String> ROUTERS = Map.of(
        "branch", "D", "parallel", "H", "instance", "G", "converge", "E", "youli", "R");
    private static final Map<String, String> LABELS = Map.ofEntries(
        Map.entry("start", "开始"), Map.entry("commonly", "交互操作"), Map.entry("auto", "自动执行"),
        Map.entry("child", "子流程"), Map.entry("synchro", "同步"), Map.entry("end", "结束"),
        Map.entry("branch", "分支"), Map.entry("parallel", "并行"), Map.entry("instance", "多实例"),
        Map.entry("converge", "汇聚"), Map.entry("youli", "游离"));
    private static final List<String> ATTRS = List.of("flowName", "moduleId", "flowTag", "timeLimit", "expireOpt", "warningParam", "flowDesc");
    private static final List<String> CONTEXT = List.of("variables", "stages", "roles", "organizes");

    private WorkspaceFlowCodec() { }

    static WorkspaceArchive.Artifact encode(JSONObject source) {
        JSONObject entity = copy(source);
        String id = required(entity, "flowCode");
        String name = required(entity, "flowName");
        JSONObject graph = object(entity.remove("flowJsonDesc"));
        JSONArray nodes = new JSONArray();
        for (Object value : array(graph, "nodeList")) {
            JSONObject raw = copy(object(value));
            String nodeId = required(raw, "nodeId");
            String nodeType = required(raw, "nodeType");
            String type = reverse("R".equals(nodeType) ? ROUTERS : NODE_TYPES,
                "R".equals(nodeType) ? required(raw, "optType") : nodeType);
            JSONObject pos = raw.get("iconPos") == null ? new JSONObject() : object(raw.get("iconPos"));
            JSONObject node = JSONObject.of("id", nodeId, "type", type,
                "x", pos.getOrDefault("x", 120), "y", pos.getOrDefault("y", 160));
            if (raw.containsKey("ports")) node.put("ports", raw.get("ports"));
            raw.remove("nodeId"); raw.remove("iconPos"); raw.remove("ports");
            raw.put("nodeName", StringUtils.defaultIfBlank(raw.getString("nodeName"), LABELS.get(type)));
            raw.put("nodeCode", StringUtils.defaultIfBlank(raw.getString("nodeCode"), nodeId));
            raw.put("label", LABELS.get(type));
            if ("R".equals(nodeType)) raw.put("routerType", raw.remove("optType"));
            Object param = raw.get("optParam");
            if (param instanceof JSONObject json) {
                String optType = raw.getString("optType");
                String wrapper = "D".equals(nodeType) && "S".equals(optType) ? "script" : "M".equals(optType) ? "eventParam" : null;
                if (wrapper != null && !(json.get(wrapper) instanceof String)) throw invalid("流程参数包装缺少字符串字段：" + wrapper);
                if ("D".equals(nodeType) && "S".equals(optType)) raw.put("optParam", json.getString("script"));
                else if ("M".equals(optType)) raw.put("optParam", json.getString("eventParam"));
                else if ("C".equals(nodeType) || ("D".equals(nodeType) && "C".equals(optType))) raw.put("optParam", json.toJSONString());
            }
            node.put("properties", raw);
            nodes.add(node);
        }
        JSONArray edges = new JSONArray();
        for (Object value : array(graph, "transList")) {
            JSONObject raw = copy(object(value));
            JSONObject edge = JSONObject.of("id", required(raw, "transId"), "type", "customLine",
                "startNodeId", required(raw, "startNodeId"), "endNodeId", required(raw, "endNodeId"));
            for (String key : List.of("sourceHandle", "targetHandle")) if (raw.containsKey(key)) edge.put(key, raw.remove(key));
            raw.remove("transId"); raw.remove("startNodeId"); raw.remove("endNodeId");
            edge.put("properties", raw);
            edges.add(edge);
        }
        JSONObject attrs = new JSONObject();
        for (String key : ATTRS) if (entity.containsKey(key)) attrs.put(key, entity.get(key));
        JSONObject document = JSONObject.of("id", id, "name", name, "type", "workflow-flow", "attrs", attrs,
            "nodes", nodes, "edges", edges, "groups", new JSONArray());
        for (String key : CONTEXT) document.put(key, graph.getOrDefault(key, new JSONArray()));
        // 原图用于还原 iconPos、optParam 包装中的扩展元数据；正文仍是编辑器规范图。
        entity.put("archiveFlowGraph", graph);
        validate(document);
        return new WorkspaceArchive.Artifact(id, "flow", name, null, entity,
            JSON.toJSONString(document, JSONWriter.Feature.PrettyFormat));
    }

    static JSONObject decode(JSONObject entry, String content) {
        JSONObject document = copy(object(content));
        if (!"workflow-flow".equals(document.getString("type")) || !required(entry, "remoteId").equals(document.getString("id"))) {
            throw invalid("流程正文类型或对象 ID 与索引不一致");
        }
        validate(document);
        compileGroups(document);
        normalizeBranches(document);
        JSONObject entity = copy(object(entry.get("metadata")));
        JSONObject original = entity.get("archiveFlowGraph") == null ? new JSONObject() : object(entity.remove("archiveFlowGraph"));
        JSONObject graph = copy(original);
        Map<String, JSONObject> originals = byId(array(original, "nodeList"), "nodeId");
        JSONArray nodes = new JSONArray();
        for (Object value : array(document, "nodes")) {
            JSONObject node = object(value);
            String id = required(node, "id");
            String type = required(node, "type");
            JSONObject raw = copy(object(node.get("properties")));
            raw.remove("label"); raw.remove("routerType");
            String nodeType = ROUTERS.containsKey(type) ? "R" : NODE_TYPES.get(type);
            raw.put("nodeId", id); raw.put("nodeType", nodeType);
            raw.put("nodeName", StringUtils.defaultIfBlank(raw.getString("nodeName"), LABELS.get(type)).trim());
            raw.put("nodeCode", StringUtils.defaultIfBlank(raw.getString("nodeCode"), id));
            if (ROUTERS.containsKey(type)) raw.put("optType", ROUTERS.get(type));
            JSONObject oldNode = originals.getOrDefault(id, new JSONObject());
            JSONObject position = oldNode.get("iconPos") == null ? new JSONObject() : copy(object(oldNode.get("iconPos")));
            position.put("x", node.get("x")); position.put("y", node.get("y"));
            raw.put("iconPos", position);
            if (node.containsKey("ports")) raw.put("ports", node.get("ports"));
            Object param = raw.get("optParam");
            if (param instanceof String text) {
                String optType = raw.getString("optType");
                String wrapper = "D".equals(nodeType) && "S".equals(optType) ? "script" : "M".equals(optType) ? "eventParam" : null;
                if (wrapper != null) {
                    JSONObject wrapped = nodeType.equals(oldNode.getString("nodeType")) && optType.equals(oldNode.getString("optType"))
                        && oldNode.get("optParam") instanceof JSONObject oldParam ? copy(oldParam) : new JSONObject();
                    wrapped.put(wrapper, text); raw.put("optParam", wrapped);
                } else if ("C".equals(nodeType)) raw.put("optParam", object(text));
            }
            nodes.add(raw);
        }
        JSONArray edges = new JSONArray();
        for (Object value : array(document, "edges")) {
            JSONObject edge = object(value);
            JSONObject raw = copy(object(edge.get("properties")));
            raw.put("transId", required(edge, "id"));
            raw.put("startNodeId", edge.get("startNodeId")); raw.put("endNodeId", edge.get("endNodeId"));
            for (String key : List.of("sourceHandle", "targetHandle")) if (edge.containsKey(key)) raw.put(key, edge.get(key));
            edges.add(raw);
        }
        graph.put("nodeList", nodes); graph.put("transList", edges);
        for (String key : CONTEXT) if (document.containsKey(key)) graph.put(key, document.get(key));
        JSONObject attrs = object(document.get("attrs"));
        for (String key : ATTRS) { entity.remove(key); if (attrs.containsKey(key)) entity.put(key, attrs.get(key)); }
        entity.put("flowCode", entry.get("remoteId"));
        entity.put("flowName", StringUtils.defaultIfBlank(attrs.getString("flowName"), required(document, "name")));
        entity.put("flowJsonDesc", graph);
        // 草稿保存 flowJsonDesc；发布时才重建关系记录，不能携带旧版本的关系集合。
        entity.remove("nodeList"); entity.remove("transList");
        return entity;
    }

    private static void validate(JSONObject document) {
        if (!(document.get("nodes") instanceof JSONArray) || !(document.get("edges") instanceof JSONArray)) {
            throw invalid("流程正文缺少节点或连线数组");
        }
        Map<String, JSONObject> nodes = byId(array(document, "nodes"), "id");
        Map<String, JSONObject> groups = byId(array(document, "groups"), "id");
        for (JSONObject node : nodes.values()) {
            if (!LABELS.containsKey(node.getString("type"))) throw invalid("不支持的流程节点类型");
            if (!(node.get("x") instanceof Number) || !(node.get("y") instanceof Number)) throw invalid("流程节点坐标必须为数值");
            object(node.get("properties"));
        }
        for (String id : groups.keySet()) if (nodes.containsKey(id)) throw invalid("流程分组与节点 ID 重复");
        Set<String> ids = new HashSet<>(nodes.keySet()); ids.addAll(groups.keySet());
        for (JSONObject edge : byId(array(document, "edges"), "id").values()) {
            if (!ids.contains(edge.getString("startNodeId")) || !ids.contains(edge.getString("endNodeId"))) throw invalid("流程连线引用不存在的节点或分组");
            object(edge.get("properties"));
        }
    }

    private static void compileGroups(JSONObject document) {
        Map<String, JSONObject> groups = byId(array(document, "groups"), "id");
        if (groups.isEmpty()) return;
        Map<String, JSONObject> nodes = byId(array(document, "nodes"), "id");
        for (Object value : array(document, "edges")) {
            JSONObject edge = object(value);
            JSONObject source = groups.get(edge.getString("startNodeId"));
            JSONObject target = groups.get(edge.getString("endNodeId"));
            for (JSONObject group : groups.values()) {
                if ((group == source || group == target) && !nodes.containsKey(group.getString("entryNodeId"))) throw invalid("流程分组缺少有效内部入口");
            }
            if (source != null) {
                JSONArray exits = array(source, "exits");
                String handle = StringUtils.defaultString(edge.getString("sourceHandle"));
                String exitId = handle.startsWith("group-exit-") ? handle.substring(11) : handle;
                JSONObject exit = null;
                for (Object item : exits) {
                    JSONObject candidate = object(item);
                    if (exitId.isEmpty() || exitId.equals(candidate.getString("id"))) { exit = candidate; break; }
                }
                if (exit == null || !nodes.containsKey(exit.getString("nodeId"))) throw invalid("流程分组缺少有效内部出口");
                edge.put("startNodeId", exit.get("nodeId"));
            }
            if (target != null) edge.put("endNodeId", target.get("entryNodeId"));
            edge.remove("sourceHandle"); edge.remove("targetHandle");
        }
    }

    private static void normalizeBranches(JSONObject document) {
        for (Object value : array(document, "nodes")) {
            JSONObject node = object(value);
            if (!"branch".equals(node.getString("type"))) continue;
            List<JSONObject> outgoing = array(document, "edges").stream().map(WorkspaceFlowCodec::object)
                .filter(edge -> node.getString("id").equals(edge.getString("startNodeId"))).toList();
            int elseCount = 0;
            for (JSONObject edge : outgoing) {
                JSONObject props = object(edge.get("properties"));
                boolean isElse = "else".equalsIgnoreCase(StringUtils.trimToEmpty(props.getString("transCondition")));
                if (outgoing.size() == 1 || isElse) {
                    if (outgoing.size() == 1 || StringUtils.isBlank(props.getString("transName"))) props.put("transCondition", "else");
                    if (StringUtils.isBlank(props.getString("transName"))) props.put("transName", "ELSE");
                    elseCount++;
                } else if (StringUtils.isBlank(props.getString("transCondition"))) throw invalid("流程分支出口条件不能为空");
            }
            if (outgoing.size() > 1 && elseCount != 1) throw invalid("流程分支必须有且仅有一个 ELSE 出口");
        }
    }

    private static Map<String, JSONObject> byId(JSONArray values, String key) {
        Map<String, JSONObject> result = new HashMap<>();
        for (Object value : values) {
            JSONObject item = object(value);
            if (result.put(required(item, key), item) != null) throw invalid("流程对象 ID 重复");
        }
        return result;
    }

    private static String reverse(Map<String, String> values, String code) {
        return values.entrySet().stream().filter(item -> item.getValue().equals(code)).map(Map.Entry::getKey)
            .findFirst().orElseThrow(() -> invalid("不支持的流程节点代码：" + code));
    }

    private static JSONArray array(JSONObject object, String key) {
        if (object.get(key) == null) return new JSONArray();
        if (!(object.get(key) instanceof JSONArray array)) throw invalid("流程字段必须为数组：" + key);
        return array;
    }

    private static JSONObject object(Object value) {
        try {
            Object parsed = value instanceof String text ? JSON.parse(text) : value;
            if (parsed instanceof JSONObject object) return object;
        } catch (RuntimeException ignored) { }
        throw invalid("流程字段必须为 JSON 对象");
    }

    private static String required(JSONObject object, String key) {
        String value = object.getString(key);
        if (StringUtils.isBlank(value)) throw invalid("流程缺少字段：" + key);
        return value;
    }

    private static JSONObject copy(JSONObject object) { return JSON.parseObject(object.toJSONString()); }
    private static ObjectException invalid(String message) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message); }
}
