package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.framework.common.I18nSupport;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;

/** A file commit replaces one native definition, retaining all other committed bodies byte for byte. */
final class ProjectObjectCommitArchive {
    private static final String NODES = ".locode/workspace-nodes.json";
    private static final String APPLICATION = ".locode/application.json";

    private ProjectObjectCommitArchive() { }

    static ProjectArchivePackage merge(ProjectArchivePackage previous, ProjectArchivePackage current,
                                       String kind, String sourceId) {
        JSONObject manifest = current.manifest();
        Map<String, JSONObject> currentObjects = objects(manifest);
        String sourceField = Map.of("page", "pageId", "api", "optApiId", "flow", "flowCode", "document", "docId").get(kind);
        String identity = token(ProjectArchiveSupport.objectKey(kind, JSONObject.of(sourceField, sourceId)));
        JSONObject source = currentObjects.get(identity);
        if (source == null) throw error("object_unavailable");
        JSONObject selected = primary(source, kind);
        JSONObject location = selected.getJSONArray("locations").stream().map(value -> (JSONObject) value)
                .filter(value -> "BODY".equals(value.getString("role"))).findFirst().orElseThrow(() -> error("object_unavailable"));
        String path = location.getString("path");
        if (!"BODY".equals(location.getString("role")) || location.get("pointer") != null) throw error("object_unavailable");
        Map<String, byte[]> captured = current.files();
        if ("document".equals(kind)) {
            String docType = JSON.parseObject(captured.get(path)).getString("docType");
            if (docType == null || ApplicationDocument.isSingletonDocType(docType)) throw error("object_unavailable");
        }
        if (previous != null && unchanged(previous, current, identity, selected, kind, sourceId)) return previous;
        Map<String, byte[]> files = previous == null ? new LinkedHashMap<>() : new LinkedHashMap<>(previous.files());
        Map<String, JSONObject> committed = previous == null ? new LinkedHashMap<>() : objects(previous.manifest());
        JSONObject old = committed.get(identity);
        // The workspace singleton is a complete database/editor state; it never describes a file-only commit.
        committed.values().removeIf(value -> locations(value).contains(ProjectArchiveIO.WORKSPACE_PATH));
        files.remove(ProjectArchiveIO.WORKSPACE_PATH);
        JSONObject replacement = copy(source);
        JSONArray definitions = new JSONArray();
        if (old != null) for (Object value : old.getJSONArray("definitions")) {
            JSONObject definition = (JSONObject) value;
            if (!"PUBLISHED".equals(definition.getString("state"))
                    || "PUBLISHED".equals(selected.getString("state")) && (!"flow".equals(kind)
                    || Objects.equals(selected.getString("version"), definition.getString("version")))) {
                for (Object item : definition.getJSONArray("locations")) files.remove(((JSONObject) item).getString("path"));
            } else {
                // A formal-only object's former primary path becomes the draft path. Keep the
                // formal bytes at a stable side location instead of pointing both states at the draft.
                JSONObject retained = copy(definition);
                for (Object item : retained.getJSONArray("locations")) {
                    JSONObject retainedLocation = (JSONObject) item;
                    if (!path.equals(retainedLocation.getString("path"))) continue;
                    String sidePath = ".locode/design/published/" + kind + "/" + ProjectArchiveSupport.sha256(identity.getBytes(StandardCharsets.UTF_8))
                            + "-" + ProjectArchiveSupport.sha256((definition.getString("state") + ":" + definition.getString("version")).getBytes(StandardCharsets.UTF_8)) + ".json";
                    if (files.containsKey(sidePath)) throw error("object_path_conflict");
                    files.put(sidePath, files.get(path)); files.remove(path); retainedLocation.put("path", sidePath);
                }
                definitions.add(retained);
            }
        }
        if (files.containsKey(path) && (old == null || !locations(old).contains(path))) throw error("object_path_conflict");
        definitions.add(selected); replacement.put("definitions", definitions);
        committed.put(identity, replacement); files.put(path, captured.get(path));

        Map<String, JSONObject> nodes = previous == null ? new LinkedHashMap<>() : nodes(previous.files().get(NODES));
        Map<String, JSONObject> sourceNodes = nodes(captured.get(NODES));
        JSONObject fileNode = sourceNodes.values().stream().filter(value -> "file".equals(value.getString("type"))
                && sourceId.equals(value.getString("remoteId")) && kind.equals(family(value.getString("fileType")))).findFirst().orElse(null);
        Set<String> addedNodes = new LinkedHashSet<>();
        nodes.values().removeIf(value -> "file".equals(value.getString("type"))
                && sourceId.equals(value.getString("remoteId")) && kind.equals(family(value.getString("fileType"))));
        if (fileNode != null) {
            // An object's node can change identity or move without removing another committed file.
            JSONObject node = fileNode;
            while (node != null) {
                String id = node.getString("id");
                JSONObject existing = nodes.get(id);
                if (existing != null && "directory".equals(node.getString("type"))) {
                    for (String field : List.of("name", "parentId", "type")) if (!Objects.equals(existing.get(field), node.get(field))) throw error("object_path_conflict");
                    nodes.put(id, existing);
                } else nodes.put(id, node);
                addedNodes.add(id);
                String parent = node.getString("parentId");
                node = parent == null || parent.isBlank() ? null : sourceNodes.get(parent);
            }
        }
        JSONArray outputNodes = new JSONArray(new ArrayList<>(nodes.values()));
        WorkspaceFilePaths.paths(outputNodes);
        files.put(NODES, nativeJson(outputNodes));
        if (!files.containsKey(APPLICATION)) files.put(APPLICATION,
                nativeJson(JSONObject.of("applicationId", manifest.getString("sourceApplicationId"))));
        committed.values().removeIf(value -> Set.of("directory", "file-node").contains(value.getJSONObject("objectKey").getString("kind")));
        for (int index = 0; index < outputNodes.size(); index++) {
            JSONObject node = outputNodes.getJSONObject(index);
            String nodeKind = "directory".equals(node.getString("type")) ? "directory" : "file-node";
            JSONObject key = ProjectArchiveSupport.objectKey(nodeKind, JSONObject.of("id", node.getString("id")));
            committed.put(token(key), JSONObject.of("objectKey", key, "sourceKey", JSONObject.of("id", node.getString("id")), "scope", "PROJECT",
                    "definitions", JSONArray.of(JSONObject.of("state", "CURRENT", "version", null,
                            "locations", JSONArray.of(JSONObject.of("path", NODES, "pointer", "/" + index, "role", "BODY"))))));
        }
        JSONArray dependencies = new JSONArray(), diagnostics = new JSONArray();
        if (previous != null) for (Object value : previous.manifest().getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value;
            String from = token(dependency.getJSONObject("fromObjectKey"));
            if (!identity.equals(from) && !from.startsWith("directory:") && !from.startsWith("file-node:") && closes(dependency, committed)) dependencies.add(dependency);
        }
        for (Object value : manifest.getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value;
            if (!identity.equals(token(dependency.getJSONObject("fromObjectKey")))) continue;
            if (closes(dependency, committed)) dependencies.add(dependency);
            else diagnostics.add(JSONObject.of("code", "OBJECT_DEPENDENCY_NOT_COMMITTED", "severity", "WARN",
                    "message", I18nSupport.getMessage("git.object_commit.dependency_not_committed"),
                    "objectKey", source.getJSONObject("objectKey"), "referencePath", dependency.getString("referencePath")));
        }
        JSONArray included = new JSONArray(), excluded = new JSONArray();
        for (JSONObject value : committed.values()) included.add(value.getJSONObject("objectKey"));
        for (JSONObject value : currentObjects.values()) if (!committed.containsKey(token(value.getJSONObject("objectKey"))))
            excluded.add(JSONObject.of("objectKey", value.getJSONObject("objectKey"), "reason", "NOT_COMMITTED"));
        JSONArray fileIndex = new JSONArray();
        for (String filePath : new TreeSet<>(files.keySet())) fileIndex.add(JSONObject.of("path", filePath, "bytes", files.get(filePath).length,
                "sha256", ProjectArchiveSupport.sha256(files.get(filePath)), "mediaType", "JSON"));
        manifest.put("snapshotType", "DRAFT"); manifest.put("packageScope", "PARTIAL");
        manifest.put("selection", JSONObject.of("mode", "SELECTED", "requestedNodeIds", fileNode == null ? List.of() : List.of(fileNode.getString("id")),
                "requestedObjectKeys", JSONArray.of(source.getJSONObject("objectKey")), "requiredObjectKeys", new JSONArray(),
                "contextNodeIds", addedNodes.stream().filter(id -> fileNode == null || !id.equals(fileNode.getString("id"))).toList()));
        manifest.put("objects", new JSONArray(new ArrayList<>(committed.values()))); manifest.put("files", fileIndex);
        manifest.put("dependencies", dependencies); manifest.put("coverage", JSONObject.of("included", included, "excluded", excluded, "diagnostics", diagnostics));
        return ProjectArchiveIO.prepareVersionArchive(new ProjectArchivePackage(manifest, files));
    }

