package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.UuidOpt;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.ProjectDocumentArchiveFormat;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.workflow.po.FlowInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** Same-application RELEASE to a frozen native DRAFT baseline. No database or Git mutation. */
@Component
public class ReleasedDraftProjection {
    @Autowired private TableStructDao tableDrafts;
    private record Row(String kind, JSONObject key, String state, String version, String scope, JSONObject body) {
        JSONObject objectKey() { return ProjectArchiveSupport.objectKey(kind, key); }
    }

    public ProjectArchivePackage project(ApplicationInfo application, ProjectArchivePackage released,
                                         ProjectArchivePackage protection) {
        scope(application, released, "RELEASE"); scope(application, protection, "DRAFT");
        List<ProjectArchiveIO.DecodedDefinition> nativeSource = ProjectArchiveIO.decodeDefinitions(released);
        List<ProjectArchiveIO.DecodedDefinition> current = ProjectArchiveIO.decodeDefinitions(protection);
        Set<String> currentDatabases = new HashSet<>();
        Map<String, JSONObject> existingDrafts = new HashMap<>();
        for (var value : current) {
            JSONObject body = value.body(); String kind = value.objectKey().getString("kind");
            if ("resource-binding".equals(kind) && "1".equals(body.getString("resourceType"))) currentDatabases.add(body.getString("resourceId"));
            if ("table".equals(kind) && "DRAFT".equals(value.state())) {
                String key = tableKey(body.getString("serviceId"), body.getString("tableName"));
                if (existingDrafts.putIfAbsent(key, body) != null) throw ProjectRestoreDraftWriter.blocked("MULTIPLE_CURRENT_DEFINITIONS", null);
            }
        }
        Map<String, List<ProjectArchiveIO.DecodedDefinition>> grouped = new LinkedHashMap<>();
        for (var value : nativeSource) grouped.computeIfAbsent(value.objectKey().toJSONString(), ignored -> new ArrayList<>()).add(value);
        List<Row> rows = new ArrayList<>(); Map<String, TableStruct> drafts = new LinkedHashMap<>();
        Map<String, TableStruct> metadataDrafts = new LinkedHashMap<>();
        for (var values : grouped.values()) {
            String kind = values.get(0).objectKey().getString("kind");
            if ("ontology".equals(kind)) {
                for (var value : values) rows.add(new Row(kind, value.sourceKey(), value.state(), value.version(), value.scope(), value.body()));
                continue;
            }
            var chosen = choose(values, kind);
            if (chosen == null) continue;
            JSONObject body = chosen.body(); String state = chosen.state(), version = chosen.version();
            if (Set.of("page", "api").contains(kind)) {
                state = "DRAFT"; version = "0"; body.put("publishTime", null); body.put("deleted", false);
                if ("api".equals(kind)) { body.put("optStatus", "N"); body.remove("lastRunTime"); body.remove("nextRunTime"); }
            } else if ("flow".equals(kind)) {
                state = "DRAFT"; version = "0"; flow(body);
            } else if ("table".equals(kind)) {
                String service = body.getString("serviceId"), name = body.getString("tableName");
                if (service == null || service.isBlank() || name == null || name.isBlank() || !currentDatabases.contains(service))
                    throw ProjectRestoreDraftWriter.blocked("TABLE_SERVICE_UNPROVEN", null);
                String token = tableKey(service, name); JSONObject old = existingDrafts.get(token);
                TableStruct actual = tableDrafts.getTableByName(service, name);
                // A project capture need not contain an orphan shared draft. Never overwrite it as an unprotected CREATE.
                if (actual != null && (old == null || !Objects.equals(actual.getTableId(), old.getString("tableId"))))
                    throw ProjectRestoreDraftWriter.blocked("TABLE_EXCLUSIVE_SCOPE_UNPROVEN", null);
                if (actual == null && old != null) throw ProjectRestoreDraftWriter.blocked("TARGET_CHANGED", null);
                TableStruct draft = ProjectMetadataDraftProjection.draft(body, service,
                        old == null ? UuidOpt.getUuidAsString22() : old.getString("tableId"),
                        old == null ? null : old.getString("sourceId"));
                if (drafts.putIfAbsent(token, draft) != null) throw ProjectRestoreDraftWriter.blocked("MULTIPLE_CURRENT_DEFINITIONS", null);
                metadataDrafts.put(chosen.sourceKey().getString("tableId"), draft);
            }
            rows.add(new Row(kind, chosen.sourceKey(), state, version, chosen.scope(), body));
        }
        projectRelations(rows, metadataDrafts);
        for (TableStruct draft : drafts.values()) rows.add(new Row("table", JSONObject.of("tableId", draft.getTableId()),
                "DRAFT", "0", "PROJECT", ProjectImportNativeKeys.entity(draft)));
        projectDesigns(application, rows, drafts, metadataDrafts);
        alignWorkspace(rows);
        return assemble(released.manifest(), rows);
    }

