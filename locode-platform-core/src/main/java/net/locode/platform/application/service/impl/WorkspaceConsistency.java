package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import com.centit.support.common.ObjectException;
import org.apache.commons.lang3.StringUtils;

import java.util.*;
import java.util.function.Function;

/** Metadata reconciliation only: never saves, restores, deletes or publishes an artifact. */
final class WorkspaceConsistency {
    private WorkspaceConsistency() { }

    static String family(String type) {
        if (Set.of("page", "mobile", "react-page").contains(StringUtils.defaultString(type))) return "page";
        if (Set.of("md", "db", "ontology", "document").contains(StringUtils.defaultString(type))) return "document";
        return Set.of("api", "flow").contains(StringUtils.defaultString(type)) ? type : "unknown";
    }

    static String type(JSONObject artifact) {
        if (!"document".equals(artifact.getString("family"))) return artifact.getString("family");
        return switch (StringUtils.defaultString(artifact.getString("docType"))) {
            case "plan", "requirement" -> "md";
            case "tableDesign" -> "db";
            case "ontology" -> "ontology";
            default -> "document";
        };
    }

    static JSONArray array(JSONObject value, String key) {
        JSONArray result = value.getJSONArray(key);
        return result == null ? new JSONArray() : result;
    }

    static boolean deleted(JSONObject artifact) {
        return Boolean.TRUE.equals(artifact.get("deleted")) || "T".equals(artifact.getString("deleted"));
    }

