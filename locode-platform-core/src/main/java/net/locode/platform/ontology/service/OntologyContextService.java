package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
import net.locode.platform.ontology.po.OntologyDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * 语义上下文服务（ONT-M2-106）：向 AI/Agent 与前端提供按粒度裁剪的本体语义。
 * 三级粒度：summary（意图检索）/ full（对象详情）/ neighborhood（关系邻域）。
 * 数据只取已发布版本（草稿不参与运行时）；sensitive=hide 属性由上下文策略过滤；
 * inferred 元素不进入本服务提供的可信发布上下文。
 */
@Service
public class OntologyContextService {

    private static final int DEFAULT_LIMIT = 50;
    private static final int MAX_LIMIT = 200;

    @Autowired
    private OntologyManager ontologyManager;
    @Autowired
    private OntologyContextPolicy contextPolicy;

    /**
     * 紧凑摘要：对象（id/显示名/别名/键/分组）+ 动作（id/显示名/种类/风险/目标）。
     * 供 AI 意图检索；不含 inferred 元素与 hide 属性。
     */
    @Transactional(readOnly = true)
    public JSONObject summary(String ontologyId, String keyword, Integer limit, Integer offset) {
        int start = offset == null ? 0 : offset;
        if (start < 0) {
            throw new com.centit.support.common.ObjectException(
                    com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR, "offset 不能小于 0");
        }
        DefinitionSnapshot snapshot = loadPublishedDefinition(ontologyId);
        JSONObject definition = snapshot == null ? null : snapshot.definition();
        if (definition == null) {
            return null;
        }
        int boundedLimit = boundedLimit(limit);
        String search = StringUtils.trimToNull(keyword);
        List<JSONObject> visibleObjects = array(definition, "objects");
        Set<String> matchedObjects = new HashSet<>();
        for (JSONObject object : visibleObjects) {
            if (matchesKeyword(object, search)) {
                matchedObjects.add(OntologyDocumentValues.text(object, "id"));
            }
        }
        JSONObject context = new JSONObject();
        putMetadata(context, ontologyId, snapshot);
        context.put("displayName", OntologyDocumentValues.text(definition, "displayName"));
        JSONArray objects = new JSONArray();
        List<JSONObject> objectItems = new ArrayList<>();
        List<JSONObject> actionItems = new ArrayList<>();
        for (JSONObject object : visibleObjects) {
            if (!matchedObjects.contains(OntologyDocumentValues.text(object, "id"))) {
                continue;
            }
            JSONObject item = new JSONObject();
            item.put("id", OntologyDocumentValues.text(object, "id"));
            item.put("displayName", OntologyDocumentValues.text(object, "displayName"));
            item.put("description", OntologyDocumentValues.text(object, "description"));
            item.put("aliases", OntologyDocumentValues.array(object, "aliases"));
            item.put("group", OntologyDocumentValues.text(object, "group"));
            JSONObject key = OntologyDocumentValues.object(object, "key");
            item.put("key", key == null ? null : OntologyDocumentValues.array(key, "properties"));
            objectItems.add(item);
        }
        context.put("objects", objects);
        JSONArray actions = new JSONArray();
        for (JSONObject action : array(definition, "actions")) {
            if (!matchesAction(action, search)
                    && !matchedObjects.contains(OntologyDocumentValues.text(action, "target"))) {
                continue;
            }
            JSONObject item = new JSONObject();
            item.put("id", OntologyDocumentValues.text(action, "id"));
            item.put("displayName", OntologyDocumentValues.text(action, "displayName"));
            item.put("description", OntologyDocumentValues.text(action, "description"));
            item.put("kind", OntologyDocumentValues.text(action, "kind"));
            item.put("target", OntologyDocumentValues.text(action, "target"));
            JSONObject security = OntologyDocumentValues.object(action, "security");
            item.put("risk", security == null ? null : OntologyDocumentValues.text(security, "risk"));
            actionItems.add(item);
        }
        context.put("actions", actions);
        int total = objectItems.size() + actionItems.size();
        context.put("offset", start);
        context.put("total", total);
        // Reserve space for pagination metadata. A long ontology label must not block paging.
        if (responseBytes(context) > 30000) { context.remove("displayName"); }
        int returned = 0;
        boolean compacted = false;
        for (int index = start; index < total && returned < boundedLimit; index++) {
            boolean isObject = index < objectItems.size();
            JSONObject item = isObject ? objectItems.get(index) : actionItems.get(index - objectItems.size());
            JSONArray destination = isObject ? objects : actions;
            destination.add(item);
            if (responseBytes(context) > 32000) {
                destination.remove(destination.size() - 1);
                if (returned > 0) { break; }
                // Keep an addressable entry when one description alone exceeds the budget.
                JSONObject compact = new JSONObject().fluentPut("id", item.get("id"))
                        .fluentPut("detailsOmitted", true);
                if (!isObject) { compact.put("target", item.get("target")); }
                destination.add(compact);
                compacted = true;
            }
            returned++;
        }
        boolean hasMore = (long) start + returned < total;
        context.put("returned", returned);
        context.put("hasMore", hasMore);
        if (hasMore) { context.put("nextOffset", start + returned); }
        context.put("truncated", hasMore || compacted);
        return boundedResponse(context);
    }