    private static ProjectArchiveIO.DecodedDefinition choose(List<ProjectArchiveIO.DecodedDefinition> values, String kind) {
        if (Set.of("page", "api").contains(kind)) return values.stream().filter(value -> "PUBLISHED".equals(value.state()))
                .max(Comparator.comparingLong(value -> number(value.version()))).orElse(null);
        if ("flow".equals(kind)) return values.stream().filter(value -> "PUBLISHED".equals(value.state())
                        || "DRAFT".equals(value.state()) && "0".equals(value.version()))
                .max(Comparator.comparingLong(value -> number(value.version()))).orElse(null);
        if ("table".equals(kind)) return values.stream().filter(value -> "FORMAL_BASELINE".equals(value.state())).findFirst().orElse(null);
        if (values.size() != 1) throw ProjectRestoreDraftWriter.blocked("MULTIPLE_CURRENT_DEFINITIONS", null);
        return values.get(0);
    }

    private static void flow(JSONObject body) {
        String flowCode = body.getString("flowCode");
        Map<String, String> nodes = new HashMap<>(), transitions = new HashMap<>();
        JSONObject graph = body.getJSONObject("flowJsonDesc");
        for (JSONObject holder : graph == null ? List.of(body) : List.of(body, graph)) {
            allocate(holder.getJSONArray("nodeList"), "nodeId", nodes);
            allocate(holder.getJSONArray("transList"), "transId", transitions);
        }
        for (JSONObject holder : graph == null ? List.of(body) : List.of(body, graph)) {
            rewriteGraph(holder, flowCode, nodes, transitions);
            holder.put("flowVersion", 0); holder.put("flowCode", flowCode);
            holder.put("flowState", FlowInfo.FLOW_STATE_DRAFT); holder.put("flowPublishTime", null);
            holder.put("firstNodeId", null);
        }
        body.put("flowVersion", 0); body.put("flowState", FlowInfo.FLOW_STATE_DRAFT);
        body.put("flowPublishTime", null); body.put("deleted", false); body.put("firstNodeId", null);
    }

    private static void allocate(JSONArray rows, String field, Map<String, String> mapping) {
        if (rows == null) return;
        for (Object value : rows) {
            if (!(value instanceof JSONObject row) || !(row.get(field) instanceof String id) || id.isBlank())
                throw ProjectRestoreDraftWriter.blocked("FORMAL_FLOW_WRITE", null);
            mapping.computeIfAbsent(id, ignored -> UuidOpt.getUuidAsString32());
        }
    }

    /** Only the native graph identity fields are rewritten; expressions and arbitrary business text remain exact. */
    private static void rewriteGraph(JSONObject holder, String flow, Map<String, String> nodes, Map<String, String> transitions) {
        JSONArray nodeList = holder.getJSONArray("nodeList"), transList = holder.getJSONArray("transList");
        if (nodeList != null) for (Object value : nodeList) {
            JSONObject node = (JSONObject) value; node.put("nodeId", nodes.get(node.getString("nodeId")));
            node.put("flowCode", flow); node.put("flowVersion", 0);
        }
        if (transList != null) for (Object value : transList) {
            JSONObject trans = (JSONObject) value; trans.put("transId", transitions.get(trans.getString("transId")));
            for (String field : List.of("startNodeId", "endNodeId")) {
                String id = trans.getString(field);
                if (id != null && nodes.containsKey(id)) trans.put(field, nodes.get(id));
                // Start/end sentinels are part of the graph contract; unresolved stored values remain facts.
            }
            trans.put("flowCode", flow); trans.put("flowVersion", 0);
        }
    }

