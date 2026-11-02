package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.workflow.po.FlowInfo;

import java.util.*;

/** Publication generates runtime IDs; retain every semantic field and topology reference. */
public final class FlowPublicationDigest {
    private FlowPublicationDigest() {}

    public static boolean hasPublishedDefinition(FlowInfo flow) {
        return flow != null && flow.getFlowVersion() != null && flow.getFlowVersion() > 0
                && !Boolean.TRUE.equals(flow.isDeleted());
    }

    public static String digest(FlowInfo flow) {
        Map<String, Object> content = new TreeMap<>();
        content.put("flowName", flow.getFlowName());
        content.put("flowDesc", flow.getFlowDesc());
        content.put("flowClass", flow.getFlowClass());
        content.put("moduleId", flow.getModuleId());
        content.put("applicationId", flow.getApplicationId());
        content.put("topUnit", flow.getTopUnit());
        content.put("timeLimit", flow.getTimeLimit());
        content.put("expireOpt", flow.getExpireOpt());
        content.put("expireCallApi", flow.getExpireCallApi());
        content.put("warningParam", flow.getWarningParam());
        JSONObject definition = flow.getFlowJsonDesc();
        if (definition == null) {
            content.put("flowJsonDesc", null);
            return PublicationDigest.digest(content);
        }
        definition = JSON.parseObject(JSON.toJSONString(definition, JSONWriter.Feature.WriteMapNullValue));
        if (!(definition.get("nodeList") instanceof JSONArray nodes)
                || !(definition.get("transList") instanceof JSONArray transitions)) {
            content.put("flowJsonDesc", definition);
            return PublicationDigest.digest(content);
        }
        Map<String, String> ids = new HashMap<>();
        Map<String, JSONObject> nodesById = new HashMap<>();
        for (int i = 0; i < nodes.size(); i++) {
            if (!(nodes.get(i) instanceof JSONObject node)) continue;
            String id = nonemptyString(node.get("nodeId"));
            if (id == null) continue;
            // Only unambiguous references can be rebound to generated runtime IDs.
            if (nodesById.containsKey(id)) {
                ids.remove(id);
                nodesById.put(id, null);
            } else {
                ids.put(id, "node:" + i);
                nodesById.put(id, node);
            }
        }
        for (int i = 0; i < nodes.size(); i++) {
            if (nodes.get(i) instanceof JSONObject node && node.containsKey("nodeId"))
                node.put("nodeId", nodeReference(node.get("nodeId"), ids));
        }
        Map<String, Integer> edgeIdentityUses = countEdgeIdentities(transitions);
        Map<JSONObject, Map<String, JSONObject>> generatedReferences = new IdentityHashMap<>();
        for (int i = 0; i < transitions.size(); i++) {
            if (!(transitions.get(i) instanceof JSONObject transition)) continue;
            String startId = nonemptyString(transition.get("startNodeId"));
            String endId = nonemptyString(transition.get("endNodeId"));
            canonicalizeEditorEdge(transition, "edge:" + i, edgeIdentityUses,
                    nodesById.get(startId), nodesById.get(endId), generatedReferences);
            if (transition.containsKey("transId")) {
                String id = nonemptyString(transition.get("transId"));
                transition.put("transId", id != null && edgeIdentityUses.getOrDefault(id, 0) == 1
                        ? JSONObject.of("kind", "generated", "edge", "edge:" + i)
                        : JSONObject.of("kind", "literal", "value", transition.get("transId")));
            }
            for (String key : new String[]{"startNodeId", "endNodeId"})
                if (transition.containsKey(key)) transition.put(key, nodeReference(transition.get(key), ids));
        }
        encodeEditorReferences(nodes, transitions, generatedReferences);
        content.put("flowJsonDesc", definition);
        return PublicationDigest.digest(content);
    }

    private static JSONObject nodeReference(Object value, Map<String, String> ids) {
        String canonical = value instanceof String id ? ids.get(id) : null;
        return canonical == null ? JSONObject.of("kind", "literal", "value", value)
                : JSONObject.of("kind", "generated", "node", canonical);
    }

