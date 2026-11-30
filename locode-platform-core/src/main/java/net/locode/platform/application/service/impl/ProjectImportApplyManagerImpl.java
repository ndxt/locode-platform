package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportMappingManager.MappingWrite;
import net.locode.platform.application.service.ProjectImportMappingManager.ResolvedMapping;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.application.service.ProjectImportReferenceManager.Preflight;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 仅执行服务端冻结的APPEND计划；域内容、静态文件元数据、来源映射、项目计数和DB_APPLIED共享平台事务。 */
@Service("projectImportApplyManager")
@Transactional(timeout = 90, isolation = Isolation.READ_COMMITTED)
public class ProjectImportApplyManagerImpl implements ProjectImportApplyManager {
    private static final Logger logger = LoggerFactory.getLogger(ProjectImportApplyManagerImpl.class);
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private ApplicationVersionOperationManager operations;
    @Autowired private ProjectImportReferenceManager references;
    @Autowired private ProjectImportBindingVerifier verifier;
    @Autowired private ProjectImportNativeTargetLoader targets;
    @Autowired private ProjectImportMappingManager mappings;
    @Autowired private ProjectImportDraftWriter drafts;
    @Autowired private ApplicationDocumentManager documents;
    @Autowired private WorkspaceSyncManager workspace;
    @Autowired private ProjectStaticAssets staticAssets;
    @Autowired private org.springframework.beans.factory.ObjectProvider<ProjectImportSessionManager> sessions;

    @Override
    public JSONObject apply(String applicationId, FrozenPlan plan, UserInfo user) {
        if (plan == null || plan.operationId() == null || !plan.operationId().matches("[A-Za-z0-9_-]{22}") || user == null) throw invalid("plan_invalid");
        JSONObject result = gate.execute(applicationId, plan.expectedGeneration().toString(), user, ProjectWriteGateManager.WriteMode.VERSION,
                () -> applyLocked(applicationId, plan, user));
        ApplicationInfo actual = applications.getObjectById(applicationId);
        result.put("appliedRevision", actual.getProjectRevision().toString()); result.put("appliedGeneration", actual.getGeneration().toString());
        result.put("projectRevision", actual.getProjectRevision().toString()); result.put("generation", actual.getGeneration().toString());
        operations.recordDbApplied(applicationId, plan.operationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
                JSONObject.of("applyPlanDigest", plan.digest(), "contentDigest", plan.archive().manifest().getString("contentDigest")), result, user);
        return result;
    }