    private static void projectRelations(List<Row> rows, Map<String, TableStruct> drafts) {
        for (TableStruct draft : drafts.values()) {
            JSONObject orm = draft.getMetadataJson().getJSONObject("orm");
            JSONArray relations = orm == null ? null : orm.getJSONArray("relations");
            if (relations == null) continue;
            for (Object value : relations) {
                JSONObject relation = (JSONObject) value;
                TableStruct parent = drafts.get(relation.getString("parentTableId")), child = drafts.get(relation.getString("childTableId"));
                if (parent == null || child == null) throw ProjectRestoreDraftWriter.blocked("TABLE_SERVICE_UNPROVEN", null);
                relation.put("parentTableId", parent.getTableId()); relation.put("childTableId", child.getTableId());
                for (String field : List.of("relationId", "lastUpdator", "lastUpdateTime")) relation.remove(field);
            }
        }
        // Explicit archived relation rows remain read-only baselines. Design edges below carry their editable details.
        for (Row row : rows) if ("relation".equals(row.kind())
                && (!drafts.containsKey(row.body().getString("parentTableId")) || !drafts.containsKey(row.body().getString("childTableId"))))
            throw ProjectRestoreDraftWriter.blocked("TABLE_SERVICE_UNPROVEN", null);
    }

    private static void projectDesigns(ApplicationInfo application, List<Row> rows, Map<String, TableStruct> drafts,
                                       Map<String, TableStruct> metadataDrafts) {
        Set<String> represented = new HashSet<>();
        for (Row row : rows) if ("document".equals(row.kind())
                && ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(row.body().getString("docType"))) {
            JSONObject document = JSON.parseObject(row.body().getString("docContent"));
            if (document == null || !(document.get("tables") instanceof JSONArray sourceTables))
                throw ProjectRestoreDraftWriter.blocked("WORKSPACE_INVALID", null);
            JSONArray tables = new JSONArray(); Set<String> members = new HashSet<>();
            for (Object value : sourceTables) {
                JSONObject original = (JSONObject) value;
                String token = tableKey(original.getString("resourceId"), original.getString("tableName"));
                TableStruct draft = drafts.get(token); if (draft == null) continue;
                JSONObject member = ProjectMetadataDraftProjection.designTable(draft);
                if (original.getString("id") != null) member.put("id", original.getString("id"));
                tables.add(member); represented.add(token); members.add(member.getString("id"));
            }
            document.put("tables", tables); document.put("resources", resources(tables));
            document.put("type", "database-er-module-table-design"); document.put("format", "unified"); document.put("version", 2);
            JSONObject graph = document.getJSONObject("graph"); if (graph == null) graph = new JSONObject();
            JSONArray layouts = new JSONArray();
            if (graph.getJSONArray("tables") != null) for (Object value : graph.getJSONArray("tables")) {
                JSONObject layout = (JSONObject) value;
                if (!members.contains(layout.getString("id"))) continue;
                if (layout.getJSONObject("data") != null) layout.getJSONObject("data").remove("columns");
                layouts.add(layout);
            }
            // Keep editable relationship details without claiming current published/physical relation identity.
            graph.put("tables", layouts); graph.put("relations", designRelations(tables, rows, metadataDrafts)); document.remove("relations");
            document.put("graph", graph); row.body().put("docContent", document.toJSONString());
        }
        JSONArray remaining = new JSONArray();
        for (var entry : drafts.entrySet()) if (!represented.contains(entry.getKey())) remaining.add(ProjectMetadataDraftProjection.designTable(entry.getValue()));
        if (!remaining.isEmpty()) {
            String docId = UuidOpt.getUuidAsString22();
            JSONObject design = JSONObject.of("type", "database-er-module-table-design", "format", "unified", "version", 2,
                    "resources", resources(remaining), "tables", remaining, "graph", JSONObject.of("tables", new JSONArray(),
                            "relations", designRelations(remaining, rows, metadataDrafts)));
            rows.add(new Row("document", JSONObject.of("docId", docId), "CURRENT", null, "PROJECT",
                    JSONObject.of("docId", docId, "applicationId", application.getApplicationId(), "docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN,
                            "docName", "Released baseline", "docContent", design.toJSONString(), "deleted", false)));
            String nodeId = UuidOpt.getUuidAsString22();
            rows.add(new Row("file-node", JSONObject.of("id", nodeId), "CURRENT", null, "PROJECT",
                    JSONObject.of("id", nodeId, "type", "file", "name", "Released baseline-" + docId + ".db", "parentId", null,
                            "docType", "tableDesign", "remoteId", docId)));
        }
    }