    private static Map<String, Integer> countEdgeIdentities(JSONArray transitions) {
        Map<String, Integer> uses = new HashMap<>();
        for (int i = 0; i < transitions.size(); i++) {
            if (!(transitions.get(i) instanceof JSONObject transition)) continue;
            Set<String> own = new HashSet<>();
            for (String key : new String[]{"transId", "editorTransId"}) {
                String identity = nonemptyString(transition.get(key));
                if (identity != null) own.add(identity);
            }
            own.forEach(identity -> uses.merge(identity, 1, Integer::sum));
        }
        return uses;
    }

    /** Only identities generated for this edge may be rebound; custom handles remain content. */
    private static void canonicalizeEditorEdge(JSONObject edge, String canonical,
                                                Map<String, Integer> uses,
                                                JSONObject source, JSONObject target,
                                                Map<JSONObject, Map<String, JSONObject>> references) {
        String nativeId = nonemptyString(edge.get("transId"));
        String editorId = nonemptyString(edge.get("editorTransId"));
        if (nativeId == null || uses.getOrDefault(nativeId, 0) != 1
                || edge.containsKey("editorTransId") && (editorId == null || uses.getOrDefault(editorId, 0) != 1)) {
            return;
        }
        if (editorId != null) markGeneratedReference(edge, "editorTransId", "editor", canonical, references);
        if (!(edge.get("editorLayout") instanceof JSONObject)) return;
        canonicalizeGeneratedHandle(edge, "sourceHandle", "source", nativeId, editorId, canonical, source,
                references);
        canonicalizeGeneratedHandle(edge, "targetHandle", "target", nativeId, editorId, canonical, target,
                references);
    }

    private static void canonicalizeGeneratedHandle(JSONObject edge, String key, String kind,
                                                     String nativeId, String editorId,
                                                     String canonical, JSONObject endpoint,
                                                     Map<JSONObject, Map<String, JSONObject>> references) {
        String handle = nonemptyString(edge.get(key));
        if (endpoint == null || handle == null || !(handle.equals(kind + ":" + nativeId)
                || editorId != null && handle.equals(kind + ":" + editorId))
                || !(endpoint.get("ports") instanceof JSONArray ports)) return;
        JSONObject matching = null;
        for (int i = 0; i < ports.size(); i++) {
            if (!(ports.get(i) instanceof JSONObject port) || !handle.equals(port.get("id"))) continue;
            if (matching != null) return;
            matching = port;
        }
        if (matching == null || !kind.equals(matching.get("kind"))) return;
        markGeneratedReference(edge, key, kind, canonical, references);
        markGeneratedReference(matching, "id", kind, canonical, references);
    }

    private static void markGeneratedReference(JSONObject object, String key, String kind, String canonical,
                                               Map<JSONObject, Map<String, JSONObject>> references) {
        references.computeIfAbsent(object, ignored -> new HashMap<>()).put(key,
                JSONObject.of("kind", "generated", "edge", canonical, "side", kind));
    }

    /** Separate generated references from every authored JSON value, including marker-shaped values. */
    private static void encodeEditorReferences(JSONArray nodes, JSONArray transitions,
                                               Map<JSONObject, Map<String, JSONObject>> references) {
        for (int i = 0; i < transitions.size(); i++) {
            if (!(transitions.get(i) instanceof JSONObject edge)) continue;
            encodeHandleReference(edge, "editorTransId", references);
            encodeHandleReference(edge, "sourceHandle", references);
            encodeHandleReference(edge, "targetHandle", references);
        }
        for (int i = 0; i < nodes.size(); i++) {
            if (!(nodes.get(i) instanceof JSONObject node) || !(node.get("ports") instanceof JSONArray ports)) continue;
            for (int j = 0; j < ports.size(); j++) {
                if (ports.get(j) instanceof JSONObject port) encodeHandleReference(port, "id", references);
            }
        }
    }

    private static void encodeHandleReference(JSONObject object, String key,
                                              Map<JSONObject, Map<String, JSONObject>> references) {
        if (!object.containsKey(key)) return;
        Map<String, JSONObject> generated = references.get(object);
        JSONObject reference = generated == null ? null : generated.get(key);
        object.put(key, reference == null ? JSONObject.of("kind", "literal", "value", object.get(key))
                : reference);
    }

    private static String nonemptyString(Object value) {
        return value instanceof String text && !text.isBlank() ? text : null;
    }

}
