package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** Pure planning: it neither writes documents nor fabricates missing bodies. */
final class WorkspaceReconciliation {
    private WorkspaceReconciliation() { }

    static String digest(Object value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(JSON.toJSONString(canonical(value)).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(String.valueOf(key), canonical(item)));
            return sorted;
        }
        if (value instanceof Collection<?> values) return values.stream().map(WorkspaceReconciliation::canonical).toList();
        return value;
    }

    static String message(String suffix) {
        return I18nSupport.getMessage("error.611.workspace_reconciliation_" + suffix);
    }

    static JSONObject plan(String applicationId, JSONObject manifest, JSONArray artifacts, String targetParent) {
        String parentId = StringUtils.defaultIfBlank(targetParent, null);
        JSONArray nodes = manifest.getJSONArray("nodes");
        if (nodes == null) nodes = new JSONArray();
        JSONArray tombstones = manifest.getJSONArray("tombstones");
        if (tombstones == null) tombstones = new JSONArray();
        Map<String, JSONObject> byId = new HashMap<>();
        Map<String, List<JSONObject>> byRemote = new HashMap<>();
        Set<String> recycled = new HashSet<>();
        Set<String> occupied = new HashSet<>();
        JSONArray directories = new JSONArray();
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            byId.put(node.getString("id"), node);
            if ("file".equals(node.getString("type"))) {
                String remoteId = StringUtils.defaultIfBlank(node.getString("remoteId"), node.getString("id"));
                byRemote.computeIfAbsent(remoteId, key -> new ArrayList<>()).add(node);
            }
            if (Objects.equals(parentId, StringUtils.defaultIfBlank(node.getString("parentId"), null))) {
                occupied.add(segment(node.getString("type"), node.getString("fileType"), node.getString("name")));
            }
        }
        for (Object value : tombstones) {
            JSONObject node = (JSONObject) value;
            recycled.add(StringUtils.defaultIfBlank(node.getString("remoteId"), node.getString("id")));
            recycled.add(node.getString("id"));
        }
        for (JSONObject node : byId.values()) {
            if ("directory".equals(node.getString("type"))) {
                directories.add(JSONObject.of("id", node.getString("id"), "name", node.getString("name"),
                    "path", directoryPath(node, byId)));
            }
        }
        directories.sort(Comparator.comparing(value -> ((JSONObject) value).getString("path")));
        if (parentId != null && (byId.get(parentId) == null || !"directory".equals(byId.get(parentId).getString("type")))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message("parent"));
        }
        List<JSONObject> inventory = artifacts.stream().map(value -> (JSONObject) value)
            .sorted(Comparator.comparing(row -> row.getString("family") + ":" + row.getString("remoteId"))).toList();
        Map<String, Long> remoteCounts = new HashMap<>();
        inventory.forEach(row -> remoteCounts.merge(row.getString("remoteId"), 1L, Long::sum));
        JSONArray items = new JSONArray();
        for (JSONObject artifact : inventory) {
            String remoteId = artifact.getString("remoteId");
            String family = artifact.getString("family");
            String identity = digest(List.of(applicationId, family, StringUtils.defaultString(remoteId)));
            String fileType = family;
            String reason = null;
            if ("document".equals(family)) {
                fileType = switch (StringUtils.defaultString(artifact.getString("docType"))) {
                    case "plan", "requirement" -> "md";
                    case "tableDesign" -> "db";
                    case "ontology" -> "ontology";
                    default -> "document";
                };
            }
            try {
                if ("page".equals(family)) fileType = pageType(artifact);
                else if (!artifact.getBooleanValue("publishedOnly")) validateContent(fileType, artifact);
            } catch (RuntimeException e) {
                reason = "content";
            }
            String name = StringUtils.defaultIfBlank(artifact.getString("name"),
                StringUtils.defaultIfBlank(artifact.getString("docType"), remoteId));
            String proposed = safeName(name, fileType);
            List<JSONObject> existing = byRemote.getOrDefault(remoteId, List.of());
            String status = existing.isEmpty() ? "missing" : "registered";
            if (artifact.getBooleanValue("publishedOnly")) reason = "draft";
            if (StringUtils.isBlank(remoteId) || remoteCounts.get(remoteId) > 1 || existing.size() > 1) reason = "identity";
            if (existing.size() == 1 && !compatible(fileType, artifact.getString("docType"), existing.get(0))) reason = "identity";
            String nodeId = existing.isEmpty() ? remoteId : existing.get(0).getString("id");
            if (existing.isEmpty() && (byId.containsKey(nodeId) || recycled.contains(nodeId))) reason = "identity";
            // Deletion is the actionable reason even when an old body or directory reference is also invalid.
            if (Boolean.TRUE.equals(artifact.get("deleted")) || "T".equals(artifact.getString("deleted"))) reason = "deleted";
            if (recycled.contains(remoteId) || existing.stream().anyMatch(node -> recycled.contains(node.getString("id")))) reason = "recycled";
            if (reason != null) status = "blocked";
            if ("missing".equals(status)) {
                String base = proposed;
                int index = 2;
                while (occupied.contains(segment("file", fileType, proposed))
                    || (parentId == null && WorkspaceFilePaths.isReservedRoot(proposed + WorkspaceFilePaths.extension(fileType)))) {
                    proposed = base + " (" + index++ + ")";
                }
                occupied.add(segment("file", fileType, proposed));
            } else if (existing.size() == 1) {
                proposed = existing.get(0).getString("name");
            }
            JSONObject item = JSONObject.of("identity", identity, "fileType", fileType, "remoteId", remoteId,
                "name", name, "proposedName", proposed, "parentId", existing.size() == 1 ? existing.get(0).get("parentId") : parentId,
                "nodeId", nodeId, "status", status);
            if (artifact.getString("docType") != null) item.put("docType", artifact.getString("docType"));
            if (artifact.getString("apiTaskType") != null) item.put("apiTaskType", artifact.getString("apiTaskType"));
            if (reason != null) item.put("reason", message(reason));
            item.put("fingerprint", digest(JSONObject.of("artifact", artifact, "parentId", parentId, "proposedName", proposed)));
            items.add(item);
        }
        return JSONObject.of("applicationId", applicationId, "parentId", parentId, "directories", directories, "items", items);
    }

    private static boolean compatible(String type, String docType, JSONObject node) {
        return type.equals(node.getString("fileType")) && (docType == null || StringUtils.isBlank(node.getString("docType"))
            || docType.equals(node.getString("docType")));
    }

    private static String pageType(JSONObject artifact) {
        if (artifact.getBooleanValue("publishedOnly")) return "page";
        JSONObject page = optionalJson(artifact.get("content"));
        boolean mobile = page == null;
        if (mobile) page = requireJson(artifact.get("mobileContent"));
        if (page.get("page") instanceof JSONObject nested) page = nested;
        JSONObject config = optionalJson(page.get("config"));
        String type = config == null ? null : firstString(config, "type", "fileType", "pageType");
        if ("react-page".equals(type)) {
            if (!(config.get("source") instanceof String)) throw new IllegalArgumentException();
            return "react-page";
        }
        Object body = page.get("body");
        if (!(body instanceof JSONArray) && !(body instanceof JSONObject node
            && firstString(node, "component", "type") != null)) throw new IllegalArgumentException();
        return mobile || "mobile".equals(page.getString("surface")) ? "mobile" : "page";
    }

    private static void validateContent(String type, JSONObject artifact) {
        if ("md".equals(type)) {
            if (!(artifact.get("content") instanceof String)) throw new IllegalArgumentException();
            return;
        }
        if ("api".equals(type)) {
            JSONObject schema = optionalJson(artifact.get("schemaProps"));
            JSONObject editor = schema == null ? null : optionalJson(schema.get("gatewayEditorDocument"));
            JSONObject graph = editor != null ? editor : requireJson(artifact.get("content"));
            if (!arrays(graph, "nodes", "edges")) throw new IllegalArgumentException();
            return;
        }
        JSONObject content = requireJson(artifact.get("content"));
        boolean recognized = switch (type) {
            case "flow" -> arrays(content, "nodeList", "transList") || arrays(content, "nodes", "edges");
            case "db" -> List.of("tables", "tableList", "table_list", "schemas", "items").stream()
                .anyMatch(key -> content.get(key) instanceof JSONArray);
            case "ontology" -> content.get("objects") instanceof JSONArray
                && ("locode.business-ontology/v1".equals(content.getString("$schema")) || content.get("scope") instanceof JSONObject);
            default -> !content.isEmpty();
        };
        if (!recognized) throw new IllegalArgumentException();
    }

    private static boolean arrays(JSONObject object, String first, String second) {
        return object.get(first) instanceof JSONArray && object.get(second) instanceof JSONArray;
    }

    private static String firstString(JSONObject object, String... fields) {
        for (String field : fields) {
            if (object.get(field) instanceof String value && !value.isBlank()) return value.trim();
        }
        return null;
    }

    private static JSONObject optionalJson(Object value) {
        try { return requireJson(value); }
        catch (RuntimeException ignored) { return null; }
    }

    private static JSONObject requireJson(Object value) {
        if (value instanceof JSONObject object) return object;
        if (value == null || StringUtils.isBlank(String.valueOf(value))) throw new IllegalArgumentException();
        JSONObject object = JSON.parseObject(String.valueOf(value));
        if (object == null) throw new IllegalArgumentException();
        return object;
    }

    private static String safeName(String name, String fileType) {
        String value = StringUtils.defaultIfBlank(name, fileType).replaceAll("[<>:\"/\\\\|?*\\p{Cntrl}]", "_").trim().replaceAll("[. ]+$", "");
        String extension = WorkspaceFilePaths.extension(fileType);
        if (value.toLowerCase(Locale.ROOT).endsWith(extension)) value = value.substring(0, value.length() - extension.length());
        if (value.isBlank()) value = fileType;
        if (value.matches("(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\..*)?")) value = "_" + value;
        return value;
    }

    private static String segment(String type, String fileType, String name) {
        return (StringUtils.defaultString(name) + ("file".equals(type) ? WorkspaceFilePaths.extension(fileType) : "")).toLowerCase(Locale.ROOT);
    }

    private static String directoryPath(JSONObject node, Map<String, JSONObject> byId) {
        Deque<String> parts = new ArrayDeque<>();
        Set<String> visited = new HashSet<>();
        JSONObject current = node;
        while (current != null) {
            if (!visited.add(current.getString("id"))) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message("parent"));
            parts.addFirst(StringUtils.defaultString(current.getString("name")));
            String parent = current.getString("parentId");
            if (StringUtils.isBlank(parent)) break;
            current = byId.get(parent);
            if (current == null || !"directory".equals(current.getString("type"))) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message("parent"));
        }
        return String.join("/", parts);
    }
}