    private static JSONArray designRelations(JSONArray tables, List<Row> rows, Map<String, TableStruct> metadataDrafts) {
        Map<String, String> members = new HashMap<>();
        for (Object value : tables) {
            JSONObject table = (JSONObject) value;
            members.put(table.getJSONObject("sources").getJSONObject("draft").getString("id"), table.getString("id"));
        }
        JSONArray result = new JSONArray();
        for (Row row : rows) if ("relation".equals(row.kind())) {
            JSONObject relation = row.body(); TableStruct parent = metadataDrafts.get(relation.getString("parentTableId")), child = metadataDrafts.get(relation.getString("childTableId"));
            String from = parent == null ? null : members.get(parent.getTableId()), to = child == null ? null : members.get(child.getTableId());
            if (from == null || to == null) continue;
            JSONObject data = new JSONObject();
            for (String field : List.of("relationName", "relationComment", "relationDetail")) if (relation.get(field) != null) data.put(field, relation.get(field));
            result.add(JSONObject.of("id", UuidOpt.getUuidAsString22(), "type", "relation", "source", from, "target", to, "data", data));
        }
        return result;
    }

    private static JSONArray resources(JSONArray tables) {
        Set<String> ids = new TreeSet<>(); for (Object value : tables) ids.add(((JSONObject) value).getString("resourceId"));
        JSONArray result = new JSONArray(); for (String id : ids) result.add(JSONObject.of("resourceId", id)); return result;
    }

    private static void alignWorkspace(List<Row> rows) {
        Set<String> active = new HashSet<>();
        for (Row row : rows) if (Set.of("page", "api", "flow", "document").contains(row.kind()))
            active.add(row.kind() + ":" + row.key().values().iterator().next());
        rows.removeIf(row -> "file-node".equals(row.kind()) && !active.contains(family(row.body().getString("docType")) + ":" + row.body().getString("remoteId")));
        JSONArray nodes = new JSONArray();
        for (Row row : rows) if (Set.of("directory", "file-node").contains(row.kind())) nodes.add(row.body());
        for (Row row : rows) if ("document".equals(row.kind()) && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(row.body().getString("docType"))) {
            JSONObject body = JSON.parseObject(row.body().getString("docContent"));
            JSONObject tree = body == null ? null : body.getJSONObject("fileTree");
            if (tree == null) throw ProjectRestoreDraftWriter.blocked("WORKSPACE_INVALID", null);
            tree.put("nodes", nodes); tree.put("tombstones", new JSONArray()); row.body().put("docContent", body.toJSONString());
        }
    }