    private JSONObject applyLocked(String applicationId, FrozenPlan plan, UserInfo user) {
        // 当前锁读；journal/普通SELECT不能先建立旧RR读视图再拿项目写锁。
        ApplicationInfo application = applications.getApplicationForUpdate(applicationId);
        if (application == null || !Objects.equals(application.getProjectIdentity(), plan.expectedProjectIdentity())
                || !Objects.equals(application.getProjectRevision(), plan.expectedProjectRevision())
                || !Objects.equals(application.getGeneration(), plan.expectedGeneration())) throw invalid("target_changed");
        ApplicationVersionOperation operation = operations.getForUpdate(applicationId, plan.operationId(), user);
        requireOperation(operation, plan);
        boolean sessionContent = "IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"));
        if (!sessionContent && plan.preparedBindings().stream().anyMatch(value -> "table".equals(value.source().kind()))) throw invalid("plan_invalid");
        List<TypedKey> activeKeys = plan.actions().stream().filter(value -> value.decision() != Decision.SKIP).map(ObjectAction::sourceKey).toList();
        List<ProjectImportDefinition> candidates = ProjectImportDraftSource.candidates(plan.archive(), activeKeys);
        List<ProjectImportDefinition> evidence = ProjectImportDraftSource.verificationDefinitions(plan.archive(), activeKeys);
        // 全局授权/原生依赖先按统一顺序当前锁读；来源包不能替代实际目标证明。
        List<TypedKey> previousTargets = java.util.stream.Stream.concat(plan.actions().stream().filter(value -> value.expectedMapping() != null)
                        .map(value -> new TypedKey(value.expectedMapping().targetKey().kind(), value.expectedMapping().targetKey().keyJson())),
                plan.preparedBindings().stream().filter(value -> "table".equals(value.source().kind())).map(value -> TypedKey.of("table", JSONObject.of("tableId", value.targetDraftId())))).distinct().toList();
        ProjectImportBindingVerifier currentVerifier = verifier.lockForImport(application, evidence, new ArrayList<>(plan.bindings().bindings().values()), previousTargets);
        if (sessionContent) sessions.getObject().verifyAcceptedContent(applicationId, plan.operationId(), user);
        drafts.lockTableTargets(applicationId, plan.actions().stream().filter(value -> changed(value) && "table".equals(value.sourceKey().kind()))
                .map(value -> plan.bindings().get(value.sourceKey())).map(value -> { if (value == null) throw invalid("plan_invalid"); return value.target().key().getString("tableId"); }).toList());
        Preflight preflight = references.prepareReferences(applicationId, plan.expectedProjectIdentity(),
                ProjectImportDraftSource.forPreflight(candidates, plan.bindings()), plan.bindings(),
                ProjectImportPreparedProofs.wrap(ProjectImportDraftSource.withSourceEvidence(plan.archive(), activeKeys, currentVerifier), plan.preparedBindings(), targets, true), user);
        if (!preflight.canExecute()) throw new ObjectException(JSONObject.of("diagnostics", preflight.diagnostics()), ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_import_apply.preflight_failed"));
        for (var diagnostic : preflight.diagnostics()) if ("WARN".equals(diagnostic.severity()))
            logger.warn("Import {} diagnostic {} for {} at {}", plan.operationId(), diagnostic.code(), diagnostic.sourceKey().kind(), diagnostic.referencePath());
        Map<TypedKey, ConvertedDefinition> definitions = new LinkedHashMap<>();
        for (ConvertedDefinition definition : preflight.definitions()) if (definitions.putIfAbsent(definition.sourceKey(), definition) != null) throw invalid("plan_invalid");
        Map<TypedKey, ObjectAction> actions = new LinkedHashMap<>();
        for (ObjectAction action : plan.actions()) if (actions.putIfAbsent(action.sourceKey(), action) != null) throw invalid("plan_invalid");
        if (!actions.keySet().equals(new HashSet<>(plan.selectedObjectKeys())) || !actions.keySet().containsAll(definitions.keySet())
                || actions.values().stream().anyMatch(value -> !definitions.containsKey(value.sourceKey()) && value.decision() != Decision.KEEP_TARGET && value.decision() != Decision.SKIP)) throw invalid("plan_invalid");
        verifyActions(application, plan, definitions, actions);
        Map<TypedKey, List<ProjectImportDefinition>> sourceRows = new LinkedHashMap<>();
        for (ProjectImportDefinition definition : candidates) sourceRows.computeIfAbsent(definition.sourceKey(), ignored -> new ArrayList<>()).add(definition);
        verifyTargetDirectory(application, plan);
        List<ConvertedDefinition> writes = definitions.values().stream().filter(value -> changed(actions.get(value.sourceKey())))
                .filter(value -> !Set.of("directory", "file-node").contains(value.sourceKey().kind()))
                .sorted(Comparator.comparingInt(ProjectImportApplyManagerImpl::writeOrder)).toList();
        for (ConvertedDefinition definition : writes) drafts.write(application, definition, actions.get(definition.sourceKey()).decision(), plan.bindings().get(definition.sourceKey()).expectedTargetDigest(), user);
        boolean directoryChanged = appendNodes(application, plan, definitions, actions, writes, user);
        int staticFiles = staticAssets.importFiles(application, plan.archive(), user);
        boolean changed = !writes.isEmpty() || directoryChanged || staticFiles > 0;
        if (changed) gate.markChanged(applicationId);
        List<ImportMappingObjectKey> targetKeys = definitions.values().stream().filter(value -> actions.get(value.sourceKey()).decision() != Decision.KEEP_TARGET && !sharedResource(value.sourceKey().kind()))
                .map(value -> value.targetKey().projectMappingKey()).distinct().toList();
        Map<ImportMappingObjectKey, ProjectImportMappingTargetLoader.TargetProof> proofs = targets.loadTargets(application, targetKeys, true);
        List<MappingWrite> mappingWrites = new ArrayList<>();
        for (ConvertedDefinition definition : definitions.values()) {
            ObjectAction action = actions.get(definition.sourceKey()); if (action.decision() == Decision.KEEP_TARGET || sharedResource(definition.sourceKey().kind())) continue;
            ImportMappingObjectKey target = definition.targetKey().projectMappingKey(); ProjectImportMappingTargetLoader.TargetProof proof = proofs.get(target);
            if (proof == null || !proof.authorized() || !proof.existing() || proof.deleted()) throw invalid("target_changed");
            mappingWrites.add(new MappingWrite(definition.sourceKey().projectMappingKey(), target, action.mappingMode(),
                    ProjectImportNativeTargetLoader.sourceDefinitionDigest(sourceRows.get(definition.sourceKey())), proof.contentDigest(), action.expectedMapping(), action.confirmedUpdate(),
                    ProjectImportSourceIdentity.sourceId(definition.sourceKey(), sourceRows.get(definition.sourceKey()))));
        }
        recordReferenceRoleMappings(application, plan, sourceRows, definitions.keySet(), mappingWrites);
        String sourceIdentity = plan.archive().manifest().getString("sourceProjectIdentity");
        mappings.recordMappings(applicationId, plan.expectedProjectIdentity(), sourceIdentity, plan.operationId(), mappingWrites, targets);
        if (sessionContent) sessions.getObject().preparePublicationsWithinImport(applicationId, plan.operationId(), user);
        JSONObject result = JSONObject.of("operationId", plan.operationId(), "contentDigest", plan.archive().manifest().getString("contentDigest"), "applyPlanDigest", plan.digest(),
                "changed", changed, "objects", actions.size(), "counts", actionCounts(plan.actions()), "staticFiles", staticFiles,
                "retention", ProjectImportRetentionReport.summaryOf(plan),
                "scope", plan.actions().stream().anyMatch(value -> value.decision() == Decision.SKIP) ? "PARTIAL" : plan.archive().manifest().getString("packageScope"),
                "skippedObjects", plan.actions().stream().filter(value -> value.decision() == Decision.SKIP).count(),
                "warningCount", preflight.diagnostics().stream().filter(value -> "WARN".equals(value.severity())).count());
        if (sessionContent) result.put("sessionId", operation.getFrozenInputJson().getString("sessionId"));
        return result;
    }

    /** Existing tenant/external roles are kept intact, but their chosen identities must survive the next import. */
    private void recordReferenceRoleMappings(ApplicationInfo app, FrozenPlan plan,
                                             Map<TypedKey, List<ProjectImportDefinition>> sourceRows,
                                             Set<TypedKey> converted, List<MappingWrite> writes) {
        List<Binding> roles = plan.bindings().bindings().values().stream()
                .filter(binding -> "role".equals(binding.source().kind()) && binding.source().key().size() == 1
                        && !converted.contains(binding.source()) && "EXISTING".equals(binding.mode())).toList();
        if (roles.isEmpty()) return;
        Map<ImportMappingObjectKey, ResolvedMapping> previous = new LinkedHashMap<>();
        for (ResolvedMapping row : mappings.resolveMappings(app.getApplicationId(), app.getProjectIdentity(),
                plan.archive().manifest().getString("sourceProjectIdentity"), roles.stream().map(binding -> binding.source().projectMappingKey()).toList(), targets))
            previous.put(row.sourceKey(), row);
        var actual = targets.loadTargets(app, roles.stream().map(binding -> binding.target().projectMappingKey()).distinct().toList(), true);
        for (Binding binding : roles) {
            ImportMappingObjectKey source = binding.source().projectMappingKey(), target = binding.target().projectMappingKey();
            var proof = actual.get(target);
            if (proof == null || !proof.authorized() || !proof.existing() || proof.deleted()
                    || !Objects.equals(binding.expectedTargetDigest(), proof.contentDigest())) throw invalid("target_changed");
            ResolvedMapping prior = previous.get(source);
            if (prior != null && prior.targetState() == ProjectImportMappingManager.TargetState.AVAILABLE
                    && !prior.mapping().getTargetKeyJson().equals(target.keyJson())) throw invalid("mapping_changed");
            List<ProjectImportDefinition> rows = sourceRows.get(binding.source());
            String sourceDigest = rows == null || rows.isEmpty()
                    ? net.locode.platform.application.utils.ProjectArchiveSupport.sha256(net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(
                            JSONObject.of("kind", "role", "sourceKey", binding.source().key())))
                    : ProjectImportNativeTargetLoader.sourceDefinitionDigest(rows);
            writes.add(new MappingWrite(source, target, "BOUND", sourceDigest, proof.contentDigest(),
                    prior == null ? null : ProjectImportMappingManager.ExpectedMapping.of(prior.mapping()), true, null));
        }
    }

    /** 每项证明已在冻结计划/映射保存；journal仅存有界执行摘要，不重复整份对象清单。 */
    static JSONObject actionCounts(List<ObjectAction> actions) {
        JSONObject counts = new JSONObject(); for (Decision decision : Decision.values()) counts.put(decision.name(), actions.stream().filter(value -> value.decision() == decision).count()); return counts;
    }

    private void verifyActions(ApplicationInfo application, FrozenPlan plan, Map<TypedKey, ConvertedDefinition> definitions, Map<TypedKey, ObjectAction> actions) {
        String sourceIdentity = plan.archive().manifest().getString("sourceProjectIdentity");
        List<ResolvedMapping> resolved = mappings.resolveMappings(application.getApplicationId(), plan.expectedProjectIdentity(), sourceIdentity,
                definitions.keySet().stream().filter(key -> !sharedResource(key.kind())).map(TypedKey::projectMappingKey).toList(), targets);
        Map<ImportMappingObjectKey, ResolvedMapping> existing = new HashMap<>(); for (ResolvedMapping row : resolved) existing.put(row.sourceKey(), row);
        for (ConvertedDefinition definition : definitions.values()) {
            ObjectAction action = actions.get(definition.sourceKey()); Binding binding = plan.bindings().get(definition.sourceKey());
            if (binding == null || !binding.target().equals(definition.targetKey())) throw invalid("plan_invalid");
            if (sharedResource(definition.sourceKey().kind())) {
                boolean createCatalog = "catalog".equals(definition.sourceKey().kind()) && action.decision() == Decision.CREATE && "NEW".equals(binding.mode());
                if ((!createCatalog && (action.decision() != Decision.UPDATE || !"RESOURCE".equals(binding.mode())))
                        || !action.confirmedUpdate() || action.expectedMapping() != null || action.mappingMode() != null
                        || !"W".equals(binding.requiredAccess()) || !"RESOURCE_OVERWRITE".equals(definition.disposition())) throw invalid("plan_invalid");
                continue;
            }
            if (action.decision() == Decision.KEEP_TARGET) { if (changed(action)) throw invalid("plan_invalid"); continue; }
            if (action.mappingMode() == null || changed(action) && !"W".equals(binding.requiredAccess())) throw invalid("plan_invalid");
            if (action.sourceIdentity() != null) {
                ProjectImportDefinition original = ProjectImportDefinition.of(definition.sourceKey().kind(), definition.sourceKey().key(), definition.sourceState(),
                        definition.sourceVersion(), "PROJECT", null, definition.body());
                var lineage = targets.sourceIdentityTarget(application, definition.sourceKey(), List.of(original), true);
                if (lineage == null || !lineage.evidence().sourceId().equals(action.sourceIdentity().sourceId())
                        || lineage.evidence().matchedExisting() != action.sourceIdentity().matchedExisting()
                        || lineage.target() != null && !lineage.target().equals(definition.targetKey())) throw invalid("target_changed");
                if (!"table".equals(definition.sourceKey().kind()) && action.expectedMapping() != null) {
                    var actual = targets.loadNativeTargets(application, List.of(definition.targetKey()), true).get(definition.targetKey());
                    String actualSourceId = actual == null ? null : ProjectImportSourceIdentity.actualSourceId(definition.sourceKey().kind(), actual.definitions());
                    if (actualSourceId != null && !actualSourceId.equals(action.sourceIdentity().sourceId())) throw invalid("mapping_changed");
                }
            }
            if ((Set.of("table", "relation").contains(definition.sourceKey().kind()) || "role".equals(definition.sourceKey().kind()) && definition.sourceKey().key().size() == 1)
                    && "BOUND".equals(action.mappingMode()) && action.decision() != Decision.REUSE) throw invalid("domain_invalid");
            if ("BIND_ONLY".equals(definition.disposition()) && action.decision() != Decision.REUSE
                    || "relation".equals(definition.sourceKey().kind()) && action.decision() != Decision.REUSE) throw invalid("domain_invalid");
            if ("NEW".equals(binding.mode()) && action.decision() != Decision.CREATE || !"NEW".equals(binding.mode()) && "CREATED".equals(action.mappingMode()) && action.expectedMapping() == null) throw invalid("plan_invalid");
            ResolvedMapping prior = existing.get(definition.sourceKey().projectMappingKey());
            if (prior == null || prior.mapping() == null) {
                if (action.expectedMapping() != null || action.decision() == Decision.UPDATE
                        && ((action.sourceIdentity() == null || !action.sourceIdentity().matchedExisting()) && !"ontology".equals(definition.sourceKey().kind()) || !action.confirmedUpdate()
                            || !"BOUND".equals(action.mappingMode()) || !"EXISTING".equals(binding.mode()))) throw invalid("mapping_changed");
            }
            else {
                if (!Objects.equals(ProjectImportMappingManager.ExpectedMapping.of(prior.mapping()), action.expectedMapping())) throw invalid("mapping_changed");
                boolean retargeted = !Objects.equals(prior.mapping().getTargetKeyJson(), definition.targetKey().keyJson());
                if (retargeted) {
                    if (ProjectImportIdentityResolver.ordinaryFile(definition.sourceKey().kind())) throw invalid("mapping_changed");
                    // Explicit mapping-only recovery: never overwrite the new existing artifact with the source body.
                    if (prior.targetState() == ProjectImportMappingManager.TargetState.AVAILABLE || !action.confirmedUpdate()
                            || action.decision() != Decision.REUSE || !"BOUND".equals(action.mappingMode())
                            || !"EXISTING".equals(binding.mode()) || !"W".equals(binding.requiredAccess())) throw invalid("mapping_changed");
                } else if (prior.targetState() != ProjectImportMappingManager.TargetState.AVAILABLE
                        && (!ProjectImportIdentityResolver.ordinaryFile(definition.sourceKey().kind()) && !"ontology".equals(definition.sourceKey().kind()) || !action.confirmedUpdate()
                            || prior.targetState() == ProjectImportMappingManager.TargetState.MISSING && (action.decision() != Decision.CREATE || !"NEW".equals(binding.mode()))
                            || prior.targetState() == ProjectImportMappingManager.TargetState.RECYCLED && (action.decision() != Decision.UPDATE || !"EXISTING".equals(binding.mode())))
                        || !Objects.equals(prior.mapping().getMappingMode(), action.mappingMode())
                        || prior.targetChanged() && !action.confirmedUpdate()) throw invalid("mapping_changed");
            }
        }
    }

    private void verifyTargetDirectory(ApplicationInfo application, FrozenPlan plan) {
        if (plan.targetDirectoryId() == null) return;
        TypedKey key = TypedKey.of("directory", JSONObject.of("id", plan.targetDirectoryId()));
        ProjectImportNativeTargetLoader.NativeTarget proof = targets.loadNativeTargets(application, List.of(key)).get(key);
        if (proof == null || !proof.authorized() || !proof.existing() || proof.deleted() || !proof.keyCapacityVerified()
                || !"W".equals(proof.allowedAccess()) || !plan.expectedTargetDirectoryDigest().equals(proof.contentDigest())) throw invalid("target_changed");
    }

    /** 仅追加所选节点；保留目标完整正文、未知扩展、未选节点和墓碑，走正常metadata同步入口。 */
    private boolean appendNodes(ApplicationInfo application, FrozenPlan plan, Map<TypedKey, ConvertedDefinition> definitions,
                                Map<TypedKey, ObjectAction> actions, List<ConvertedDefinition> writes, UserInfo user) {
        Set<TypedKey> written = new HashSet<>(); for (ConvertedDefinition definition : writes) written.add(definition.targetKey());
        List<ConvertedDefinition> nodes = definitions.values().stream().filter(value -> Set.of("directory", "file-node").contains(value.sourceKey().kind()))
                .filter(value -> changed(actions.get(value.sourceKey())) || "file-node".equals(value.sourceKey().kind()) && written.contains(artifactKey(value.body())))
                .toList();
        if (nodes.isEmpty()) return false;
        ApplicationDocument document = documents.lockDocument(application.getApplicationId(), null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        JSONObject current = document.getDocContent() == null || document.getDocContent().isBlank() ? new JSONObject() : JSON.parseObject(document.getDocContent());
        if (current == null) throw invalid("domain_invalid");
        JSONObject tree = current.getJSONObject("fileTree"), sync = current.getJSONObject("workspaceSync");
        Map<String, JSONObject> actual = new HashMap<>(), tombstones = new HashMap<>(); Map<String, String> tombstoneRemotes = new HashMap<>();
        for (Object value : tree == null || tree.getJSONArray("nodes") == null ? new JSONArray() : tree.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value; if (actual.put(node.getString("id"), node) != null) throw invalid("domain_invalid");
        }
        for (Object value : tree == null || tree.getJSONArray("tombstones") == null ? new JSONArray() : tree.getJSONArray("tombstones")) {
            JSONObject tombstone = (JSONObject) value; if (tombstones.put(tombstone.getString("id"), tombstone) != null) throw invalid("domain_invalid");
            if (tombstone.getString("remoteId") != null && tombstoneRemotes.put(tombstone.getString("remoteId"), tombstone.getString("id")) != null) throw invalid("domain_invalid");
        }
        String revision = sync == null || sync.getString("revision") == null ? "0" : sync.getString("revision");
        Map<String, ConvertedDefinition> byTarget = new LinkedHashMap<>(); for (ConvertedDefinition node : nodes) if (byTarget.put(node.targetKey().key().getString("id"), node) != null) throw invalid("plan_invalid");
        List<ConvertedDefinition> sorted = new ArrayList<>(); Set<String> visiting = new HashSet<>(), visited = new HashSet<>();
        for (ConvertedDefinition node : nodes) visit(node, byTarget, visiting, visited, sorted);
        for (int start = 0, batch = 0; start < sorted.size(); start += 100, batch++) {
            List<WorkspaceSyncOperation> changes = new ArrayList<>(); String nextRevision;
            try { nextRevision = Long.toString(Math.addExact(Long.parseLong(revision), 1)); } catch (RuntimeException error) { throw invalid("domain_invalid"); }
            for (ConvertedDefinition definition : sorted.subList(start, Math.min(start + 100, sorted.size()))) {
                JSONObject incoming = definition.body(); String id = definition.targetKey().key().getString("id"), remote = incoming.getString("remoteId");
                JSONObject recycled = tombstones.get(id);
                if (remote != null && tombstoneRemotes.containsKey(remote) && !id.equals(tombstoneRemotes.get(remote))) throw invalid("target_changed");
                JSONObject old = actual.get(id); ObjectAction action = actions.get(definition.sourceKey());
                if (old != null && recycled != null || action.decision() == Decision.CREATE && (old != null || recycled != null)
                        || action.decision() == Decision.UPDATE && old == null && recycled == null) throw invalid("target_changed");
                if (recycled != null) for (String field : List.of("type", "docType", "remoteId"))
                    if (!Objects.equals(recycled.get(field), incoming.get(field))) throw invalid("target_changed");
                JSONObject node = old == null ? recycled == null ? new JSONObject() : JSON.parseObject(recycled.toJSONString()) : JSON.parseObject(old.toJSONString());
                if (changed(action)) {
                    for (String field : NODE_CONTROLS) incoming.remove(field); node.putAll(incoming);
                    if ((node.getString("parentId") == null || node.getString("parentId").isBlank()) && plan.targetDirectoryId() != null) node.put("parentId", plan.targetDirectoryId());
                }
                node.put("id", id);
                node.remove("deleted"); node.remove("deletedAt"); node.remove("deletedBy");
                long now = System.currentTimeMillis();
                if (old == null) { node.put("createdAt", now); node.put("createdBy", user.getUserCode()); }
                node.put("updatedAt", now); node.put("updatedBy", user.getUserCode());
                if ("file-node".equals(definition.sourceKey().kind()) && written.contains(artifactKey(node))) node.put("contentRevision", nextRevision);
                WorkspaceSyncOperation operation = new WorkspaceSyncOperation(); operation.setKind("metadata"); operation.setNodeId(id); operation.setRemoteId(node.getString("remoteId")); operation.setDocType(node.getString("docType")); operation.setNode(node);
                operation.setExpectedNodeRevision(old == null ? null : old.getString("nodeRevision")); operation.setExpectedContentRevision(old == null ? null : old.getString("contentRevision")); changes.add(operation);
                actual.put(id, node);
            }
            WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand(); command.setOperationId(plan.operationId() + "-nodes-" + batch); command.setTransactionId(plan.operationId());
            command.setClientId("project-version-import"); command.setBaseRevision(revision); command.setExpectedGeneration(plan.expectedGeneration().toString()); command.setOperations(changes);
            revision = workspace.commit(application.getApplicationId(), command, user).getString("revision");
        }
        return true;
    }

    private static final List<String> NODE_CONTROLS = List.of("createdAt", "createdBy", "updatedAt", "updatedBy", "outbox", "dirty", "syncStatus", "nodeRevision", "contentRevision", "receipt", "archiveSources", "deleted", "deletedAt", "deletedBy");
    private static TypedKey artifactKey(JSONObject node) {
        String type = node.getString("docType"), remote = node.getString("remoteId");
        if (type == null || remote == null) return null;
        String kind = WorkspaceReferences.family(type);
        String field = switch (kind) { case "page" -> "pageId"; case "api" -> "optApiId"; case "flow" -> "flowCode"; default -> "docId"; };
        return TypedKey.of(kind, JSONObject.of(field, remote));
    }
    private static void visit(ConvertedDefinition node, Map<String, ConvertedDefinition> nodes, Set<String> visiting, Set<String> visited, List<ConvertedDefinition> result) {
        String id = node.targetKey().key().getString("id"); if (visited.contains(id)) return; if (!visiting.add(id)) throw invalid("domain_invalid");
        ConvertedDefinition parent = nodes.get(node.body().getString("parentId")); if (parent != null) visit(parent, nodes, visiting, visited, result);
        visiting.remove(id); visited.add(id); result.add(node);
    }
    private static int writeOrder(ConvertedDefinition definition) {
        return switch (definition.sourceKey().kind()) { case "module" -> 0; case "role" -> definition.sourceKey().key().size() == 1 ? 1 : 5; case "table", "data-scope", "flow-role", "flow-organize", "flow-stage", "flow-variable" -> 2; case "page", "api", "flow" -> 3; case "document" -> 4; default -> 6; };
    }
    private static boolean changed(ObjectAction action) { return action.decision() == Decision.CREATE || action.decision() == Decision.UPDATE; }
    private static boolean sharedResource(String kind) { return Set.of("catalog", "rule", "formula").contains(kind); }
    private static void requireOperation(ApplicationVersionOperation operation, FrozenPlan plan) {
        if (operation == null || operation.getType() != ApplicationVersionOperation.Type.IMPORT || operation.getState() != ApplicationVersionOperation.State.RUNNING
                || operation.getPhase() != ApplicationVersionOperation.Phase.ARTIFACT_READY || !Objects.equals(operation.getProjectIdentity(), plan.expectedProjectIdentity())
                || !Objects.equals(operation.getExpectedRevision(), plan.expectedProjectRevision()) || !Objects.equals(operation.getExpectedGeneration(), plan.expectedGeneration())
                || !Objects.equals(operation.getContentDigest(), plan.archive().manifest().getString("contentDigest"))
                || operation.getFrozenInputJson() == null || operation.getFrozenInputJson().getJSONObject("applyPlan") == null
                || !plan.digest().equals(FrozenPlan.fromFacts(operation.getFrozenInputJson().getJSONObject("applyPlan"), plan.archive()).digest())) throw invalid("operation_changed");
    }
    private static ObjectException invalid(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply." + key)); }
}