    private static boolean unchanged(ProjectArchivePackage previous, ProjectArchivePackage current, String identity,
                                     JSONObject selected, String kind, String sourceId) {
        JSONObject old = objects(previous.manifest()).get(identity);
        if (old == null || !Objects.equals(primary(old, kind), selected)) return false;
        for (Object value : selected.getJSONArray("locations")) {
            String path = ((JSONObject) value).getString("path");
            if (!java.util.Arrays.equals(previous.files().get(path), current.files().get(path))) return false;
        }
        Map<String, JSONObject> oldNodes = nodes(previous.files().get(NODES)), currentNodes = nodes(current.files().get(NODES));
        JSONObject oldNode = targetNode(oldNodes, kind, sourceId), currentNode = targetNode(currentNodes, kind, sourceId);
        if (!Objects.equals(oldNode, currentNode)) return false;
        while (currentNode != null) {
            String parent = currentNode.getString("parentId");
            if (parent == null || parent.isBlank()) break;
            JSONObject oldParent = oldNodes.get(parent); currentNode = currentNodes.get(parent);
            if (oldParent == null || currentNode == null) return false;
            for (String field : List.of("name", "parentId", "type")) if (!Objects.equals(oldParent.get(field), currentNode.get(field))) return false;
        }
        return true;
    }
    private static JSONObject targetNode(Map<String, JSONObject> nodes, String kind, String sourceId) {
        return nodes.values().stream().filter(value -> "file".equals(value.getString("type"))
                && sourceId.equals(value.getString("remoteId")) && kind.equals(family(value.getString("fileType")))).findFirst().orElse(null);
    }