    static JSONObject plan(String applicationId, JSONObject manifest, JSONArray inventory, String parentId,
                           Function<String, JSONObject> pageSource) {
        if (inventory == null) throw new IllegalStateException("Artifact inventory unavailable");
        JSONArray nodes = array(manifest, "nodes"), tombstones = array(manifest, "tombstones");
        Map<String, JSONObject> directories = new LinkedHashMap<>();
        Map<String, List<JSONObject>> references = new TreeMap<>();
        Map<String, List<JSONObject>> artifacts = new TreeMap<>();
        Map<String, Integer> remoteCounts = new HashMap<>();
        Map<String, Integer> nodeCounts = new HashMap<>();
        Set<String> activeIds = new HashSet<>(), allIds = new HashSet<>(), occupied = new HashSet<>();
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            activeIds.add(node.getString("id"));
            allIds.add(node.getString("id"));
            nodeCounts.merge(node.getString("id"), 1, Integer::sum);
            if ("directory".equals(node.getString("type"))) directories.put(node.getString("id"), node);
            occupied.add(location(node.getString("parentId"), node.getString("name"), node.getString("fileType")));
        }
        for (Object value : tombstones) {
            String id = ((JSONObject) value).getString("id");
            allIds.add(id); nodeCounts.merge(id, 1, Integer::sum);
        }
        if (parentId != null && !directories.containsKey(parentId))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, WorkspaceReconciliation.message("parent"));
        for (JSONArray source : List.of(nodes, tombstones)) for (Object value : source) {
            JSONObject node = (JSONObject) value;
            if (!"file".equals(node.getString("type")) && StringUtils.isBlank(node.getString("fileType"))) continue;
            // Internal documents do not belong in the user resource inventory.
            if (Set.of("workspace", "testStats", "applicationMap").contains(StringUtils.defaultString(node.getString("docType")))) continue;
            String remote = StringUtils.defaultIfBlank(node.getString("remoteId"), node.getString("id"));
            references.computeIfAbsent(family(node.getString("fileType")) + ":" + remote, key -> new ArrayList<>()).add(node);
        }
        for (Object value : inventory) {
            JSONObject row = (JSONObject) value;
            remoteCounts.merge(row.getString("remoteId"), 1, Integer::sum);
            artifacts.computeIfAbsent(row.getString("family") + ":" + row.getString("remoteId"), key -> new ArrayList<>()).add(row);
        }
        Set<String> identities = new TreeSet<>(references.keySet());
        identities.addAll(artifacts.keySet());
        JSONArray items = new JSONArray(), directoryRows = new JSONArray();
        JSONObject counts = new JSONObject();
        for (JSONObject directory : directories.values()) directoryRows.add(JSONObject.of("id", directory.get("id"), "name", directory.get("name"), "path", WorkspaceReconciliation.directoryPath(directory, directories)));
        for (String key : identities) {
            List<JSONObject> refs = references.getOrDefault(key, List.of());
            List<JSONObject> rows = artifacts.getOrDefault(key, List.of());
            JSONObject ref = refs.isEmpty() ? null : refs.get(0);
            JSONObject row = rows.isEmpty() ? null : rows.get(0);
            String remoteId = row != null ? row.getString("remoteId") : StringUtils.defaultIfBlank(ref.getString("remoteId"), ref.getString("id"));
            String fileType = row == null ? ref.getString("fileType") : type(row);
            String nodeId = ref == null ? remoteId : ref.getString("id");
            String reason = null, action = "none";
            boolean active = ref != null && activeIds.contains(nodeId);
            if (refs.size() > 1 || rows.size() > 1 || nodeCounts.getOrDefault(nodeId, 0) > 1 || remoteCounts.getOrDefault(remoteId, 0) > 1 || StringUtils.isBlank(remoteId) || "unknown".equals(family(fileType))) reason = "identity";
            else if (row == null) {
                // Without an explicit mapping absence cannot prove that the node is a phantom.
                if (StringUtils.isBlank(ref.getString("remoteId"))) reason = "identity";
                else action = "remove-stale";
            } else if (ref != null && (!Objects.equals(family(fileType), family(ref.getString("fileType")))
                || (!"page".equals(family(fileType)) && !fileType.equals(ref.getString("fileType")))
                || (StringUtils.isNotBlank(ref.getString("docType")) && !Objects.equals(ref.getString("docType"), row.getString("docType"))))) reason = "identity";
            else if (deleted(row)) action = ref != null && !active
                && StringUtils.isNotBlank(ref.getString("name")) && StringUtils.isNotBlank(ref.getString("deletedAt"))
                && "file".equals(ref.getString("type")) ? "none" : "recycle";
            else if (row.getBooleanValue("publishedOnly")) reason = "draft";
            else action = ref == null ? "register" : active ? "none" : "activate";
            if (ref != null && "page".equals(family(fileType))) fileType = ref.getString("fileType");
            if (row != null && ref == null && "page".equals(fileType) && !row.getBooleanValue("publishedOnly")) {
                try { fileType = WorkspaceReconciliation.pageType(pageSource.apply(remoteId)); }
                catch (RuntimeException error) { reason = "content"; }
            }
            if (ref == null && allIds.contains(nodeId)) reason = "identity";
            String targetParent = ref == null ? parentId : ref.getString("parentId");
            if (targetParent != null && !directories.containsKey(targetParent)) targetParent = null;
            String name = ref == null || StringUtils.isBlank(ref.getString("name"))
                ? StringUtils.defaultIfBlank(row == null ? null : row.getString("name"), remoteId) : ref.getString("name");
            String proposed = ref == null || StringUtils.isBlank(ref.getString("name")) ? WorkspaceReconciliation.safeName(name, fileType) : name;
            if (reason == null && Set.of("register", "activate").contains(action)) {
                String base = proposed;
                int index = 2;
                while (occupied.contains(location(targetParent, proposed, fileType)) || (targetParent == null && WorkspaceFilePaths.isReservedRoot(proposed + WorkspaceFilePaths.extension(fileType)))) proposed = base + " (" + index++ + ")";
                occupied.add(location(targetParent, proposed, fileType));
            }
            String status = reason != null ? "blocked" : "none".equals(action) ? "registered" : "missing";
            JSONObject item = JSONObject.of("identity", WorkspaceReconciliation.digest(List.of(applicationId, key)),
                "fileType", fileType, "remoteId", remoteId, "nodeId", nodeId, "name", name, "proposedName", proposed,
                "parentId", targetParent, "status", status, "action", action, "recycled", row != null && deleted(row));
            if (row != null && row.containsKey("docType")) item.put("docType", row.get("docType"));
            if (row != null && row.containsKey("apiTaskType")) item.put("apiTaskType", row.get("apiTaskType"));
            if (reason != null || !"none".equals(action)) {
                String code = reason != null ? reason : action;
                item.put("reasonCode", code);
                item.put("reason", WorkspaceReconciliation.message(code));
            }
            item.put("fingerprint", WorkspaceReconciliation.digest(JSONObject.of("artifact", row, "references", refs, "action", action, "fileType", fileType, "parentId", targetParent, "name", proposed)));
            items.add(item);
            String category = reason != null ? "blocked" : action;
            counts.put(category, counts.getIntValue(category) + 1);
        }
        return JSONObject.of("applicationId", applicationId, "scope", "consistency", "parentId", parentId, "directories", directoryRows, "items", items, "counts", counts);
    }

    private static String location(String parent, String name, String type) {
        return StringUtils.defaultString(parent) + ":" + (name + (StringUtils.isBlank(type) ? "" : WorkspaceFilePaths.extension(type))).toLowerCase(Locale.ROOT);
    }

    static void apply(JSONObject manifest, JSONObject item, long now, String userCode) {
        String action = item.getString("action"), nodeId = item.getString("nodeId");
        if ("none".equals(action)) return;
        JSONArray nodes = array(manifest, "nodes"), tombstones = array(manifest, "tombstones");
        JSONObject node = null;
        for (JSONArray source : List.of(nodes, tombstones)) for (Object value : source) {
            JSONObject candidate = (JSONObject) value;
            if (nodeId.equals(candidate.getString("id"))) node = JSON.parseObject(candidate.toJSONString());
        }
        nodes.removeIf(value -> nodeId.equals(((JSONObject) value).getString("id")));
        tombstones.removeIf(value -> nodeId.equals(((JSONObject) value).getString("id")));
        if (!"remove-stale".equals(action)) {
            if (node == null) node = JSONObject.of("id", nodeId, "createdAt", now);
            node.putAll(JSONObject.of("type", "file", "fileType", item.get("fileType"), "remoteId", item.get("remoteId"), "name", item.get("proposedName"), "parentId", item.get("parentId"), "updatedAt", now));
            if (item.containsKey("docType")) node.put("docType", item.get("docType"));
            if (item.containsKey("apiTaskType")) node.put("apiTaskType", item.get("apiTaskType"));
            if ("recycle".equals(action)) {
                node.put("deletedAt", new Date(now).toInstant().toString());
                node.put("deletedBy", userCode);
                tombstones.add(node);
            } else {
                node.remove("deletedAt"); node.remove("deletedBy"); nodes.add(node);
            }
        }
        manifest.put("nodes", nodes); manifest.put("tombstones", tombstones);
    }
}
