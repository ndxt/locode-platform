package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ProjectImportMappingManager;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.service.ProjectImportMappingManager.MappingWrite;
import net.locode.platform.application.service.ProjectImportMappingManager.ResolvedMapping;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.utils.TableStructureState;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** Prepares each source ER as an ordinary mapped file; databases never select or merge file identities. */
@Component
public class ProjectImportErPreparationManager {
    @Autowired private ProjectImportIdentityResolver identities;
    @Autowired private ProjectImportNativeTargetLoader targets;
    @Autowired private ProjectImportMappingManager mappings;
    @Autowired private ProjectImportDraftWriter writer;
    @Autowired private WorkspaceSyncManager workspace;
    @Autowired private ProjectWriteGateManager gate;

    public JSONObject plan(ApplicationInfo app, ProjectArchivePackage archive, JSONArray tables,
                           Map<String, String> databases, JSONArray skipped, String targetDirectory) {
        Set<TypedKey> skippedKeys = new HashSet<>(); Set<String> skippedTables = new HashSet<>();
        for (Object value : archive.manifest().getJSONArray("objects")) { JSONObject row = (JSONObject) value;
            if (skipped.contains(row.getJSONObject("objectKey"))) {
                TypedKey key = TypedKey.of(row.getJSONObject("objectKey").getString("kind"), row.getJSONObject("sourceKey")); skippedKeys.add(key);
                if ("table".equals(key.kind())) skippedTables.add(key.key().getString("tableId"));
            }
        }
        Map<TypedKey, List<ProjectImportDefinition>> source = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(archive)) {
            String kind = row.objectKey().getString("kind");
            if (!Set.of("document", "directory", "file-node", "module").contains(kind)) continue;
            ProjectImportDefinition definition = ProjectImportDefinition.of(kind, row.sourceKey(), row.state(), row.version(), row.scope(), row.fileType(), row.body());
            source.computeIfAbsent(definition.sourceKey(), ignored -> new ArrayList<>()).add(definition);
        }
        Map<TypedKey, JSONObject> needed = new LinkedHashMap<>();
        Map<String, TypedKey> sourceNodes = new HashMap<>();
        for (var entry : source.entrySet()) if ("file-node".equals(entry.getKey().kind())) {
            JSONObject body = entry.getValue().get(0).body();
            if ("db".equals(body.getString("fileType")) && sourceNodes.putIfAbsent(body.getString("remoteId"), entry.getKey()) != null) throw invalid();
        }
        for (var entry : source.entrySet()) {
            JSONObject body = entry.getValue().get(0).body();
            if (!"document".equals(entry.getKey().kind()) || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(body.getString("docType"))) continue;
            TypedKey linkedNode = sourceNodes.get(entry.getKey().key().getString("docId"));
            if (skippedKeys.contains(entry.getKey()) || linkedNode != null && skippedKeys.contains(linkedNode)) continue;
            needed.put(entry.getKey(), body);
            String module = body.getString("moduleId");
            if (module != null && !module.isBlank() && !archive.manifest().getString("sourceApplicationId").equals(module))
                ancestors(TypedKey.of("module", JSONObject.of("moduleId", module)), source, needed, new HashSet<>(), archive.manifest().getString("sourceApplicationId"));
            TypedKey node = sourceNodes.get(entry.getKey().key().getString("docId"));
            if (node != null) {
                JSONObject nodeBody = source.get(node).get(0).body(); needed.put(node, nodeBody);
                if (nodeBody.getString("parentId") != null) ancestors(TypedKey.of("directory", JSONObject.of("id", nodeBody.getString("parentId"))), source, needed, new HashSet<>(), null);
            }
        }
        JSONArray skippedDependencies = new JSONArray();
        for (TypedKey key : needed.keySet()) if (skippedKeys.contains(key)) skippedDependencies.add(JSONObject.of("severity", "ERROR",
                "code", "import.session.skipped_file_context", "sourceKey", key(key), "message", I18nSupport.getMessage("error.project_import_session.skipped_file_context"),
                "resolutionActions", List.of("include-file-context", "skip-dependent-er-file", "abandon")));
        if (!skippedDependencies.isEmpty()) return JSONObject.of("identities", new JSONArray(), "documents", new JSONArray(), "diagnostics", skippedDependencies);
        Map<TypedKey, ResolvedMapping> prior = new HashMap<>();
        mappings.resolveMappings(app.getApplicationId(), app.getProjectIdentity(), archive.manifest().getString("sourceProjectIdentity"),
                needed.keySet().stream().map(TypedKey::projectMappingKey).toList(), targets)
                .forEach(row -> prior.put(new TypedKey(row.sourceKey().kind(), row.sourceKey().keyJson()), row));
        Map<TypedKey, TypedKey> mapped = new LinkedHashMap<>(); JSONArray facts = new JSONArray();
        for (TypedKey key : needed.keySet().stream().sorted(Comparator.comparing(TypedKey::kind).thenComparing(TypedKey::keyJson)).toList()) {
            var identity = identities.resolve(app, key, source.get(key), prior.get(key), null); if (identity.target() == null) throw invalid();
            mapped.put(key, identity.target());
            var actual = targets.loadNativeTargets(app, List.of(identity.target())).get(identity.target());
            if (actual == null || !actual.authorized() || !actual.keyCapacityVerified()) throw invalid();
            JSONObject row = JSONObject.of("source", key(key), "target", key(identity.target()), "sourceBody", needed.get(key),
                    "sourceDigest", ProjectImportNativeTargetLoader.sourceDefinitionDigest(source.get(key)), "expectedTargetDigest", actual.contentDigest(),
                    "expectedExisting", actual.existing(), "expectedDeleted", actual.deleted(),
                    "priorMapping", prior.get(key) == null ? null : JSON.toJSON(prior.get(key).mapping()),
                    "sourceId", identity.sourceIdentity() == null ? null : identity.sourceIdentity().sourceId(),
                    "finalize", "module".equals(key.kind()) && !"C".equals(needed.get(key).getString("moduleType")));
            facts.add(row);
        }
        JSONArray documents = new JSONArray(); Set<String> represented = new HashSet<>();
        for (var entry : needed.entrySet()) {
            if (!"document".equals(entry.getKey().kind())) continue;
            JSONObject sourceBody = entry.getValue(), content = JSON.parseObject(sourceBody.getString("docContent"));
            JSONObject projected = project(content, tables, databases, skippedTables); String sourceDoc = entry.getKey().key().getString("docId");
            String module = sourceBody.getString("moduleId");
            String targetModule = module == null || module.isBlank() ? null : archive.manifest().getString("sourceApplicationId").equals(module)
                    ? app.getApplicationId() : mapped.get(TypedKey.of("module", JSONObject.of("moduleId", module))).key().getString("moduleId");
            TypedKey node = sourceNodes.get(sourceDoc); JSONObject nodeBody = node == null ? null : needed.get(node);
            String parent = nodeBody == null ? targetDirectory : parent(nodeBody.getString("parentId"), mapped, targetDirectory);
            String docId = mapped.get(entry.getKey()).key().getString("docId");
            var actualDocument = targets.loadNativeTargets(app, List.of(mapped.get(entry.getKey()))).get(mapped.get(entry.getKey()));
            if (node != null) {
                var actualNode = targets.loadNativeTargets(app, List.of(mapped.get(node))).get(mapped.get(node));
                if (actualNode != null && actualNode.existing() && (actualNode.definitions().size() != 1
                        || !"db".equals(actualNode.definitions().get(0).body().getString("fileType"))
                        || !docId.equals(actualNode.definitions().get(0).body().getString("remoteId")))) throw invalid();
            }
            documents.add(JSONObject.of("sourceDocId", sourceDoc, "docId", docId, "moduleId", targetModule,
                    "docName", nodeBody == null ? sourceBody.getString("docName") : nodeBody.getString("name"), "parentId", parent,
                    "sourceNodeId", node == null ? null : node.key().getString("id"), "nodeId", node == null ? docId : mapped.get(node).key().getString("id"),
                    "expectedDocumentDigest", actualDocument.contentDigest(), "restoring", actualDocument.deleted(), "content", projected));
            JSONArray members = content.getJSONArray("tables");
            if (members != null) for (Object item : members) { JSONObject sources = ((JSONObject) item).getJSONObject("sources");
                if (sources != null && sources.getJSONObject("metadata") != null) represented.add(sources.getJSONObject("metadata").getString("id")); }
        }
        // API-only metadata still needs a real editable design for normal publication, without claiming a source file identity.
        Map<String, JSONObject> supplemental = new TreeMap<>();
        for (Object value : tables) { JSONObject table = (JSONObject) value; if (represented.contains(table.getString("sourceTableId"))) continue;
            JSONObject document = supplemental.computeIfAbsent(table.getString("targetServiceId"), service -> JSONObject.of("sourceDocId", null,
                    "docId", UuidOpt.getUuidAsString22(), "moduleId", null, "docName", service, "parentId", targetDirectory,
                    "content", emptyContent(), "nodeId", null));
            document.put("nodeId", document.getString("docId")); JSONObject content = document.getJSONObject("content");
            String memberId = table.getString("targetDraftId");
            if (content.getJSONArray("tables").stream().noneMatch(item -> memberId.equals(((JSONObject) item).getString("id")))) {
                JSONObject member = ProjectMetadataDraftProjection.designTable(table.getJSONObject("draft").toJavaObject(TableStruct.class));
                content.getJSONArray("tables").add(member); addResource(content, table.getString("targetServiceId"));
                content.getJSONObject("graph").getJSONArray("tableIds").add(memberId);
                content.getJSONObject("graph").getJSONArray("tables").add(JSONObject.of("id", memberId, "resourceId", table.getString("targetServiceId"), "tableName", table.getString("tableName")));
            }
        }
        documents.addAll(supplemental.values());
        for (Object value : facts) { JSONObject row = (JSONObject) value; TypedKey key = readKey(row.getJSONObject("source"));
            JSONObject body = row.getJSONObject("sourceBody");
            if ("module".equals(key.kind())) { String pre = body.getString("preModuleId");
                row.put("targetParentId", pre == null || pre.isBlank() || archive.manifest().getString("sourceApplicationId").equals(pre) ? app.getApplicationId()
                        : mapped.get(TypedKey.of("module", JSONObject.of("moduleId", pre))).key().getString("moduleId")); }
            else if ("directory".equals(key.kind())) row.put("targetParentId", parent(body.getString("parentId"), mapped, targetDirectory));
        }
        JSONArray diagnostics = nameConflicts(app, facts, documents);
        if (diagnostics.isEmpty()) {
            List<JSONObject> proposed = new ArrayList<>();
            for (Object value : facts) { JSONObject row = (JSONObject) value;
                if ("directory".equals(row.getJSONObject("target").getString("kind"))) proposed.add(directoryNode(row, node(app, readKey(row.getJSONObject("target")).key().getString("id"))));
            }
            for (Object value : documents) { JSONObject row = (JSONObject) value;
                proposed.add(JSONObject.of("id", row.getString("nodeId"), "type", "file", "fileType", "db", "docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN,
                        "remoteId", row.getString("docId"), "name", row.getString("docName"), "parentId", row.getString("parentId"), "createdAt", 1L, "updatedAt", 1L));
            }
            try { workspace.validateImportNodes(app.getApplicationId(), proposed); }
            catch (ObjectException invalidTree) { diagnostics.add(JSONObject.of("severity", "ERROR", "code", "import.session.workspace_invalid",
                    "message", I18nSupport.getMessage("error.project_import_session.workspace_invalid"), "detail", invalidTree.getMessage(),
                    "sourceDocumentIds", documents.stream().map(value -> ((JSONObject) value).getString("sourceDocId")).filter(Objects::nonNull).toList(),
                    "resolutionActions", List.of("change-target-directory", "repair-source-file-tree", "skip-dependent-er-file", "abandon"))); }
        }
        return JSONObject.of("identities", facts, "documents", documents, "diagnostics", diagnostics);
    }

    public JSONArray apply(ApplicationInfo app, JSONObject plan, String sourceIdentity, String operationId, UserInfo user) {
        gate.requireScope(app.getApplicationId(), ProjectWriteGateManager.WriteMode.CONTENT);
        JSONArray identities = plan.getJSONArray("identities"), documents = plan.getJSONArray("documents");
        List<TypedKey> targetKeys = identities.stream().map(value -> readKey(((JSONObject) value).getJSONObject("target"))).toList();
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> current = targets.loadNativeTargets(app, targetKeys, true);
        for (Object value : identities) { JSONObject row = (JSONObject) value; var actual = current.get(readKey(row.getJSONObject("target")));
            if (actual == null || !actual.authorized() || !actual.keyCapacityVerified() || actual.existing() != row.getBooleanValue("expectedExisting")
                    || actual.deleted() != row.getBooleanValue("expectedDeleted") || !Objects.equals(actual.contentDigest(), row.getString("expectedTargetDigest"))) throw invalid(); }
        Set<String> completedModules = new HashSet<>();
        for (Object value : identities) if ("module".equals(((JSONObject) value).getJSONObject("source").getString("kind")))
            prepareModule(app, (JSONObject) value, identities, completedModules, new HashSet<>(), user);
        List<JSONObject> directories = identities.stream().map(value -> (JSONObject) value).filter(row -> "directory".equals(row.getJSONObject("source").getString("kind"))).toList();
        Set<String> completedDirectories = new HashSet<>();
        for (JSONObject row : directories) prepareDirectory(app, row, directories, completedDirectories, new HashSet<>(), operationId, user);
        int index = 0;
        for (Object value : documents) {
            JSONObject document = (JSONObject) value; String docId = document.getString("docId"), nodeId = document.getString("nodeId");
            JSONObject body = JSONObject.of("docId", docId, "applicationId", app.getApplicationId(), "moduleId", document.getString("moduleId"),
                    "docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN, "docName", document.getString("docName"), "docContent", document.getJSONObject("content").toJSONString());
            writer.prepareDocument(app, body, user);
            JSONObject old = node(app, nodeId); JSONObject node = old == null ? new JSONObject() : copy(old);
            node.put("id", nodeId); node.put("type", "file"); node.put("fileType", "db"); node.put("docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
            node.put("remoteId", docId); node.put("name", document.getString("docName")); node.put("parentId", document.getString("parentId"));
            node.putIfAbsent("createdAt", System.currentTimeMillis()); node.put("updatedAt", System.currentTimeMillis());
            node.remove("deletedAt"); node.remove("deletedBy"); node.remove("path");
            commitNode(app, node, operationId + ":file:" + index++, user);
        }
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> written = targets.loadNativeTargets(app, targetKeys, true);
        JSONArray bindings = new JSONArray(); List<MappingWrite> writes = new ArrayList<>();
        for (Object value : identities) {
            JSONObject row = (JSONObject) value; TypedKey source = readKey(row.getJSONObject("source")), target = readKey(row.getJSONObject("target"));
            var actual = written.get(target); if (actual == null || !actual.authorized() || !actual.existing() || actual.deleted() || actual.contentDigest() == null) throw invalid();
            bindings.add(JSONObject.of("source", row.get("source"), "target", row.get("target"), "targetDigest", actual.contentDigest(), "finalize", row.getBooleanValue("finalize")));
            if ("module".equals(source.kind()) && "C".equals(row.getJSONObject("sourceBody").getString("moduleType"))) continue;
            ApplicationImportMapping prior = row.getJSONObject("priorMapping") == null ? null : row.getJSONObject("priorMapping").toJavaObject(ApplicationImportMapping.class);
            writes.add(new MappingWrite(source.projectMappingKey(), target.projectMappingKey(), prior == null ? row.getBooleanValue("expectedExisting") ? "BOUND" : "CREATED" : prior.getMappingMode(),
                    row.getString("sourceDigest"), actual.contentDigest(), prior == null ? null : ExpectedMapping.of(prior), true, row.getString("sourceId")));
        }
        if (!writes.isEmpty()) mappings.recordMappings(app.getApplicationId(), app.getProjectIdentity(), sourceIdentity, operationId, writes, targets);
        return bindings;
    }

    private void prepareModule(ApplicationInfo app, JSONObject row, JSONArray all, Set<String> done, Set<String> visiting, UserInfo user) {
        TypedKey target = readKey(row.getJSONObject("target")); String id = target.key().getString("moduleId"); if (done.contains(id)) return;
        if (!visiting.add(id)) throw invalid(); String parent = row.getString("targetParentId");
        for (Object value : all) { JSONObject candidate = (JSONObject) value;
            if ("module".equals(candidate.getJSONObject("target").getString("kind")) && Objects.equals(parent, candidate.getJSONObject("target").getJSONObject("key").getString("moduleId")))
                prepareModule(app, candidate, all, done, visiting, user); }
        writer.prepareModule(app, row.getJSONObject("sourceBody"), target, parent, user); visiting.remove(id); done.add(id);
    }

    private void prepareDirectory(ApplicationInfo app, JSONObject row, List<JSONObject> all, Set<String> done, Set<String> visiting, String operation, UserInfo user) {
        String id = readKey(row.getJSONObject("target")).key().getString("id"); if (done.contains(id)) return;
        if (!visiting.add(id)) throw invalid(); String parent = row.getString("targetParentId");
        for (JSONObject candidate : all) if (Objects.equals(parent, readKey(candidate.getJSONObject("target")).key().getString("id"))) prepareDirectory(app, candidate, all, done, visiting, operation, user);
        JSONObject incoming = directoryNode(row, node(app, id));
        commitNode(app, incoming, operation + ":directory:" + id, user);
        visiting.remove(id); done.add(id);
    }

    private static JSONObject directoryNode(JSONObject row, JSONObject old) {
        JSONObject incoming = copy(row.getJSONObject("sourceBody"));
        incoming.put("id", readKey(row.getJSONObject("target")).key().getString("id")); incoming.put("parentId", row.getString("targetParentId"));
        for (String field : List.of("nodeRevision", "contentRevision", "archiveSources", "deletedAt", "deletedBy", "path")) incoming.remove(field);
        incoming.put("createdAt", old == null ? System.currentTimeMillis() : old.get("createdAt")); incoming.put("updatedAt", System.currentTimeMillis()); return incoming;
    }

    private void commitNode(ApplicationInfo app, JSONObject node, String operation, UserInfo user) {
        JSONObject snapshot = workspace.getSnapshot(app.getApplicationId()); WorkspaceSyncOperation change = new WorkspaceSyncOperation();
        if ("file".equals(node.getString("type"))) node.put("contentRevision", Long.toString(Math.addExact(Long.parseLong(snapshot.getJSONObject("workspaceSync").getString("revision")), 1)));
        change.setKind("metadata"); change.setNodeId(node.getString("id")); change.setNode(node);
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand(); String id = UUID.nameUUIDFromBytes(operation.getBytes(StandardCharsets.UTF_8)).toString();
        command.setOperationId(id); command.setTransactionId(id); command.setClientId("server"); command.setExpectedGeneration(gate.scopeGeneration(app.getApplicationId()));
        command.setBaseRevision(snapshot.getJSONObject("workspaceSync").getString("revision")); command.setOperations(List.of(change)); workspace.commit(app.getApplicationId(), command, user);
    }

    private JSONObject node(ApplicationInfo app, String id) {
        JSONObject tree = workspace.getSnapshot(app.getApplicationId()).getJSONObject("fileTree"); if (tree == null) return null;
        for (String list : List.of("nodes", "tombstones")) { JSONArray values = tree.getJSONArray(list); if (values != null) for (Object value : values) {
            JSONObject node = (JSONObject) value; if (id.equals(node.getString("id"))) return copy(node); } }
        return null;
    }

    private JSONArray nameConflicts(ApplicationInfo app, JSONArray identities, JSONArray documents) {
        JSONObject tree = workspace.getSnapshot(app.getApplicationId()).getJSONObject("fileTree"); JSONArray existing = tree == null ? null : tree.getJSONArray("nodes");
        Map<String, JSONObject> occupied = new HashMap<>(); Set<String> replacing = new HashSet<>(); JSONArray proposed = new JSONArray(), diagnostics = new JSONArray();
        for (Object value : identities) { JSONObject row = (JSONObject) value;
            if (!"directory".equals(row.getJSONObject("target").getString("kind"))) continue;
            String id = row.getJSONObject("target").getJSONObject("key").getString("id"); replacing.add(id);
            proposed.add(JSONObject.of("id", id, "type", "directory", "name", row.getJSONObject("sourceBody").getString("name"), "parentId", row.getString("targetParentId")));
        }
        for (Object value : documents) { JSONObject row = (JSONObject) value; replacing.add(row.getString("nodeId"));
            proposed.add(JSONObject.of("id", row.getString("nodeId"), "sourceDocId", row.getString("sourceDocId"), "type", "file", "fileType", "db", "name", row.getString("docName"), "parentId", row.getString("parentId")));
        }
        if (existing != null) for (Object value : existing) { JSONObject row = (JSONObject) value; if (!replacing.contains(row.getString("id"))) occupied.put(nameKey(row), row); }
        for (Object value : proposed) { JSONObject row = (JSONObject) value, conflict = occupied.putIfAbsent(nameKey(row), row);
            if (conflict != null && !Objects.equals(conflict.getString("id"), row.getString("id"))) diagnostics.add(JSONObject.of("severity", "ERROR", "code", "import.session.file_name_conflict",
                    "sourceDocId", row.getString("sourceDocId"), "targetNodeId", row.getString("id"), "conflictingNodeId", conflict.getString("id"), "fileName", row.getString("name"),
                    "targetDirectoryId", row.getString("parentId"), "message", I18nSupport.getMessage("error.project_import_session.file_name_conflict"),
                    "resolutionActions", List.of("rename-source-file", "change-target-directory", "abandon")));
        }
        return diagnostics;
    }
    private static String nameKey(JSONObject node) {
        return Objects.toString(node.getString("parentId"), "") + "\n" + WorkspaceFilePaths.segment(node.getString("type"), node.getString("fileType"), node.getString("name")).toLowerCase(Locale.ROOT);
    }

    private static void ancestors(TypedKey key, Map<TypedKey, List<ProjectImportDefinition>> source, Map<TypedKey, JSONObject> needed, Set<TypedKey> visiting, String root) {
        if (needed.containsKey(key)) return; if (!visiting.add(key) || !source.containsKey(key)) throw invalid();
        JSONObject body = source.get(key).get(0).body(); String field = "module".equals(key.kind()) ? "preModuleId" : "parentId", parent = body.getString(field);
        if (parent != null && !parent.isBlank() && !Objects.equals(root, parent)) ancestors(TypedKey.of(key.kind(), JSONObject.of("module".equals(key.kind()) ? "moduleId" : "id", parent)), source, needed, visiting, root);
        needed.put(key, body); visiting.remove(key);
    }

    static JSONObject project(JSONObject source, JSONArray plans, Map<String, String> databases, Set<String> skippedTables) {
        if (source == null || source.getJSONArray("tables") == null || source.getJSONObject("graph") == null) throw invalid();
        JSONObject result = copy(source); JSONArray converted = new JSONArray(); Map<String, JSONObject> bySource = new HashMap<>();
        for (Object value : plans) bySource.put(((JSONObject) value).getString("sourceTableId"), (JSONObject) value);
        Map<String, JSONObject> members = new TreeMap<>(); Map<String, String> aliases = new HashMap<>();
        for (Object value : source.getJSONArray("tables")) {
            JSONObject original = (JSONObject) value, layers = original.getJSONObject("sources"), metadata = layers == null ? null : layers.getJSONObject("metadata");
            JSONObject plan = metadata == null ? null : bySource.get(metadata.getString("id"));
            if (plan == null && metadata != null && skippedTables.contains(metadata.getString("id"))) continue;
            if (plan == null) throw invalid();
            String target = plan.getString("targetServiceId") + "\n" + plan.getString("tableName"), id = original.getString("id");
            JSONObject chosen = members.get(target); boolean preferred = metadata.getString("id").equals(plan.getString("chosenSourceTableId"));
            if (chosen == null || preferred) { JSONObject member = copy(original), projected = ProjectMetadataDraftProjection.designTable(plan.getJSONObject("draft").toJavaObject(TableStruct.class));
                member.put("resourceId", plan.getString("targetServiceId")); member.put("tableName", plan.getString("tableName")); member.put("sources", projected.get("sources"));
                member.put("chosenSource", preferred); members.put(target, member); }
        }
        for (Object value : source.getJSONArray("tables")) { JSONObject original = (JSONObject) value, metadata = original.getJSONObject("sources").getJSONObject("metadata"), plan = bySource.get(metadata.getString("id"));
            if (plan == null && skippedTables.contains(metadata.getString("id"))) continue;
            aliases.put(original.getString("id"), members.get(plan.getString("targetServiceId") + "\n" + plan.getString("tableName")).getString("id")); }
        for (JSONObject member : members.values()) { member.remove("chosenSource"); converted.add(member); }
        result.put("tables", converted); result.put("resources", new JSONArray());
        if (source.getJSONArray("resources") != null) for (Object value : source.getJSONArray("resources")) {
            JSONObject resource = copy((JSONObject) value); String target = databases.get(resource.getString("resourceId")); if (target == null) throw invalid();
            if (result.getJSONArray("resources").stream().noneMatch(item -> target.equals(((JSONObject) item).getString("resourceId")))) {
                resource.put("resourceId", target); result.getJSONArray("resources").add(resource);
            }
        }
        for (Object value : converted) addResource(result, ((JSONObject) value).getString("resourceId"));
        JSONObject graph = result.getJSONObject("graph"); JSONArray positions = new JSONArray(); Set<String> positioned = new HashSet<>();
        if (graph.getJSONArray("tables") != null) for (Object value : graph.getJSONArray("tables")) { JSONObject position = copy((JSONObject) value); String id = aliases.get(position.getString("id"));
            if (id != null && positioned.add(id)) { position.put("id", id); positions.add(position); } }
        graph.put("tables", positions); graph.put("tableIds", new JSONArray(converted.stream().map(value -> ((JSONObject) value).getString("id")).toList()));
        if (graph.getJSONArray("relations") != null) graph.getJSONArray("relations").removeIf(value -> !aliases.containsKey(((JSONObject) value).getString("source")) || !aliases.containsKey(((JSONObject) value).getString("target")));
        if (graph.getJSONArray("relations") != null) for (Object value : graph.getJSONArray("relations")) { JSONObject relation = (JSONObject) value;
            for (String field : List.of("source", "target")) if (aliases.containsKey(relation.getString(field))) relation.put(field, aliases.get(relation.getString(field))); }
        return result;
    }

    private static JSONObject emptyContent() { return JSONObject.of("type", "database-er-module-table-design", "version", 2, "format", "unified", "resources", new JSONArray(), "tables", new JSONArray(), "graph", JSONObject.of("tables", new JSONArray(), "tableIds", new JSONArray(), "relations", new JSONArray(), "groups", new JSONArray())); }
    private static void addResource(JSONObject content, String service) { if (content.getJSONArray("resources").stream().noneMatch(value -> service.equals(((JSONObject) value).getString("resourceId")))) content.getJSONArray("resources").add(JSONObject.of("resourceId", service, "resourceName", service)); }
    private static String parent(String id, Map<TypedKey, TypedKey> mapped, String fallback) { if (id == null || id.isBlank()) return fallback; TypedKey key = mapped.get(TypedKey.of("directory", JSONObject.of("id", id))); if (key == null) throw invalid(); return key.key().getString("id"); }
    private static JSONObject key(TypedKey value) { return JSONObject.of("kind", value.kind(), "key", value.key()); }
    private static TypedKey readKey(JSONObject value) { return TypedKey.of(value.getString("kind"), value.getJSONObject("key")); }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(value.toJSONString()); }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_session.design_target")); }
}