    private static boolean closes(JSONObject dependency, Map<String, JSONObject> objects) {
        if (!objects.containsKey(token(dependency.getJSONObject("fromObjectKey")))) return false;
        JSONObject key = dependency.getJSONObject("toObjectKey");
        if ("EXTERNAL_FILE".equals(dependency.getString("dependencyType"))) return true;
        JSONObject target = objects.get(token(key));
        if (target == null) return false;
        return !"flow".equals(key.getString("kind")) || dependency.getString("version") == null
                || target.getJSONArray("definitions").stream().anyMatch(value -> dependency.getString("version").equals(((JSONObject) value).getString("version")));
    }

    private static JSONObject primary(JSONObject object, String kind) {
        JSONObject selected = null;
        for (Object value : object.getJSONArray("definitions")) {
            JSONObject definition = (JSONObject) value;
            if (Set.of("DRAFT", "CURRENT").contains(definition.getString("state"))) return definition;
            if (selected == null || "flow".equals(kind) && Long.parseLong(definition.getString("version")) > Long.parseLong(selected.getString("version"))) selected = definition;
        }
        if (selected == null) throw error("object_unavailable");
        return selected;
    }
    private static Set<String> locations(JSONObject object) {
        Set<String> result = new LinkedHashSet<>();
        for (Object definition : object.getJSONArray("definitions")) for (Object value : ((JSONObject) definition).getJSONArray("locations")) result.add(((JSONObject) value).getString("path"));
        return result;
    }
    private static Map<String, JSONObject> objects(JSONObject manifest) {
        Map<String, JSONObject> result = new LinkedHashMap<>();
        for (Object value : manifest.getJSONArray("objects")) { JSONObject object = (JSONObject) value; result.put(token(object.getJSONObject("objectKey")), object); }
        return result;
    }
    private static Map<String, JSONObject> nodes(byte[] bytes) {
        Map<String, JSONObject> result = new LinkedHashMap<>();
        for (Object value : JSON.parseArray(new String(bytes, StandardCharsets.UTF_8))) { JSONObject node = (JSONObject) value; result.put(node.getString("id"), node); }
        return result;
    }
    private static String family(String fileType) {
        if (Set.of("page", "mobile", "react-page").contains(fileType)) return "page";
        if (Set.of("md", "db", "document", "ontology").contains(fileType)) return "document";
        return fileType;
    }
    private static String token(JSONObject key) { return key.getString("kind") + ":" + key.getString("portableKey"); }
    private static byte[] nativeJson(Object value) { return JSON.toJSONString(value, JSONWriter.Feature.PrettyFormat, JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8); }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(ProjectArchiveSupport.canonicalBytes(value)); }
    private static ObjectException error(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_git." + key)); }
}
