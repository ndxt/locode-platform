package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** 平台库一致性采集→不可变manifest2；仅初始化空来源ID，不连接业务库或执行网络Git操作。 */
@Service("projectSnapshotManager")
public class ProjectSnapshotManagerImpl implements ProjectSnapshotManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ProjectSnapshotDatabaseLoader loader;
    @Autowired private ProjectStaticAssets staticAssets;
    @Autowired private ProjectWriteGateManager writeGate;

    @Override
    @Transactional(isolation = Isolation.REPEATABLE_READ, propagation = Propagation.REQUIRES_NEW)
    public ProjectArchivePackage capture(String applicationId, ProjectSnapshotRequest request, UserInfo user) {
        ApplicationInfo application = applicationInfoDao.getApplicationForUpdate(applicationId);
        return capture(application, request, user, true);
    }

    @Override
    @Transactional(isolation = Isolation.REPEATABLE_READ, propagation = Propagation.REQUIRES_NEW)
    public ProjectArchivePackage captureForObjectCommit(String applicationId, UserInfo user) {
        return capture(applicationInfoDao.getApplicationForUpdate(applicationId), fullDraft(), user, false);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public ProjectArchivePackage captureInVersionTransaction(String applicationId, UserInfo user) {
        writeGate.requireScope(applicationId, ProjectWriteGateManager.WriteMode.VERSION);
        ApplicationInfo application = applicationInfoDao.getApplicationForUpdate(applicationId);
        JSONObject state = writeGate.projectState(applicationId);
        if (application != null) {
            // JDBC DAO returns a detached PO. The gate persists these projected counters when
            // its mutation completes; setting this capture context does not update the row.
            application.setProjectRevision(Long.valueOf(state.getString("projectRevision")));
            application.setGeneration(Long.valueOf(state.getString("generation")));
        }
        return capture(application, fullDraft(), user, true);
    }

    private static ProjectSnapshotRequest fullDraft() {
        return new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
    }

    private ProjectArchivePackage capture(ApplicationInfo application, ProjectSnapshotRequest request, UserInfo user,
                                          boolean includeStatic) {
        if (application == null || user == null) throw invalid("application_unavailable");
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), application.getApplicationId(), user.getUserCode());
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())) throw invalid("application_unavailable");
        if (application.getProjectIdentity() == null || !application.getProjectIdentity().matches("[A-Za-z0-9_-]{22}")
                || application.getProjectRevision() == null || application.getProjectRevision() < 0) throw invalid("migration_required");
        if (request == null) throw invalid("invalid_selection");
        LoadedProject loaded = loader.load(application, request.snapshotType());
        Map<String, byte[]> staticFiles = includeStatic ? staticAssets.capture(application, user) : Map.of();
        return assemble(loaded, request, user.getUserCode(), false, null, staticFiles);
    }

    @Override
    public ProjectArchivePackage selectArchive(ProjectArchivePackage source, ProjectSnapshotRequest selection, String userCode) {
        if (source == null || selection == null) throw invalid("invalid_selection");
        // 原生BODY只解码一次用于选取与依赖预检，不经过编辑器文件格式转换。
        List<ProjectArchiveIO.DecodedDefinition> decoded = ProjectArchiveIO.decodeDefinitions(source);
        JSONObject sourceManifest = source.manifest();
        if (!selection.snapshotType().archiveType().equals(sourceManifest.getString("snapshotType"))) throw invalid("invalid_selection");
        if (selection.mode() == ProjectSnapshotRequest.SelectionMode.ALL) return source;
        List<SnapshotDefinition> definitions = new ArrayList<>();
        for (ProjectArchiveIO.DecodedDefinition definition : decoded) {
            String kind = definition.objectKey().getString("kind");
            if (Set.of("directory", "file-node").contains(kind)) continue;
            definitions.add(new SnapshotDefinition(kind, definition.sourceKey(), definition.state(), definition.version(), null, definition.scope(), definition.body()));
        }
        Map<String, byte[]> sourceFiles = source.files();
        JSONObject context = JSON.parseObject(sourceFiles.get(".locode/application.json"));
        JSONArray nativeNodes = ProjectArchiveIO.workspaceNodes(source);
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(sourceManifest.getString("sourceApplicationId")); application.setTopUnit(sourceManifest.getString("sourceTopUnit"));
        application.setProjectIdentity(sourceManifest.getString("sourceProjectIdentity")); application.setProjectRevision(Long.valueOf(sourceManifest.getString("captureRevision")));
        LoadedProject loaded = new LoadedProject(application, JSONObject.of("nodes", nativeNodes), definitions,
                sourceManifest.getJSONObject("coverage").getJSONArray("diagnostics"));
        Map<String, byte[]> staticFiles = new LinkedHashMap<>();
        sourceFiles.forEach((path, bytes) -> {
            if (ProjectArchiveLayout.isStaticFile(path)) staticFiles.put(path, bytes);
        });
        ProjectArchivePackage selected = assemble(loaded, selection, userCode, true, context, staticFiles);
        JSONObject manifest = selected.manifest();
        manifest.put("createdAt", sourceManifest.get("createdAt")); manifest.put("createdBy", sourceManifest.get("createdBy"));
        JSONArray excluded = manifest.getJSONObject("coverage").getJSONArray("excluded");
        Set<String> identities = new HashSet<>();
        for (Object value : manifest.getJSONArray("objects")) identities.add(keyToken(((JSONObject) value).getJSONObject("objectKey")));
        for (Object value : excluded) identities.add(keyToken(((JSONObject) value).getJSONObject("objectKey")));
        for (Object value : sourceManifest.getJSONObject("coverage").getJSONArray("excluded"))
            if (identities.add(keyToken(((JSONObject) value).getJSONObject("objectKey")))) excluded.add(value);
        manifest.put("contentDigest", ProjectArchiveSupport.contentDigest(manifest));
        ProjectArchivePackage result = new ProjectArchivePackage(manifest, selected.files());
        ProjectArchiveIO.validate(result);
        return result;
    }

    /** 同一采集与选择实现供真实loader和有明确领域数据的fixtures测试使用。 */
    ProjectArchivePackage assemble(LoadedProject loaded, ProjectSnapshotRequest request, String userCode) {
        return assemble(loaded, request, userCode, false, null, Map.of());
    }

    private ProjectArchivePackage assemble(LoadedProject loaded, ProjectSnapshotRequest request, String userCode,
                                           boolean retainFrozenDefinitions, JSONObject applicationDescription,
                                           Map<String, byte[]> staticFiles) {
        JSONArray diagnostics = JSON.parseArray(loaded.diagnostics().toJSONString());
        Map<String, List<SnapshotDefinition>> candidates = new TreeMap<>();
        Map<String, String> ontologyModules = new HashMap<>();
        for (SnapshotDefinition nativeDefinition : loaded.definitions()) {
            if (ontologyDocument(nativeDefinition) && request.snapshotType() == ProjectSnapshotRequest.SnapshotType.RELEASE) {
                // Draft identity is selection metadata only; RELEASE never reads or archives its JSON content.
                ontologyModules.put(nativeDefinition.sourceKey().getString("docId"), nativeDefinition.body().getString("moduleId"));
                continue;
            }
            SnapshotDefinition definition = retainFrozenDefinitions ? ProjectImportSourceIdentity.exportDocumentDefinition(nativeDefinition)
                    : ProjectImportSourceIdentity.exportDefinition(nativeDefinition);
            candidates.computeIfAbsent(definition.token(), ignored -> new ArrayList<>()).add(definition);
        }
        Map<String, List<SnapshotDefinition>> objects = new TreeMap<>();
        JSONArray excluded = new JSONArray();
        for (Map.Entry<String, List<SnapshotDefinition>> entry : candidates.entrySet()) {
            List<SnapshotDefinition> defaults = retainFrozenDefinitions ? new ArrayList<>(entry.getValue()) : defaultDefinitions(entry.getValue(), request.snapshotType());
            if (request.mode() == ProjectSnapshotRequest.SelectionMode.SELECTED && entry.getValue().stream().anyMatch(ProjectSnapshotManagerImpl::workspaceDocument)) {
                excluded.add(JSONObject.of("objectKey", entry.getValue().get(0).objectKey(), "reason", "WORKSPACE_SINGLETON_NOT_INCLUDED"));
                continue;
            }
            if (defaults.isEmpty()) excluded.add(JSONObject.of("objectKey", entry.getValue().get(0).objectKey(), "reason", "UNAVAILABLE_IN_SOURCE_STATE"));
            else objects.put(entry.getKey(), new ArrayList<>(defaults));
        }
        for (Object value : diagnostics) {
            JSONObject diagnostic = (JSONObject) value;
            if (!Boolean.TRUE.equals(diagnostic.getBoolean("unavailableDefinition"))) continue;
            JSONObject key = diagnostic.getJSONObject("objectKey");
            if (key != null && !objects.containsKey(keyToken(key))
                    && excluded.stream().noneMatch(item -> key.equals(((JSONObject) item).getJSONObject("objectKey"))))
                excluded.add(JSONObject.of("objectKey", key, "reason", StringUtils.defaultIfBlank(diagnostic.getString("exclusionReason"), "UNAVAILABLE_IN_SOURCE_STATE")));
        }
        JSONArray sourceNodes = loaded.workspace().getJSONArray("nodes");
        if (sourceNodes == null) sourceNodes = new JSONArray();
        Map<String, String> sourcePaths = WorkspaceFilePaths.paths(sourceNodes);
        Map<String, JSONObject> nodes = new LinkedHashMap<>();
        Map<String, List<String>> children = new HashMap<>();
        Map<String, String> nodeArtifact = new HashMap<>();
        Map<String, List<String>> ontologyNodeArtifacts = new HashMap<>();
        Map<String, String> artifactNode = new HashMap<>();
        for (Object value : sourceNodes) {
            JSONObject node = JSON.parseObject(JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue));
            String nodeId = node.getString("id"); nodes.put(nodeId, node);
            children.computeIfAbsent(StringUtils.defaultString(node.getString("parentId")), ignored -> new ArrayList<>()).add(nodeId);
            String kind = "directory".equals(node.getString("type")) ? "directory" : "file-node";
            SnapshotDefinition definition = new SnapshotDefinition(kind, JSONObject.of("id", nodeId), "CURRENT", null, null, "PROJECT", node);
            if ("file-node".equals(kind)) {
                String family = family(node.getString("docType"));
                String primaryField = Map.of("page", "pageId", "api", "optApiId", "flow", "flowCode", "document", "docId").get(family);
                String artifact = family + ":" + ProjectArchiveSupport.portableKey(family, JSONObject.of(primaryField, node.getString("remoteId")));
                if (objects.containsKey(artifact)) { nodeArtifact.put(nodeId, artifact); artifactNode.put(artifact, nodeId); }
                else {
                    if (request.snapshotType() == ProjectSnapshotRequest.SnapshotType.RELEASE
                            && ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(node.getString("docType"))) {
                        String module = ontologyModules.get(node.getString("remoteId"));
                        List<String> formal = objects.entrySet().stream().filter(entry -> entry.getValue().stream().anyMatch(row ->
                                "ontology".equals(row.kind()) && module != null && module.equals(row.body().getString("moduleId"))))
                                .map(Map.Entry::getKey).toList();
                        if (!formal.isEmpty()) ontologyNodeArtifacts.put(nodeId, formal);
                    }
                    excluded.add(JSONObject.of("objectKey", definition.objectKey(), "reason", "NO_ACTIVE_DEFINITION"));
                    continue;
                }
            }
            candidates.put(definition.token(), List.of(definition)); objects.put(definition.token(), new ArrayList<>(List.of(definition)));
        }

        Set<String> requested = new TreeSet<>();
        Set<String> requestedNodes = new LinkedHashSet<>(request.requestedNodeIds());
        if (requestedNodes.size() != request.requestedNodeIds().size()) throw invalid("duplicate_selection");
        Set<String> explicitObjectKeys = new HashSet<>();
        for (JSONObject key : request.requestedObjectKeys()) {
            String token = keyToken(key);
            if (!explicitObjectKeys.add(token)) throw invalid("duplicate_selection");
            if (!objects.containsKey(token)) throw invalid("unknown_selection");
            requested.add(token);
            if (Set.of("directory", "file-node").contains(key.getString("kind"))) requestedNodes.add(objects.get(token).get(0).sourceKey().getString("id"));
        }
        for (String nodeId : requestedNodes) {
            if (!nodes.containsKey(nodeId)) throw invalid("unknown_selection");
            if ("file".equals(nodes.get(nodeId).getString("type")) && !nodeArtifact.containsKey(nodeId)
                    && !ontologyNodeArtifacts.containsKey(nodeId)) throw invalid("unknown_selection");
            Deque<String> descendants = new ArrayDeque<>(); descendants.add(nodeId);
            Set<String> visited = new HashSet<>();
            while (!descendants.isEmpty()) {
                String current = descendants.removeFirst();
                if (!visited.add(current)) continue;
                JSONObject node = nodes.get(current);
                String kind = "directory".equals(node.getString("type")) ? "directory" : "file-node";
                String token = kind + ":" + ProjectArchiveSupport.portableKey(kind, JSONObject.of("id", current));
                if (objects.containsKey(token)) requested.add(token);
                if ("file-node".equals(kind) && nodeArtifact.containsKey(current)) requested.add(nodeArtifact.get(current));
                requested.addAll(ontologyNodeArtifacts.getOrDefault(current, List.of()));
                if ("directory".equals(kind)) descendants.addAll(children.getOrDefault(current, List.of()));
            }
        }
        Set<String> included = request.mode() == ProjectSnapshotRequest.SelectionMode.ALL ? new TreeSet<>(objects.keySet()) : new TreeSet<>(requested);
        // Every content subset retains the frozen source database inventory, including unused databases.
        for (Map.Entry<String, List<SnapshotDefinition>> entry : objects.entrySet())
            if (entry.getValue().stream().anyMatch(value -> "service".equals(value.kind()) && "D".equals(value.body().getString("serviceType"))))
                included.add(entry.getKey());
        Deque<String> pending = new ArrayDeque<>(included);
        Set<String> processed = new HashSet<>();
        Map<String, JSONObject> dependencies = new TreeMap<>();
        while (!pending.isEmpty()) {
            String token = pending.removeFirst();
            if (!processed.add(token)) continue;
            List<SnapshotDefinition> definitions = objects.get(token);
            if (definitions == null) continue;
            for (SnapshotDefinition definition : new ArrayList<>(definitions)) {
                SnapshotDefinition referenceSource = definition;
                if (request.mode() == ProjectSnapshotRequest.SelectionMode.SELECTED && "application".equals(definition.kind())) {
                    JSONObject body = JSON.parseObject(JSON.toJSONString(definition.body(), JSONWriter.Feature.WriteMapNullValue)); body.remove("appSetUp");
                    referenceSource = new SnapshotDefinition(definition.kind(), definition.sourceKey(), definition.state(), definition.version(), definition.docType(), definition.scope(), body);
                }
                List<SnapshotReference> references = new ArrayList<>(ProjectSnapshotReferences.extract(referenceSource));
                if ("flow".equals(definition.kind())) {
                    // 四类流程定义是模块级设计上下文；只正向带入当前流程所属模块，不能拉入反向业务引用。
                    for (List<SnapshotDefinition> rows : objects.values()) for (SnapshotDefinition context : rows)
                        if (Set.of("flow-role", "flow-organize", "flow-stage", "flow-variable").contains(context.kind())
                                && Objects.equals(context.sourceKey().getString("moduleId"), definition.body().getString("moduleId")))
                            references.add(new SnapshotReference(context.kind(), context.sourceKey(), "$.moduleContext." + context.kind(), "PROJECT", true));
                }
                if ("file-node".equals(definition.kind())) {
                    String artifact = nodeArtifact.get(definition.sourceKey().getString("id"));
                    if (artifact != null) {
                        SnapshotDefinition target = objects.get(artifact).get(0);
                        references.add(new SnapshotReference(target.kind(), target.sourceKey(), "$.remoteId", "PROJECT", true));
                    }
                }
                if (Set.of("service", "catalog", "rule", "formula").contains(definition.kind())) {
                    for (List<SnapshotDefinition> rows : objects.values()) for (SnapshotDefinition binding : rows) {
                        if ("resource-binding".equals(binding.kind()) && Objects.equals(binding.body().getString("resourceType"),
                                Map.of("service", "1", "catalog", "2", "rule", "3", "formula", "4").get(definition.kind())) && Objects.equals(binding.body().getString("resourceId"),
                                definition.sourceKey().values().iterator().next())) {
                            references.add(new SnapshotReference("resource-binding", binding.sourceKey(), "$.authorizationBinding", "PROJECT", true));
                        }
                    }
                }
                for (SnapshotReference reference : references) {
                    if (request.snapshotType() == ProjectSnapshotRequest.SnapshotType.RELEASE
                            && "document".equals(definition.kind()) && reference.path().contains(".sources.draft")) continue;
                    JSONObject edge = JSONObject.of("fromObjectKey", definition.objectKey(), "toObjectKey", reference.objectKey(),
                            "referencePath", reference.path(), "dependencyType", reference.dependencyType(), "required", reference.required());
                    dependencies.put(JSON.toJSONString(edge, JSONWriter.Feature.WriteMapNullValue), edge);
                    if ("EXTERNAL_FILE".equals(reference.dependencyType())) continue;
                    // 来源引用是原始声明，不补选其他版本；目标引用证明属于导入预检。
                    if (!objects.containsKey(reference.token())) continue;
                    if (included.add(reference.token())) pending.add(reference.token());
                }
            }
        }
        Set<String> contextNodes = new TreeSet<>();
        Set<String> selectedNodes = new LinkedHashSet<>();
        for (String token : included) {
            String nodeId = artifactNode.get(token);
            if (nodeId != null) selectedNodes.add(nodeId);
            if (token.startsWith("directory:") || token.startsWith("file-node:")) selectedNodes.add(objects.get(token).get(0).sourceKey().getString("id"));
        }
        for (String nodeId : new ArrayList<>(selectedNodes)) {
            String parent = nodes.get(nodeId).getString("parentId");
            while (StringUtils.isNotBlank(parent)) {
                if (!selectedNodes.contains(parent)) contextNodes.add(parent);
                selectedNodes.add(parent); parent = nodes.get(parent).getString("parentId");
            }
        }
        for (String nodeId : selectedNodes) {
            String kind = "directory".equals(nodes.get(nodeId).getString("type")) ? "directory" : "file-node";
            included.add(kind + ":" + ProjectArchiveSupport.portableKey(kind, JSONObject.of("id", nodeId)));
            JSONObject fromKey = ProjectArchiveSupport.objectKey(kind, JSONObject.of("id", nodeId));
            String parent = nodes.get(nodeId).getString("parentId");
            if (StringUtils.isNotBlank(parent)) addDependency(dependencies, fromKey,
                    ProjectArchiveSupport.objectKey("directory", JSONObject.of("id", parent)), "$.parentId");
            if ("file-node".equals(kind) && nodeArtifact.get(nodeId) != null) addDependency(dependencies,
                    fromKey, objects.get(nodeArtifact.get(nodeId)).get(0).objectKey(), "$.remoteId");
        }
        // 范围事实只列未输出的对象，不能把排除项解释为导入目标删除命令。
        Set<String> excludedTokens = new HashSet<>();
        for (Object value : excluded) excludedTokens.add(keyToken(((JSONObject) value).getJSONObject("objectKey")));
        for (Map.Entry<String, List<SnapshotDefinition>> entry : objects.entrySet()) if (!included.contains(entry.getKey()) && excludedTokens.add(entry.getKey()))
            excluded.add(JSONObject.of("objectKey", entry.getValue().get(0).objectKey(), "reason", "NOT_SELECTED"));

        JSONArray outputNodes = new JSONArray();
        for (JSONObject node : nodes.values()) if (selectedNodes.contains(node.getString("id"))) outputNodes.add(node);
        Map<String, byte[]> files = new LinkedHashMap<>(staticFiles);
        // 目录节点本身是原生虚拟对象；索引不是第二份转换后的工作区文档。
        putJson(files, ".locode/workspace-nodes.json", outputNodes);
        JSONObject applicationContext = applicationDescription == null ? loaded.definitions().stream().filter(value -> "application".equals(value.kind())).findFirst()
                .map(value -> JSON.parseObject(JSON.toJSONString(value.body(), JSONWriter.Feature.WriteMapNullValue))).orElseThrow(() -> invalid("application_unavailable"))
                : JSON.parseObject(JSON.toJSONString(applicationDescription, JSONWriter.Feature.WriteMapNullValue));
        if (request.mode() == ProjectSnapshotRequest.SelectionMode.SELECTED) {
            applicationContext.remove("appSetUp");
            if (included.contains("application:" + ProjectArchiveSupport.portableKey("application", JSONObject.of("applicationId", loaded.application().getApplicationId())))) {
                String token = "application:" + ProjectArchiveSupport.portableKey("application", JSONObject.of("applicationId", loaded.application().getApplicationId()));
                objects.put(token, new ArrayList<>(List.of(new SnapshotDefinition("application", JSONObject.of("applicationId", loaded.application().getApplicationId()), "CURRENT", null, null, "PROJECT", applicationContext))));
            }
        }
        if (request.mode() == ProjectSnapshotRequest.SelectionMode.SELECTED) diagnostics = partialDiagnostics(diagnostics, included);
        putJson(files, ".locode/application.json", applicationContext);
        Map<String, List<SnapshotDefinition>> lists = new TreeMap<>();
        Set<String> roleCodes = new TreeSet<>();
        for (String token : included) for (SnapshotDefinition definition : objects.get(token)) {
            String listPath = ProjectArchiveLayout.listPath(definition.kind(), definition.sourceKey());
            if (listPath != null) lists.computeIfAbsent(listPath, unused -> new ArrayList<>()).add(definition);
            if ("role".equals(definition.kind())) roleCodes.add(definition.sourceKey().getString("roleCode"));
        }
        Map<SnapshotDefinition, JSONObject> listLocations = new IdentityHashMap<>();
        for (Map.Entry<String, List<SnapshotDefinition>> entry : lists.entrySet()) {
            entry.getValue().sort(Comparator.comparing((SnapshotDefinition value) ->
                    new String(ProjectArchiveSupport.canonicalBytes(value.sourceKey()), StandardCharsets.UTF_8))
                    .thenComparing(SnapshotDefinition::state).thenComparing(value -> StringUtils.defaultString(value.version())));
            JSONArray bodies = new JSONArray();
            for (SnapshotDefinition definition : entry.getValue()) {
                listLocations.put(definition, JSONObject.of("path", entry.getKey(), "pointer", "/" + bodies.size(), "role", "BODY"));
                bodies.add(definition.body());
            }
            putJson(files, entry.getKey(), bodies);
        }
        JSONArray manifestObjects = new JSONArray();
        for (String token : included) {
            List<SnapshotDefinition> definitions = objects.get(token);
            if (definitions == null) continue;
            definitions.sort(Comparator.comparing(SnapshotDefinition::state).thenComparing(value -> StringUtils.defaultString(value.version())));
            SnapshotDefinition identity = definitions.get(0);
            JSONArray versions = new JSONArray();
            SnapshotDefinition primary = primary(definitions, request.snapshotType());
            for (SnapshotDefinition definition : definitions) {
                JSONArray locations = new JSONArray();
                String kind = definition.kind();
                if ("directory".equals(kind) || "file-node".equals(kind)) {
                    int index = nodeIndex(outputNodes, definition.sourceKey().getString("id"));
                    locations.add(JSONObject.of("path", ".locode/workspace-nodes.json", "pointer", "/" + index, "role", "BODY"));
                } else if (workspaceDocument(definition)) {
                    // workspace 的 docContent 已在归档边界转换为嵌入 JSON，保留完整外层业务内容。
                    putJson(files, ".locode/workspace.json", definition.body());
                    locations.add(JSONObject.of("path", ".locode/workspace.json", "role", "BODY"));
                } else if (listLocations.containsKey(definition)) {
                    locations.add(listLocations.get(definition));
                } else if (ontologyDocument(definition)) {
                    String path = ProjectArchiveLayout.ontologyDraftPath(definition.sourceKey().getString("docId"));
                    putJson(files, path, definition.body());
                    locations.add(JSONObject.of("path", path, "role", "BODY"));
                } else if ("ontology".equals(kind)) {
                    String path = ProjectArchiveLayout.systemPath(kind, definition.sourceKey(), definition.state(), definition.version());
                    String dependencyPath = ProjectArchiveLayout.ontologyDependencyPath(definition.sourceKey(), definition.version());
                    JSONObject info = new JSONObject(definition.body());
                    Object evidence = info.remove("dependencyEvidence");
                    putJson(files, path, info); putJson(files, dependencyPath, evidence);
                    locations.add(JSONObject.of("path", path, "role", "BODY"));
                    locations.add(JSONObject.of("path", dependencyPath, "role", "DEPENDENCIES"));
                } else {
                    String nodeId = artifactNode.get(token);
                    boolean designArtifact = Set.of("page", "api", "flow", "document").contains(kind);
                    String path = designArtifact && definition == primary && nodeId != null ? nativeWorkspacePath(sourcePaths.get(nodeId))
                            : designArtifact && definition == primary ? ProjectArchiveLayout.orphanPath(kind, definition.sourceKey())
                            : designArtifact ? ProjectArchiveLayout.publishedPath(kind, definition.sourceKey(), definition.state(), definition.version())
                            : ProjectArchiveLayout.systemPath(kind, definition.sourceKey(), definition.state(), definition.version());
                    if (designArtifact && nodeId == null && definition == primary) {
                        JSONObject subjectKey = JSON.parseObject(JSON.toJSONString(definition.sourceKey(), JSONWriter.Feature.WriteMapNullValue));
                        if ("document".equals(kind) && definition.docType() != null) subjectKey.put("docType", definition.docType());
                        diagnostic(diagnostics, "object_without_node", "WARN", kind, definition.sourceKey(), subjectKey, path);
                    }
                    if (!"application".equals(kind)) putJson(files, path, definition.body());
                    locations.add(JSONObject.of("path", path, "role", "BODY"));
                }
                versions.add(JSONObject.of("state", definition.state(), "version", definition.version(), "locations", locations));
            }
            manifestObjects.add(JSONObject.of("objectKey", identity.objectKey(), "scope", identity.scope(), "sourceKey", identity.sourceKey(), "definitions", versions));
        }
        for (String roleCode : roleCodes) {
            String infoPath = ProjectArchiveLayout.roleInfoPath(roleCode), powerPath = ProjectArchiveLayout.rolePowerPath(roleCode);
            if (!files.containsKey(infoPath)) putJson(files, infoPath, null);
            if (!files.containsKey(powerPath)) putJson(files, powerPath, new JSONArray());
        }
        JSONArray coverageIncluded = new JSONArray();
        for (Object value : manifestObjects) coverageIncluded.add(((JSONObject) value).get("objectKey"));
        JSONArray requiredKeys = new JSONArray();
        if (request.mode() == ProjectSnapshotRequest.SelectionMode.SELECTED) for (String token : included) if (!requested.contains(token)
                && !token.startsWith("directory:") && !token.startsWith("file-node:")) requiredKeys.add(objects.get(token).get(0).objectKey());
        JSONArray dependencyList = new JSONArray();
        for (JSONObject dependency : dependencies.values()) if (included.contains(keyToken(dependency.getJSONObject("fromObjectKey")))) dependencyList.add(dependency);
        JSONObject manifest = JSONObject.of("formatVersion", 2, "sourceProjectIdentity", loaded.application().getProjectIdentity(),
                "sourceApplicationId", loaded.application().getApplicationId(), "sourceTopUnit", loaded.application().getTopUnit(),
                "snapshotType", request.snapshotType().archiveType(), "packageScope", request.mode() == ProjectSnapshotRequest.SelectionMode.ALL ? "FULL" : "PARTIAL",
                "selection", JSONObject.of("mode", request.mode().name(), "requestedNodeIds", request.requestedNodeIds(),
                        "requestedObjectKeys", request.requestedObjectKeys(), "requiredObjectKeys", requiredKeys, "contextNodeIds", contextNodes),
                "captureRevision", loaded.application().getProjectRevision().toString(), "files", ProjectArchiveSupport.fileInventory(files), "objects", manifestObjects,
                "dependencies", dependencyList, "coverage", JSONObject.of("included", coverageIncluded, "excluded", excluded, "diagnostics", diagnostics),
                "createdAt", new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX").format(new java.util.Date()), "createdBy", userCode);
        manifest.put("contentDigest", ProjectArchiveSupport.contentDigest(manifest));
        return new ProjectArchivePackage(manifest, files);
    }

    static List<SnapshotDefinition> defaultDefinitions(List<SnapshotDefinition> values, ProjectSnapshotRequest.SnapshotType type) {
        List<SnapshotDefinition> result = new ArrayList<>();
        if (values.isEmpty()) return result;
        String kind = values.get(0).kind();
        if ("ontology".equals(kind)) {
            if (type != ProjectSnapshotRequest.SnapshotType.RELEASE) return result;
            return values.stream().filter(value -> "PUBLISHED".equals(value.state()) && !deleted(value.body()))
                    .max(Comparator.comparingLong(value -> numericVersion(value.version()))).map(List::of).orElse(List.of());
        }
        if (ontologyDocument(values.get(0)) && type == ProjectSnapshotRequest.SnapshotType.RELEASE) return result;
        if ("table".equals(kind) && type != ProjectSnapshotRequest.SnapshotType.DRAFT)
            return values.stream().filter(value -> "FORMAL_BASELINE".equals(value.state()) && !deleted(value.body())).toList();
        if (Set.of("page", "api").contains(kind)) {
            String state = type == ProjectSnapshotRequest.SnapshotType.RELEASE ? "PUBLISHED" : "DRAFT";
            return values.stream().filter(value -> state.equals(value.state()) && !deleted(value.body())).toList();
        }
        if ("flow".equals(kind)) {
            if (type != ProjectSnapshotRequest.SnapshotType.RELEASE)
                return values.stream().filter(value -> "DRAFT".equals(value.state()) && "0".equals(value.version()) && !deleted(value.body())).toList();
            return values.stream().filter(value -> !deleted(value.body())
                            && ("PUBLISHED".equals(value.state()) || "DRAFT".equals(value.state()) && "0".equals(value.version())))
                    .max(Comparator.comparingLong(value -> numericVersion(value.version()))).map(List::of).orElse(List.of());
        }
        if (type == ProjectSnapshotRequest.SnapshotType.DRAFT && values.stream().anyMatch(value -> "DRAFT".equals(value.state()) && deleted(value.body()))) return result;
        for (SnapshotDefinition value : values) if (!deleted(value.body()) && ("CURRENT".equals(value.state())
                || type == ProjectSnapshotRequest.SnapshotType.DRAFT && "DRAFT".equals(value.state())
                || Set.of("table", "relation").contains(value.kind()) && "FORMAL_BASELINE".equals(value.state()))) result.add(value);
        SnapshotDefinition published = values.stream().filter(value -> "PUBLISHED".equals(value.state()) && !deleted(value.body()))
                .max(Comparator.comparingLong(value -> numericVersion(value.version()))).orElse(null);
        if (published != null) result.add(published);
        return result;
    }
    private static SnapshotDefinition primary(List<SnapshotDefinition> values, ProjectSnapshotRequest.SnapshotType type) {
        if (type != ProjectSnapshotRequest.SnapshotType.RELEASE) for (SnapshotDefinition value : values) if ("DRAFT".equals(value.state())) return value;
        SnapshotDefinition published = values.stream().filter(value -> "PUBLISHED".equals(value.state()))
                .max(Comparator.comparingLong(value -> numericVersion(value.version()))).orElse(null);
        if (published != null) return published;
        return values.get(0);
    }
    private static long numericVersion(String value) { try { return Long.parseLong(value); } catch (NumberFormatException ignored) { return 0; } }
    private static boolean deleted(JSONObject body) { return Boolean.TRUE.equals(body.get("deleted")) || "T".equals(body.get("deleted")); }
    private static boolean workspaceDocument(SnapshotDefinition definition) {
        return "document".equals(definition.kind()) && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(definition.body().getString("docType"));
    }
    private static boolean ontologyDocument(SnapshotDefinition definition) {
        return "document".equals(definition.kind()) && ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(definition.body().getString("docType"));
    }
    private static String nativeWorkspacePath(String idePath) {
        return idePath + (idePath.endsWith(".json") ? "" : ".json");
    }
    private static String family(String docType) {
        if (Set.of("page", "mobile", "react-page").contains(StringUtils.defaultString(docType))) return "page";
        if ("api".equals(docType) || "flow".equals(docType)) return docType;
        if (Set.of("requirement", "plan", "tableDesign", "ontology", "ontoCandidate").contains(StringUtils.defaultString(docType))) return "document";
        throw invalid("file_type_unknown");
    }
    private static String keyToken(JSONObject key) {
        if (key == null || key.size() != 2 || !ProjectArchiveSupport.KINDS.contains(key.getString("kind"))
                || !(key.get("portableKey") instanceof String value) || value.isEmpty()) throw invalid("invalid_selection");
        return key.getString("kind") + ":" + key.getString("portableKey");
    }
    private static int nodeIndex(JSONArray nodes, String id) { for (int i = 0; i < nodes.size(); i++) if (id.equals(nodes.getJSONObject(i).getString("id"))) return i; throw invalid("workspace_invalid"); }
    private static void putJson(Map<String, byte[]> files, String path, Object value) {
        byte[] bytes = JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8);
        if (files.putIfAbsent(path, bytes) != null) throw invalid("file_path_collision");
    }
    private static void diagnostic(JSONArray target, String code, String severity, String kind,
                                   JSONObject sourceKey, JSONObject subjectKey, String path) {
        target.add(JSONObject.of("code", "snapshot." + code, "severity", severity,
                "message", I18nSupport.getMessage("snapshot.diagnostic." + code),
                "objectKey", ProjectArchiveSupport.objectKey(kind, sourceKey), "sourceKey", sourceKey,
                "subject", JSONObject.of("kind", kind, "key", subjectKey), "referencePath", path));
    }
    private static void addDependency(Map<String, JSONObject> target, JSONObject from, JSONObject to, String path) {
        JSONObject edge = JSONObject.of("fromObjectKey", from, "toObjectKey", to, "referencePath", path, "dependencyType", "PROJECT", "required", true);
        target.put(JSON.toJSONString(edge, JSONWriter.Feature.WriteMapNullValue), edge);
    }
    private static JSONArray partialDiagnostics(JSONArray source, Set<String> included) {
        JSONArray result = new JSONArray();
        for (Object item : source) {
            JSONObject diagnostic = (JSONObject) item;
            if (diagnostic.getJSONObject("objectKey") != null && !included.contains(keyToken(diagnostic.getJSONObject("objectKey")))) continue;
            result.add(diagnostic);
        }
        return result;
    }
    private static ObjectException invalid(String code) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_snapshot." + code)); }
}