    private static ProjectArchivePackage assemble(JSONObject original, List<Row> rows) {
        Map<String, byte[]> files = new LinkedHashMap<>(); JSONArray nodes = new JSONArray();
        for (Row row : rows) if (Set.of("directory", "file-node").contains(row.kind())) nodes.add(row.body());
        files.put(".locode/workspace-nodes.json", bodyBytes(nodes));
        JSONArray objects = new JSONArray(), included = new JSONArray(); Map<String, JSONObject> grouped = new LinkedHashMap<>();
        Map<String, JSONObject> dependencies = new TreeMap<>(); int index = 0;
        for (Row row : rows) {
            JSONObject key = row.objectKey(); String token = key.toJSONString();
            JSONObject object = grouped.get(token);
            if (object == null) {
                object = JSONObject.of("objectKey", key, "sourceKey", row.key(), "scope", row.scope(), "definitions", new JSONArray());
                grouped.put(token, object); objects.add(object); included.add(key);
            }
            String path; JSONObject location; JSONArray locations = new JSONArray();
            if (Set.of("directory", "file-node").contains(row.kind())) {
                path = ".locode/workspace-nodes.json"; int position = -1;
                for (int i = 0; i < nodes.size(); i++) if (row.key().getString("id").equals(nodes.getJSONObject(i).getString("id"))) position = i;
                location = JSONObject.of("path", path, "pointer", "/" + position, "role", "BODY");
            } else if ("ontology".equals(row.kind())) {
                path = ProjectArchiveLayout.systemPath(row.kind(), row.key(), row.state(), row.version());
                String dependencyPath = ProjectArchiveLayout.ontologyDependencyPath(row.key(), row.version());
                JSONObject info = new JSONObject(row.body()); Object evidence = info.remove("dependencyEvidence");
                files.put(path, bodyBytes(info)); files.put(dependencyPath, bodyBytes(evidence));
                location = JSONObject.of("path", path, "role", "BODY");
                locations.add(JSONObject.of("path", dependencyPath, "role", "DEPENDENCIES"));
            } else {
                path = "application".equals(row.kind()) ? ".locode/application.json"
                        : "document".equals(row.kind()) && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(row.body().getString("docType"))
                        ? ProjectArchiveIO.WORKSPACE_PATH : ".locode/restore/" + (++index) + ".json";
                JSONObject body = "document".equals(row.kind()) ? ProjectDocumentArchiveFormat.toArchive(row.body()) : row.body();
                files.put(path, bodyBytes(body)); location = JSONObject.of("path", path, "role", "BODY");
            }
            locations.add(0, location);
            object.getJSONArray("definitions").add(JSONObject.of("state", row.state(), "version", row.version(), "locations", locations));
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(new SnapshotDefinition(row.kind(), row.key(), row.state(), row.version(), null, row.scope(), row.body()))) {
                JSONObject edge = JSONObject.of("fromObjectKey", key, "toObjectKey", reference.objectKey(), "referencePath", reference.path(),
                        "dependencyType", reference.dependencyType(), "required", reference.required());
                dependencies.put(edge.toJSONString(), edge);
            }
        }
        JSONObject manifest = JSON.parseObject(original.toJSONString()); manifest.put("snapshotType", "DRAFT");
        manifest.put("objects", objects); manifest.put("dependencies", new JSONArray(dependencies.values()));
        manifest.put("selection", JSONObject.of("mode", "ALL", "requestedNodeIds", new JSONArray(), "requestedObjectKeys", new JSONArray(), "requiredObjectKeys", new JSONArray(), "contextNodeIds", new JSONArray()));
        // Preserve source exclusions as evidence; projection does not refill absent released definitions from live DB.
        manifest.put("coverage", JSONObject.of("included", included, "excluded", original.getJSONObject("coverage").getJSONArray("excluded"), "diagnostics", original.getJSONObject("coverage").getJSONArray("diagnostics")));
        JSONArray inventory = new JSONArray();
        for (String path : files.keySet()) inventory.add(JSONObject.of("path", path, "bytes", files.get(path).length, "mediaType", "JSON", "sha256", ProjectArchiveSupport.sha256(files.get(path))));
        manifest.put("files", inventory);
        return ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
    }

    private static void scope(ApplicationInfo app, ProjectArchivePackage archive, String type) {
        ProjectArchiveIO.validate(archive); JSONObject manifest = archive.manifest();
        if (!"FULL".equals(manifest.getString("packageScope")) || !type.equals(manifest.getString("snapshotType"))
                || !Objects.equals(app.getApplicationId(), manifest.getString("sourceApplicationId"))
                || !Objects.equals(app.getTopUnit(), manifest.getString("sourceTopUnit"))
                || !Objects.equals(app.getProjectIdentity(), manifest.getString("sourceProjectIdentity")))
            throw ProjectRestoreDraftWriter.blocked("SAME_PROJECT_FULL_DRAFT_REQUIRED", null);
    }
    private static String tableKey(String service, String name) { return service + "\u0000" + (name == null ? "" : name.trim().toUpperCase(Locale.ROOT)); }
    private static byte[] bodyBytes(Object body) { return JSON.toJSONString(body, JSONWriter.Feature.PrettyFormat, JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8); }
    private static long number(String value) { try { return Long.parseLong(value); } catch (RuntimeException ignored) { return -1; } }
    private static String family(String type) { return Set.of("page", "mobile", "react-page").contains(String.valueOf(type)) ? "page" : Set.of("api", "flow").contains(String.valueOf(type)) ? type : "document"; }
}