    /**
     * 对象详情：属性（hide 除外）、关系、关联动作、生命周期与策略引用
     */
    @Transactional(readOnly = true)
    public JSONObject full(String ontologyId, String objectId) {
        DefinitionSnapshot snapshot = loadPublishedDefinition(ontologyId);
        JSONObject definition = snapshot == null ? null : snapshot.definition();
        if (definition == null) {
            return null;
        }
        JSONObject object = findObject(definition, objectId);
        if (object == null) {
            return null;
        }
        JSONObject detail = object.clone();
        // hide 属性不进上下文
        JSONArray properties = OntologyDocumentValues.rows(detail, "properties");
        if (properties != null) {
            JSONArray visible = new JSONArray();
            for (int i = 0; i < properties.size(); i++) {
                if (visible.size() >= MAX_LIMIT) { break; }
                JSONObject property = OntologyDocumentValues.object(properties, i);
                visible.add(property);
            }
            detail.put("properties", visible);
        }
        JSONObject result = new JSONObject();
        putMetadata(result, ontologyId, snapshot);
        result.put("object", detail);
        result.put("valueTypes", valueTypesOf(definition, detail));
        // Definition discovery is not a complete executable generation contract.
        // This static list does not disclose whether a hidden element exists.
        result.put("omittedContractSections", List.of("property.computed", "action.parameters",
                "action.preconditions", "action.effects", "lifecycle.transitions"));
        result.put("links", linksOf(definition, objectId));
        result.put("actions", actionsOf(definition, objectId));
        result.put("lifecycle", lifecycleOf(definition, objectId));
        result.put("truncated", properties != null && properties.size() > MAX_LIMIT);
        return boundedResponse(result);
    }

    /**
     * 关系邻域：对象 + 一跳/两跳关联对象摘要
     */
    @Transactional(readOnly = true)
    public JSONObject neighborhood(String ontologyId, String objectId, int depth, Integer limit) {
        DefinitionSnapshot snapshot = loadPublishedDefinition(ontologyId);
        JSONObject definition = snapshot == null ? null : snapshot.definition();
        if (definition == null) {
            return null;
        }
        JSONObject object = findObject(definition, objectId);
        if (object == null) {
            return null;
        }
        JSONObject result = new JSONObject();
        putMetadata(result, ontologyId, snapshot);
        JSONObject center = new JSONObject();
        center.put("id", objectId);
        center.put("displayName", OntologyDocumentValues.text(object, "displayName"));
        result.put("object", center);
        JSONArray neighbors = new JSONArray();
        int boundedDepth = depth <= 1 ? 1 : Math.min(depth, 2);
        int boundedLimit = boundedLimit(limit);
        collectNeighbors(definition, objectId, boundedDepth, boundedLimit,
                neighbors, new HashSet<>(), new ArrayDeque<>());
        result.put("neighbors", neighbors);
        result.put("depth", boundedDepth);
        result.put("truncated", neighbors.size() >= boundedLimit);
        return boundedResponse(result);
    }

