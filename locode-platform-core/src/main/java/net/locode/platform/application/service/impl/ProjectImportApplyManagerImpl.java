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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 仅执行服务端冻结的APPEND计划；域内容、来源映射、项目计数和DB_APPLIED共享平台事务。 */
@Service("projectImportApplyManager")
@Transactional
public class ProjectImportApplyManagerImpl implements ProjectImportApplyManager {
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
        List<ProjectImportDefinition> candidates = ProjectImportDraftSource.candidates(plan.archive(), plan.selectedObjectKeys());
        List<ProjectImportDefinition> evidence = ProjectImportDraftSource.verificationDefinitions(plan.archive(), plan.selectedObjectKeys());
        // 全局授权/原生依赖先按统一顺序当前锁读；包内正式历史只作来源证据，不替代目标证明。
        List<TypedKey> previousTargets = plan.actions().stream().filter(value -> value.expectedMapping() != null)
                .map(value -> new TypedKey(value.expectedMapping().targetKey().kind(), value.expectedMapping().targetKey().keyJson())).distinct().toList();
        ProjectImportBindingVerifier currentVerifier = verifier.lockForImport(application, evidence, new ArrayList<>(plan.bindings().bindings().values()), previousTargets);
        drafts.lockTableTargets(applicationId, plan.actions().stream().filter(value -> changed(value) && "table".equals(value.sourceKey().kind()))
                .map(value -> plan.bindings().get(value.sourceKey())).map(value -> { if (value == null) throw invalid("plan_invalid"); return value.target().key().getString("tableId"); }).toList());
        requireOperation(operations.getInternal(applicationId, plan.operationId(), user), plan);
        Preflight preflight = references.prepareReferences(applicationId, plan.expectedProjectIdentity(),
                ProjectImportDraftSource.forPreflight(candidates, plan.bindings()), plan.bindings(),
                ProjectImportDraftSource.withSourceEvidence(plan.archive(), plan.selectedObjectKeys(), currentVerifier), user);
        if (!preflight.canExecute()) throw new ObjectException(JSONObject.of("diagnostics", preflight.diagnostics()), ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_import_apply.preflight_failed"));
        Map<TypedKey, ConvertedDefinition> definitions = new LinkedHashMap<>();
        for (ConvertedDefinition definition : preflight.definitions()) if (definitions.putIfAbsent(definition.sourceKey(), definition) != null) throw invalid("plan_invalid");
        Map<TypedKey, ObjectAction> actions = new LinkedHashMap<>();
        for (ObjectAction action : plan.actions()) if (actions.putIfAbsent(action.sourceKey(), action) != null) throw invalid("plan_invalid");
        if (!actions.keySet().equals(new HashSet<>(plan.selectedObjectKeys())) || !actions.keySet().containsAll(definitions.keySet())
                || actions.values().stream().anyMatch(value -> !definitions.containsKey(value.sourceKey()) && value.decision() != Decision.KEEP_TARGET)) throw invalid("plan_invalid");
        verifyActions(application, plan, definitions, actions);
        Map<TypedKey, List<ProjectImportDefinition>> sourceRows = new LinkedHashMap<>();
        for (ProjectImportDefinition definition : candidates) sourceRows.computeIfAbsent(definition.sourceKey(), ignored -> new ArrayList<>()).add(definition);
        verifyTargetDirectory(application, plan);
        List<ConvertedDefinition> writes = definitions.values().stream().filter(value -> changed(actions.get(value.sourceKey())))
                .filter(value -> !Set.of("directory", "file-node").contains(value.sourceKey().kind()))
                .sorted(Comparator.comparingInt(ProjectImportApplyManagerImpl::writeOrder)).toList();
        for (ConvertedDefinition definition : writes) drafts.write(application, definition, actions.get(definition.sourceKey()).decision(), plan.bindings().get(definition.sourceKey()).expectedTargetDigest(), user);
        boolean directoryChanged = appendNodes(application, plan, definitions, actions, writes, user);
        if (!writes.isEmpty() || directoryChanged) gate.markChanged(applicationId);
        List<ImportMappingObjectKey> targetKeys = definitions.values().stream().filter(value -> actions.get(value.sourceKey()).decision() != Decision.KEEP_TARGET)
                .map(value -> value.targetKey().projectMappingKey()).distinct().toList();
        Map<ImportMappingObjectKey, ProjectImportMappingTargetLoader.TargetProof> proofs = targets.loadTargets(application, targetKeys, true);
        List<MappingWrite> mappingWrites = new ArrayList<>();
        for (ConvertedDefinition definition : definitions.values()) {
            ObjectAction action = actions.get(definition.sourceKey()); if (action.decision() == Decision.KEEP_TARGET) continue;
            ImportMappingObjectKey target = definition.targetKey().projectMappingKey(); ProjectImportMappingTargetLoader.TargetProof proof = proofs.get(target);
            if (proof == null || !proof.authorized() || !proof.existing() || proof.deleted()) throw invalid("target_changed");
            mappingWrites.add(new MappingWrite(definition.sourceKey().projectMappingKey(), target, action.mappingMode(),
                    ProjectImportNativeTargetLoader.sourceDefinitionDigest(sourceRows.get(definition.sourceKey())), proof.contentDigest(), action.expectedMapping(), action.confirmedUpdate(),
                    ProjectImportSourceIdentity.sourceId(definition.sourceKey(), sourceRows.get(definition.sourceKey()))));
        }
        String sourceIdentity = plan.archive().manifest().getString("sourceProjectIdentity");
        mappings.recordMappings(applicationId, plan.expectedProjectIdentity(), sourceIdentity, plan.operationId(), mappingWrites, targets);
        return JSONObject.of("operationId", plan.operationId(), "contentDigest", plan.archive().manifest().getString("contentDigest"), "applyPlanDigest", plan.digest(),
                "changed", !writes.isEmpty() || directoryChanged, "objects", actions.size(), "counts", actionCounts(plan.actions()));
    }