    private void collectNeighbors(JSONObject definition, String objectId, int maxDepth,
                                  int limit, JSONArray result, Set<String> visited,
                                  Deque<NeighborStep> queue) {
        visited.add(objectId);
        queue.add(new NeighborStep(objectId, 0));
        while (!queue.isEmpty() && result.size() < limit) {
            NeighborStep current = queue.removeFirst();
            if (current.depth() >= maxDepth) {
                continue;
            }
            JSONArray links = OntologyDocumentValues.rows(definition, "links");
            if (links == null) {
                continue;
            }
            for (int i = 0; i < links.size() && result.size() < limit; i++) {
                JSONObject link = OntologyDocumentValues.object(links, i);
                String other = null;
                String direction = null;
                if (StringUtils.equals(current.objectId(), OntologyDocumentValues.text(link, "from"))) {
                    other = OntologyDocumentValues.text(link, "to");
                    direction = "out";
                } else if (StringUtils.equals(current.objectId(), OntologyDocumentValues.text(link, "to"))) {
                    other = OntologyDocumentValues.text(link, "from");
                    direction = "in";
                }
                if (StringUtils.isBlank(other)) {
                    continue;
                }
                JSONObject neighborObject = findObject(definition, other);
                if (neighborObject == null || !visited.add(other)) {
                    continue;
                }
                int nextDepth = current.depth() + 1;
                result.add(new JSONObject()
                        .fluentPut("linkId", OntologyDocumentValues.text(link, "id"))
                        .fluentPut("linkName", OntologyDocumentValues.text(link, "displayName"))
                        .fluentPut("direction", direction)
                        .fluentPut("depth", nextDepth)
                        .fluentPut("cardinality", OntologyDocumentValues.text(link, "cardinality"))
                        .fluentPut("object", new JSONObject()
                                .fluentPut("id", other)
                                .fluentPut("displayName", OntologyDocumentValues.text(neighborObject, "displayName"))));
                queue.add(new NeighborStep(other, nextDepth));
            }
        }
    }

    private DefinitionSnapshot loadPublishedDefinition(String ontologyId) {
        OntologyDefine define = ontologyManager.getLatestPublished(ontologyId);
        if (define == null || StringUtils.isBlank(define.getDefinitionJson())) {
            return null;
        }
        return new DefinitionSnapshot(contextPolicy.filter(define.getDefinitionJson()), define.getVersion(),
                define.getDependencyHash());
    }

    private int responseBytes(JSONObject value) {
        return value.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
    }

    /** Hard transport budget (32 KiB UTF-8), independent of user-provided description size. */
    private JSONObject boundedResponse(JSONObject result) {
        final int budget = 32768;
        result.putIfAbsent("truncated", false);
        if (result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= budget) {
            return result;
        }
        result.put("truncated", true);
        for (String field : new String[]{"neighbors", "actions", "links", "objects", "valueTypes"}) {
            JSONArray items = OntologyDocumentValues.array(result, field);
            while (items != null && !items.isEmpty()) {
                items.remove(items.size() - 1);
                if (result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= budget) {
                    return result;
                }
            }
        }
        JSONObject object = OntologyDocumentValues.object(result, "object");
        JSONArray properties = object == null ? null : OntologyDocumentValues.rows(object, "properties");
        while (properties != null && !properties.isEmpty()) {
            properties.remove(properties.size() - 1);
            if (result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= budget) {
                return result;
            }
        }
        return new JSONObject().fluentPut("ontologyId", result.get("ontologyId"))
                .fluentPut("version", result.get("version"))
                .fluentPut("sourceVersion", result.get("sourceVersion"))
                .fluentPut("generatedAt", result.get("generatedAt"))
                .fluentPut("truncated", true).fluentPut("reason", "context-budget-exceeded");
    }

    private void putMetadata(JSONObject result, String ontologyId, DefinitionSnapshot snapshot) {
        result.put("ontologyId", ontologyId);
        result.put("version", snapshot.version());
        result.put("sourceVersion", new JSONObject()
                .fluentPut("dependencyHash", snapshot.dependencyHash())
                .fluentPut("bindingCount", countSourceBindings(snapshot.definition())));
        result.put("generatedAt", new Date());
    }

    private int countSourceBindings(Object value) {
        if (value instanceof JSONObject object) {
            int count = object.containsKey("source") && object.get("source") instanceof JSONObject ? 1 : 0;
            for (Object child : object.values()) {
                count += countSourceBindings(child);
            }
            return count;
        }
        if (value instanceof JSONArray array) {
            int count = 0;
            for (Object child : array) {
                count += countSourceBindings(child);
            }
            return count;
        }
        return 0;
    }

    private int boundedLimit(Integer limit) {
        if (limit == null || limit <= 0) {
            return DEFAULT_LIMIT;
        }
        return Math.min(limit, MAX_LIMIT);
    }

    private boolean matchesKeyword(JSONObject object, String keyword) {
        if (StringUtils.isBlank(keyword)) {
            return true;
        }
        if (StringUtils.containsIgnoreCase(OntologyDocumentValues.text(object, "id"), keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(object, "displayName"), keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(object, "group"), keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(object, "description"), keyword)) {
            return true;
        }
        JSONArray aliases = OntologyDocumentValues.array(object, "aliases");
        if (aliases != null) {
            for (int i = 0; i < aliases.size(); i++) {
                if (StringUtils.containsIgnoreCase(OntologyDocumentValues.text(aliases, i), keyword)) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean matchesAction(JSONObject action, String keyword) {
        return StringUtils.isBlank(keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(action, "id"), keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(action, "displayName"), keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(action, "target"), keyword)
                || StringUtils.containsIgnoreCase(OntologyDocumentValues.text(action, "description"), keyword);
    }

    private record DefinitionSnapshot(JSONObject definition, int version, String dependencyHash) {
    }

    private record NeighborStep(String objectId, int depth) {
    }

    private List<JSONObject> array(JSONObject definition, String field) {
        JSONArray values = OntologyDocumentValues.array(definition, field);
        return values == null ? List.of() : values.stream().filter(JSONObject.class::isInstance).map(JSONObject.class::cast).toList();
    }

    private boolean isInferred(JSONObject definition, String category, String elementId) {
        JSONObject provenance = OntologyDocumentValues.object(definition, "provenance");
        if (provenance == null) {
            return false;
        }
        JSONObject categoryMap = OntologyDocumentValues.object(provenance, category);
        if (categoryMap == null) {
            return false;
        }
        JSONObject entry = OntologyDocumentValues.object(categoryMap, elementId);
        return entry != null && "inferred".equals(OntologyDocumentValues.text(entry, "status"));
    }

    private JSONObject findObject(JSONObject definition, String objectId) {
        JSONArray objects = OntologyDocumentValues.rows(definition, "objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                JSONObject object = OntologyDocumentValues.object(objects, i);
                if (StringUtils.equals(objectId, OntologyDocumentValues.text(object, "id"))) {
                    return object;
                }
            }
        }
        return null;
    }

    private JSONArray linksOf(JSONObject definition, String objectId) {
        JSONArray result = new JSONArray();
        JSONArray links = OntologyDocumentValues.rows(definition, "links");
        if (links != null) {
            for (int i = 0; i < links.size(); i++) {
                JSONObject link = OntologyDocumentValues.object(links, i);
                if (StringUtils.equals(objectId, OntologyDocumentValues.text(link, "from"))
                        || StringUtils.equals(objectId, OntologyDocumentValues.text(link, "to"))) {
                    result.add(link);
                }
            }
        }
        return result;
    }

    private JSONArray valueTypesOf(JSONObject definition, JSONObject object) {
        Set<String> refs = new HashSet<>();
        JSONArray properties = OntologyDocumentValues.rows(object, "properties");
        if (properties != null) {
            for (JSONObject property : properties.toJavaList(JSONObject.class)) {
                if (StringUtils.isNotBlank(OntologyDocumentValues.text(property, "enumRef"))) {
                    refs.add(OntologyDocumentValues.text(property, "enumRef"));
                }
            }
        }
        JSONArray result = new JSONArray();
        JSONArray types = OntologyDocumentValues.rows(definition, "valueTypes");
        if (types != null) {
            for (JSONObject type : types.toJavaList(JSONObject.class)) {
                if (refs.contains(OntologyDocumentValues.text(type, "id")) && !isInferred(definition, "valueTypes", OntologyDocumentValues.text(type, "id"))) {
                    JSONObject item = new JSONObject();
                    for (String field : List.of("id", "type", "values", "format", "unit", "pattern")) {
                        if (type.containsKey(field)) { item.put(field, type.get(field)); }
                    }
                    result.add(item);
                }
            }
        }
        return result;
    }

    private JSONArray actionsOf(JSONObject definition, String objectId) {
        JSONArray result = new JSONArray();
        for (JSONObject action : array(definition, "actions")) {
            if (StringUtils.equals(objectId, OntologyDocumentValues.text(action, "target"))) {
                result.add(action);
            }
        }
        return result;
    }

    private JSONObject lifecycleOf(JSONObject definition, String objectId) {
        JSONArray lifecycles = OntologyDocumentValues.rows(definition, "lifecycles");
        if (lifecycles != null) {
            for (int i = 0; i < lifecycles.size(); i++) {
                JSONObject lifecycle = OntologyDocumentValues.object(lifecycles, i);
                if (StringUtils.equals(objectId, OntologyDocumentValues.text(lifecycle, "object"))) {
                    return lifecycle;
                }
            }
        }
        return null;
    }
}