    /** 每项证明已在冻结计划/映射保存；journal仅存有界执行摘要，不重复整份对象清单。 */
    static JSONObject actionCounts(List<ObjectAction> actions) {
        JSONObject counts = new JSONObject(); for (Decision decision : Decision.values()) counts.put(decision.name(), actions.stream().filter(value -> value.decision() == decision).count()); return counts;
    }

    private void verifyActions(ApplicationInfo application, FrozenPlan plan, Map<TypedKey, ConvertedDefinition> definitions, Map<TypedKey, ObjectAction> actions) {
        String sourceIdentity = plan.archive().manifest().getString("sourceProjectIdentity");
        List<ResolvedMapping> resolved = mappings.resolveMappings(application.getApplicationId(), plan.expectedProjectIdentity(), sourceIdentity,
                definitions.keySet().stream().map(TypedKey::projectMappingKey).toList(), targets);
        Map<ImportMappingObjectKey, ResolvedMapping> existing = new HashMap<>(); for (ResolvedMapping row : resolved) existing.put(row.sourceKey(), row);
        for (ConvertedDefinition definition : definitions.values()) {
            ObjectAction action = actions.get(definition.sourceKey()); Binding binding = plan.bindings().get(definition.sourceKey());
            if (binding == null || !binding.target().equals(definition.targetKey())) throw invalid("plan_invalid");
            if (action.decision() == Decision.KEEP_TARGET) { if (changed(action)) throw invalid("plan_invalid"); continue; }
            if (action.mappingMode() == null || changed(action) && !"W".equals(binding.requiredAccess())) throw invalid("plan_invalid");
            if (action.sourceIdentity() != null) {
                ProjectImportDefinition original = ProjectImportDefinition.of(definition.sourceKey().kind(), definition.sourceKey().key(), definition.sourceState(),
                        definition.sourceVersion(), "PROJECT", null, definition.body());
                var lineage = targets.sourceIdentityTarget(application, definition.sourceKey(), List.of(original), true);
                if (lineage == null || !lineage.evidence().equals(action.sourceIdentity())
                        || lineage.target() != null && !lineage.target().equals(definition.targetKey())) throw invalid("target_changed");
                if (!"table".equals(definition.sourceKey().kind()) && action.expectedMapping() != null) {
                    var actual = targets.loadNativeTargets(application, List.of(definition.targetKey()), true).get(definition.targetKey());
                    String actualSourceId = actual == null ? null : ProjectImportSourceIdentity.actualSourceId(definition.sourceKey().kind(), actual.definitions());
                    if (actualSourceId != null && !actualSourceId.equals(action.sourceIdentity().sourceId())) throw invalid("mapping_changed");
                }
            }
            if (Set.of("table", "relation").contains(definition.sourceKey().kind()) && "BOUND".equals(action.mappingMode()) && action.decision() != Decision.REUSE) throw invalid("domain_invalid");
            if ("BIND_ONLY".equals(definition.disposition()) && action.decision() != Decision.REUSE
                    || "relation".equals(definition.sourceKey().kind()) && action.decision() != Decision.REUSE) throw invalid("domain_invalid");
            if ("NEW".equals(binding.mode()) && action.decision() != Decision.CREATE || !"NEW".equals(binding.mode()) && "CREATED".equals(action.mappingMode()) && action.expectedMapping() == null) throw invalid("plan_invalid");
            ResolvedMapping prior = existing.get(definition.sourceKey().projectMappingKey());
            if (prior == null || prior.mapping() == null) {
                if (action.expectedMapping() != null || action.decision() == Decision.UPDATE
                        && (action.sourceIdentity() == null || !action.sourceIdentity().matchedExisting() || !action.confirmedUpdate()
                            || !"BOUND".equals(action.mappingMode()) || !"EXISTING".equals(binding.mode()))) throw invalid("mapping_changed");
            }
            else {
                if (!Objects.equals(ProjectImportMappingManager.ExpectedMapping.of(prior.mapping()), action.expectedMapping())) throw invalid("mapping_changed");
                boolean retargeted = !Objects.equals(prior.mapping().getTargetKeyJson(), definition.targetKey().keyJson());
                if (retargeted) {
                    // Explicit mapping-only recovery: never overwrite the new existing artifact with the source body.
                    if (prior.targetState() == ProjectImportMappingManager.TargetState.AVAILABLE || !action.confirmedUpdate()
                            || action.decision() != Decision.REUSE || !"BOUND".equals(action.mappingMode())
                            || !"EXISTING".equals(binding.mode()) || !"W".equals(binding.requiredAccess())) throw invalid("mapping_changed");
                } else if (prior.targetState() != ProjectImportMappingManager.TargetState.AVAILABLE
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
        Map<String, JSONObject> actual = new HashMap<>(); Set<String> tombstoneIds = new HashSet<>(), tombstoneRemotes = new HashSet<>();
        for (Object value : tree == null || tree.getJSONArray("nodes") == null ? new JSONArray() : tree.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value; if (actual.put(node.getString("id"), node) != null) throw invalid("domain_invalid");
        }
        for (Object value : tree == null || tree.getJSONArray("tombstones") == null ? new JSONArray() : tree.getJSONArray("tombstones")) {
            JSONObject tombstone = (JSONObject) value; tombstoneIds.add(tombstone.getString("id")); if (tombstone.getString("remoteId") != null) tombstoneRemotes.add(tombstone.getString("remoteId"));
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
                if (tombstoneIds.contains(id) || remote != null && tombstoneRemotes.contains(remote)) throw invalid("target_changed");
                JSONObject old = actual.get(id); ObjectAction action = actions.get(definition.sourceKey());
                if (action.decision() == Decision.CREATE && old != null || action.decision() == Decision.UPDATE && old == null) throw invalid("target_changed");
                JSONObject node = old == null ? new JSONObject() : JSON.parseObject(old.toJSONString());
                if (changed(action)) {
                    for (String field : NODE_CONTROLS) incoming.remove(field); node.putAll(incoming);
                    if ((node.getString("parentId") == null || node.getString("parentId").isBlank()) && plan.targetDirectoryId() != null) node.put("parentId", plan.targetDirectoryId());
                }
                node.put("id", id);
                long now = System.currentTimeMillis();
                if (old == null) { node.put("createdAt", now); node.put("createdBy", user.getUserCode()); }
                node.put("updatedAt", now); node.put("updatedBy", user.getUserCode());
                if ("file-node".equals(definition.sourceKey().kind()) && written.contains(artifactKey(node))) node.put("contentRevision", nextRevision);
                WorkspaceSyncOperation operation = new WorkspaceSyncOperation(); operation.setKind("metadata"); operation.setNodeId(id); operation.setRemoteId(node.getString("remoteId")); operation.setFileType(node.getString("fileType")); operation.setNode(node);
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
        String type = node.getString("fileType"), remote = node.getString("remoteId");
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
