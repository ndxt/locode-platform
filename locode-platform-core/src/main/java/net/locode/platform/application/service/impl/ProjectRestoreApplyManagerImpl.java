package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** 真实内部原键恢复。外部编排负责固定Git SHA、两个持久包和DB_APPLIED后的前进提交。 */
@Service("projectRestoreApplyManager")
public class ProjectRestoreApplyManagerImpl implements ProjectRestoreApplyManager {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private ProjectImportBindingVerifier verifier;
    @Autowired private ProjectImportNativeTargetLoader targets;
    @Autowired private ProjectRestoreDraftWriter writer;
    @Autowired private ApplicationVersionOperationManager operations;
    @Autowired private ProjectSnapshotManager snapshots;
    @Autowired private DataServiceDao services;
    private static final Set<String> GLOBAL = Set.of("service", "catalog", "rule", "formula");
    private static final Set<String> VIRTUAL = Set.of("directory", "file-node");

    @Override
    @Transactional(readOnly = true)
    public FrozenPlan prepare(String applicationId, ProjectArchivePackage source, ProjectArchivePackage protection, UserInfo user) {
        ApplicationInfo application = applications.getObjectById(applicationId);
        if (application == null || user == null || !"T".equals(application.getAppStatus())) throw blocked("APPLICATION_UNAVAILABLE", null);
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, user.getUserCode());
        assertArchive(application, source); assertArchive(application, protection);
        if (!Objects.equals(application.getProjectRevision().toString(), protection.manifest().getString("captureRevision"))) throw blocked("PROTECTION_REVISION_CHANGED", null);
        List<ProjectImportDefinition> sourceRows = definitions(source), protectedRows = definitions(protection);
        Map<TypedKey, ProjectImportDefinition> desired = writable(sourceRows), before = writable(protectedRows);
        validateWorkspace(desired);
        Set<TypedKey> keys = new LinkedHashSet<>(before.keySet()); keys.addAll(desired.keySet());
        List<TypedKey> nativeKeys = keys.stream().filter(ProjectRestoreApplyManagerImpl::nativeKind).toList();
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> actual = targets.loadNativeTargets(application, nativeKeys);
        Map<TypedKey, JSONObject> nativeBodies = writer.loadBusinessBodies(before.keySet().stream()
                .filter(ProjectRestoreApplyManagerImpl::nativeKind).filter(key -> !VIRTUAL.contains(key.kind())).toList(), false);
        List<Change> changes = new ArrayList<>();
        for (TypedKey key : keys.stream().sorted(Comparator.comparing(ProjectRestoreApplyManagerImpl::token)).toList()) {
            ProjectImportDefinition wanted = desired.get(key), previous = before.get(key);
            String digest = targetDigest(application, key, actual, false);
            if (nativeKind(key)) {
                var proof = actual.get(key);
                if (proof == null || !proof.keyCapacityVerified() || proof.existing() && (!proof.authorized() || proof.definitions().isEmpty())) throw blocked("ORIGINAL_KEY_OCCUPIED", key);
            }
            Decision decision = wanted == null ? Decision.REMOVE : previous == null ? Decision.CREATE : businessDigest(wanted).equals(businessDigest(previous)) ? Decision.REUSE : Decision.UPDATE;
            changes.add(new Change(key, decision, digest));
            if (previous != null && nativeKind(key) && !VIRTUAL.contains(key.kind())) {
                var proof = actual.get(key); List<ProjectImportDefinition> current = proof == null ? List.of() : ProjectImportNativeTargetLoader.currentDefinitions(proof.definitions());
                if (current.stream().noneMatch(value -> value.state().equals(previous.state()) && businessDigest(nativeBusinessDefinition(value, nativeBodies.get(key))).equals(businessDigest(previous)))) throw blocked("PROTECTION_CONTENT_CHANGED", key);
            }
        }
        List<ProjectImportDefinition> evidence = evidence(sourceRows, protectedRows);
        List<Binding> bindings = bindings(application, source, evidence, actual, changes, user);
        writer.assertSafeChanges(application, changes, desired, user, false);
        return new FrozenPlan(null, application.getProjectIdentity(), application.getProjectRevision(), application.getGeneration(), source, protection, changes, bindings);
    }

    @Override
    @Transactional
    public JSONObject apply(String applicationId, FrozenPlan plan, UserInfo user) {
        if (plan == null || plan.operationId() == null || !plan.operationId().matches("[A-Za-z0-9_-]{22}") || user == null) throw blocked("PLAN_INVALID", null);
        return gate.execute(applicationId, plan.expectedGeneration().toString(), user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
            JSONObject result = applyLocked(applicationId, plan, user), state = gate.projectState(applicationId);
            result.put("appliedRevision", state.getString("projectRevision")); result.put("appliedGeneration", state.getString("generation"));
            result.put("projectRevision", state.getString("projectRevision")); result.put("generation", state.getString("generation"));
            ProjectArchivePackage applied = snapshots.captureInVersionTransaction(applicationId, user);
            JSONObject checkpoint = ProjectRestoreAppliedArchiveSupport.checkpoint(applied);
            checkpoint.put("restorePlanDigest", plan.digest()); checkpoint.put("sourceContentDigest", plan.sourceArchive().manifest().getString("contentDigest"));
            checkpoint.put("protectionContentDigest", plan.protectionArchive().manifest().getString("contentDigest"));
            result.put("restoreContentDigest", applied.manifest().getString("contentDigest"));
            operations.recordDbApplied(applicationId, plan.operationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY, checkpoint, result, user);
            return result;
        });
    }

    private JSONObject applyLocked(String applicationId, FrozenPlan plan, UserInfo user) {
        ApplicationInfo application = applications.getApplicationForUpdate(applicationId);
        if (application == null || !Objects.equals(application.getProjectIdentity(), plan.expectedProjectIdentity()) || !Objects.equals(application.getProjectRevision(), plan.expectedProjectRevision())
                || !Objects.equals(application.getGeneration(), plan.expectedGeneration())) throw blocked("TARGET_CHANGED", null);
        assertArchive(application, plan.sourceArchive()); assertArchive(application, plan.protectionArchive());
        List<ProjectImportDefinition> source = definitions(plan.sourceArchive()), protection = definitions(plan.protectionArchive());
        List<ProjectImportDefinition> evidence = evidence(source, protection); Map<TypedKey, ProjectImportDefinition> desired = writable(source), before = writable(protection);
        validateWorkspace(desired); validateChangeList(plan.changes(), desired, before);
        ProjectImportBindingVerifier currentVerifier = verifier.lockForImport(application, evidence, plan.bindings());
        writer.lockRows(application, plan.changes().stream().map(Change::objectKey).filter(value -> !"application".equals(value.kind()) && !VIRTUAL.contains(value.kind())).toList());
        requireOperation(operations.getInternal(applicationId, plan.operationId(), user), plan, application);
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> actual = targets.loadNativeTargets(application, plan.changes().stream().map(Change::objectKey).filter(ProjectRestoreApplyManagerImpl::nativeKind).toList(), true);
        for (Change change : plan.changes()) if (!Objects.equals(change.expectedTargetDigest(), targetDigest(application, change.objectKey(), actual, true))) throw blocked("TARGET_CONTENT_CHANGED", change.objectKey());
        Map<TypedKey, JSONObject> nativeBodies = writer.loadBusinessBodies(before.keySet().stream()
                .filter(ProjectRestoreApplyManagerImpl::nativeKind).filter(key -> !VIRTUAL.contains(key.kind())).toList(), true);
        for (var entry : before.entrySet()) if (nativeKind(entry.getKey()) && !VIRTUAL.contains(entry.getKey().kind())
                && !businessDigest(nativeBusinessDefinition(entry.getValue(), nativeBodies.get(entry.getKey()))).equals(businessDigest(entry.getValue())))
            throw blocked("TARGET_CONTENT_CHANGED", entry.getKey());
        writer.assertSafeChanges(application, plan.changes(), desired, user, true);
        // 只恢复项目关联，原ResourceAdmin权限在写前核实；后续证明失败时所有关联写同事务回滚。
        for (Change change : plan.changes()) if ("resource-binding".equals(change.objectKey().kind()) && Set.of(Decision.CREATE, Decision.UPDATE).contains(change.decision()))
            writer.write(application, desired.get(change.objectKey()), user);
        Map<TypedKey, BindingProof> proofs = currentVerifier.proveBindings(application, user, evidence, plan.bindings());
        assertProofs(plan.bindings(), proofs, false, application, desired, user);
        List<Change> removals = plan.changes().stream().filter(value -> value.decision() == Decision.REMOVE && !"resource-binding".equals(value.objectKey().kind()))
                .sorted(Comparator.comparingInt(value -> -order(value.objectKey()))).toList();
        for (Change change : removals) writer.remove(application, change.objectKey());
        // Remove bindings only after the old authorized table/role proof and safe removals have
        // succeeded. Removing them before proof would invalidate this operation's own evidence.
        for (Change change : plan.changes()) if ("resource-binding".equals(change.objectKey().kind()) && change.decision() == Decision.REMOVE)
            writer.remove(application, change.objectKey());
        for (Change change : plan.changes().stream().filter(value -> Set.of(Decision.CREATE, Decision.UPDATE).contains(value.decision()))
                .filter(value -> !"resource-binding".equals(value.objectKey().kind()) && !workspace(desired.get(value.objectKey()))).sorted(Comparator.comparingInt(value -> order(value.objectKey()))).toList())
            writer.write(application, desired.get(change.objectKey()), user);
        boolean changed = plan.changes().stream().anyMatch(value -> value.decision() != Decision.REUSE);
        if (changed) {
            writer.validateRuntimePages(application);
            ProjectImportDefinition workspace = desired.values().stream().filter(ProjectRestoreApplyManagerImpl::workspace).findFirst().orElseThrow(() -> blocked("WORKSPACE_MISSING", null));
            ProjectImportDefinition oldWorkspace = before.values().stream().filter(ProjectRestoreApplyManagerImpl::workspace).findFirst().orElse(null);
            writer.writeWorkspace(application, workspace, rebuildWorkspace(workspace.body().getString("docContent"), oldWorkspace == null ? null : oldWorkspace.body().getString("docContent"), applicationId, user), user);
            gate.markChanged(applicationId);
            Set<String> permissionTargets = new HashSet<>(); for (Change change : plan.changes()) if ("role".equals(change.objectKey().kind()) && change.objectKey().key().containsKey("optApiId")) permissionTargets.add(change.objectKey().key().getString("optApiId"));
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() { @Override public void afterCommit() { permissionTargets.forEach(SecurityMetadata::evictRolePowerCache); } });
        }
        JSONObject counts = new JSONObject(); for (Decision decision : Decision.values()) counts.put(decision.name(), plan.changes().stream().filter(value -> value.decision() == decision).count());
        return JSONObject.of("operationId", plan.operationId(), "restorePlanDigest", plan.digest(), "sourceContentDigest", plan.sourceArchive().manifest().getString("contentDigest"),
                "protectionContentDigest", plan.protectionArchive().manifest().getString("contentDigest"), "changed", changed, "objects", plan.changes().size(), "counts", counts);
    }

    private List<Binding> bindings(ApplicationInfo app, ProjectArchivePackage archive, List<ProjectImportDefinition> evidence,
                                   Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> actual, List<Change> changes, UserInfo user) {
        Map<TypedKey, List<ProjectImportDefinition>> grouped = group(evidence); Map<String, TypedKey> tokens = new HashMap<>(); grouped.keySet().forEach(value -> tokens.put(value.kind() + ":" + value.portableKey(), value));
        Map<TypedKey, Map<String, String>> versions = new HashMap<>(); Set<TypedKey> external = new HashSet<>();
        for (Object value : archive.manifest().getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value, object = dependency.getJSONObject("toObjectKey"); String kind = object.getString("kind");
            TypedKey key = tokens.get(kind + ":" + object.getString("portableKey"));
            if ("external-file".equals(kind)) {
                String id = object.getString("portableKey"); if (id.startsWith("sha256:")) throw blocked("EXTERNAL_FILE_KEY_UNAVAILABLE", null);
                key = TypedKey.of("external-file", JSONObject.of("fileId", id)); external.add(key);
            }
            String version = dependency.getString("version"); if (key != null && version != null) versions.computeIfAbsent(key, ignored -> new HashMap<>()).put(version, version);
        }
        Set<TypedKey> changed = new HashSet<>(); changes.stream().filter(value -> value.decision() != Decision.REUSE).forEach(value -> changed.add(value.objectKey()));
        List<Binding> first = new ArrayList<>(); Set<TypedKey> candidates = new LinkedHashSet<>(grouped.keySet()); candidates.addAll(external);
        for (TypedKey key : candidates) {
            if (Set.of("application", "resource-binding").contains(key.kind()) || workspace(grouped.getOrDefault(key, List.of()).stream().findFirst().orElse(null))) continue;
            boolean global = GLOBAL.contains(key.kind()), file = "external-file".equals(key.kind()); var nativeTarget = actual.get(key);
            if (!global && !file && nativeTarget == null) nativeTarget = targets.loadNativeTargets(app, List.of(key)).get(key);
            boolean exists = global || file || nativeTarget != null && nativeTarget.existing();
            String digest = global ? ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(grouped.get(key).get(0).body())) : file ? "0".repeat(64) : nativeTarget == null ? null : nativeTarget.contentDigest();
            String access = changed.contains(key) && !global && !file ? "W" : "R";
            first.add(new Binding(key, key, global ? "RESOURCE" : file ? "EXTERNAL_FILE" : exists ? "EXISTING" : "NEW", access, exists ? digest : null, versions.getOrDefault(key, Map.of())));
        }
        Map<TypedKey, BindingProof> proof = verifier.proveBindings(app, user, evidence, first);
        assertProofs(first, proof, true, app, writable(evidence), user);
        List<Binding> result = new ArrayList<>(); for (Binding binding : first) {
            BindingProof row = proof.get(binding.source()); result.add(new Binding(binding.source(), binding.target(), binding.mode(), binding.requiredAccess(), "NEW".equals(binding.mode()) ? null : row.contentDigest(), binding.exactVersions()));
        }
        return List.copyOf(result);
    }

    private void assertProofs(List<Binding> bindings, Map<TypedKey, BindingProof> proofs, boolean preview, ApplicationInfo app, Map<TypedKey, ProjectImportDefinition> desired, UserInfo user) {
        for (Binding binding : bindings) {
            BindingProof proof = proofs.get(binding.source());
            boolean grant = preview && proof != null && (!proof.authorized() || "W".equals(binding.requiredAccess()) && !"W".equals(proof.allowedAccess()))
                    && grantableResourceBinding(app, desired, binding, proof, user);
            if (proof == null || !proof.target().equals(binding.target()) || !proof.keyCapacityVerified() || !proof.authorized() && !grant
                    || !"NEW".equals(binding.mode()) && (!proof.existing() || proof.contentDigest() == null)
                    || "NEW".equals(binding.mode()) && proof.existing()
                    || !preview && !"NEW".equals(binding.mode()) && !Objects.equals(binding.expectedTargetDigest(), proof.contentDigest())
                    || "W".equals(binding.requiredAccess()) && !"W".equals(proof.allowedAccess()) && !grant
                    || GLOBAL.contains(binding.source().kind()) && !proof.compatible()
                    || !proof.exactVersions().entrySet().containsAll(binding.exactVersions().entrySet())) throw blocked("DEPENDENCY_UNPROVEN", binding.source());
        }
    }
    private boolean grantableResourceBinding(ApplicationInfo app, Map<TypedKey, ProjectImportDefinition> desired, Binding binding, BindingProof proof, UserInfo user) {
        if (proof == null || !Set.of("service", "table").contains(binding.source().kind())) return false;
        ProjectImportDefinition table = desired.get(binding.source());
        String serviceId = "service".equals(binding.source().kind()) ? binding.target().key().getString("serviceId")
                : table == null ? null : table.body().getString("serviceId");
        if (serviceId == null) return false;
        boolean desiredBinding = desired.values().stream().anyMatch(value -> "resource-binding".equals(value.sourceKey().kind())
                && serviceId.equals(value.body().getString("resourceId")) && "1".equals(value.body().getString("resourceType"))
                && (!"W".equals(binding.requiredAccess()) || "W".equals(value.body().getString("associationType"))));
        if (!desiredBinding) return false; SecurityMetadata.assertResourceAdmin(app.getTopUnit(), user.getUserCode());
        var actual = services.getDataServiceById(serviceId); return actual != null && app.getTopUnit().equals(actual.getTopUnit());
    }

    private String targetDigest(ApplicationInfo app, TypedKey key, Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> actual, boolean currentRead) {
        if ("application".equals(key.kind())) return ProjectImportNativeTargetLoader.portableDigest("application", List.of(ProjectImportDefinition.of("application", key.key(), "CURRENT", null, "PROJECT", null, ProjectRestoreDraftWriter.applicationBody(app))));
        if ("resource-binding".equals(key.kind())) {
            var domain = writer.domain(key); var rows = ProjectImportNativeKeys.load(domain.dao(), List.of(key), domain.fields(), currentRead);
            if (!rows.fits().contains(key)) throw blocked("ORIGINAL_KEY_CAPACITY", key);
            List<JSONObject> values = rows.rows().getOrDefault(key, List.of()); if (values.isEmpty()) return null;
            if (values.size() != 1 || !app.getApplicationId().equals(values.get(0).getString("applicationId")) || !app.getTopUnit().equals(values.get(0).getString("topUnit"))) throw blocked("ORIGINAL_KEY_OCCUPIED", key);
            return ProjectImportNativeTargetLoader.portableDigest(key.kind(), List.of(ProjectImportDefinition.of(key.kind(), key.key(), "CURRENT", null, "PROJECT", null, values.get(0))));
        }
        var target = actual.get(key); if (target == null || !target.keyCapacityVerified() || target.existing() && (!target.authorized() || target.definitions().isEmpty())) throw blocked("ORIGINAL_KEY_OCCUPIED", key);
        return target.contentDigest();
    }

    private static List<ProjectImportDefinition> definitions(ProjectArchivePackage archive) {
        return ProjectArchiveIO.decodeDefinitions(archive).stream().map(value -> new ProjectImportDefinition(
                TypedKey.of(value.objectKey().getString("kind"), value.sourceKey()), value.state(), value.version(), value.scope(), null,
                new String(ProjectArchiveSupport.canonicalBytes(value.body()), StandardCharsets.UTF_8))).toList();
    }
    private static ProjectImportDefinition nativeBusinessDefinition(ProjectImportDefinition value, JSONObject body) {
        if (body == null) throw blocked("PROTECTION_CONTENT_CHANGED", value.sourceKey());
        // Read the full actual native row instead of the portable proof's lossy JSON rendering.
        // This retains null columns and nested null members while the original fingerprints stay intact.
        return new ProjectImportDefinition(value.sourceKey(), value.state(), value.version(), value.scope(), value.fileType(),
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8));
    }
    private static Map<TypedKey, List<ProjectImportDefinition>> group(List<ProjectImportDefinition> definitions) {
        Map<TypedKey, List<ProjectImportDefinition>> result = new LinkedHashMap<>(); definitions.forEach(value -> result.computeIfAbsent(value.sourceKey(), ignored -> new ArrayList<>()).add(value)); return result;
    }
    static Map<TypedKey, ProjectImportDefinition> writable(List<ProjectImportDefinition> definitions) {
        Map<TypedKey, ProjectImportDefinition> result = new LinkedHashMap<>();
        group(definitions).forEach((key, values) -> {
            for (ProjectImportDefinition value : ProjectImportNativeTargetLoader.currentDefinitions(values)) {
                if (!"PROJECT".equals(value.scope()) || Set.of("ontology", "relation").contains(key.kind()) || GLOBAL.contains(key.kind())
                        || Set.of("page", "api", "flow", "table").contains(key.kind()) && !"DRAFT".equals(value.state())
                        || "document".equals(key.kind()) && ApplicationDocument.DOC_TYPE_TEST_STATS.equals(value.body().getString("docType"))) continue;
                if (result.putIfAbsent(key, value) != null) throw blocked("MULTIPLE_CURRENT_DEFINITIONS", key);
            }
        }); return result;
    }
    private static List<ProjectImportDefinition> evidence(List<ProjectImportDefinition> source, List<ProjectImportDefinition> protection) {
        Set<TypedKey> keys = new HashSet<>(); source.forEach(value -> keys.add(value.sourceKey())); List<ProjectImportDefinition> result = new ArrayList<>(source); protection.stream().filter(value -> !keys.contains(value.sourceKey())).forEach(result::add); return List.copyOf(result);
    }
    private static void assertArchive(ApplicationInfo app, ProjectArchivePackage archive) {
        if (archive == null) throw blocked("ARCHIVE_REQUIRED", null); ProjectArchiveIO.validate(archive); JSONObject manifest = archive.manifest();
        if (!"FULL".equals(manifest.getString("packageScope")) || !"DRAFT".equals(manifest.getString("snapshotType")) || !app.getApplicationId().equals(manifest.getString("sourceApplicationId"))
                || !app.getTopUnit().equals(manifest.getString("sourceTopUnit")) || !app.getProjectIdentity().equals(manifest.getString("sourceProjectIdentity"))) throw blocked("SAME_PROJECT_FULL_DRAFT_REQUIRED", null);
    }
    private static void validateChangeList(List<Change> changes, Map<TypedKey, ProjectImportDefinition> desired, Map<TypedKey, ProjectImportDefinition> before) {
        Set<TypedKey> keys = new HashSet<>(before.keySet()); keys.addAll(desired.keySet()); if (!keys.equals(new HashSet<>(changes.stream().map(Change::objectKey).toList()))) throw blocked("CHANGE_LIST_INVALID", null);
        for (Change change : changes) {
            var wanted = desired.get(change.objectKey()); var previous = before.get(change.objectKey()); Decision expected = wanted == null ? Decision.REMOVE : previous == null ? Decision.CREATE : businessDigest(wanted).equals(businessDigest(previous)) ? Decision.REUSE : Decision.UPDATE;
            if (change.decision() != expected) throw blocked("CHANGE_LIST_INVALID", change.objectKey());
        }
    }
    static String businessDigest(ProjectImportDefinition value) {
        JSONObject body = value.body(); for (String field : List.of("creator", "createTime", "lastUpdator", "lastUpdateTime", "allotUser", "allotTime")) body.remove(field);
        if ("api".equals(value.sourceKey().kind())) { body.remove("lastRunTime"); body.remove("nextRunTime"); }
        normalizePublicationTime(value, body);
        // A capture represents null native provenance as its own key without writing the source DB.
        // Use that same projection for business comparison; portable target proofs still detect design/provenance drift.
        String sourceId = ProjectImportSourceIdentity.sourceId(value.sourceKey(), List.of(value));
        if (sourceId != null) body.put("sourceId", sourceId);
        if (VIRTUAL.contains(value.sourceKey().kind())) NODE_CONTROLS.forEach(body::remove);
        if (workspace(value)) body.put("docContent", workspaceBusiness(body.getString("docContent")));
        return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(JSONObject.of("state", value.state(), "body", body)));
    }
    private static void normalizePublicationTime(ProjectImportDefinition value, JSONObject body) {
        String kind = value.sourceKey().kind();
        String field = "flow".equals(kind) ? "flowPublishTime" : Set.of("api", "page").contains(kind) ? "publishTime" : null;
        if (field == null || body.get(field) == null) return;
        // Compare the declared native Date value; retain archive text and all other fields unchanged.
        Date date = switch (kind) {
            case "api" -> "DRAFT".equals(value.state()) ? body.toJavaObject(OptApiDraft.class).getPublishTime() : body.toJavaObject(OptApiInfo.class).getPublishTime();
            case "page" -> "DRAFT".equals(value.state()) ? body.toJavaObject(PageDraft.class).getPublishTime() : body.toJavaObject(PageDefine.class).getPublishTime();
            case "flow" -> body.toJavaObject(FlowInfo.class).getFlowPublishTime();
            default -> throw blocked("DEFINITION_DATE_INVALID", value.sourceKey());
        };
        if (date == null) throw blocked("DEFINITION_DATE_INVALID", value.sourceKey());
        body.put(field, date.getTime());
    }
    private static boolean nativeKind(TypedKey key) { return !Set.of("application", "resource-binding").contains(key.kind()); }
    private static boolean workspace(ProjectImportDefinition value) { return value != null && "document".equals(value.sourceKey().kind()) && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(value.body().getString("docType")); }
    private static int order(TypedKey key) { return switch (key.kind()) { case "application", "resource-binding" -> 0; case "module" -> 1; case "role" -> key.key().size() == 1 ? 2 : 6; case "table", "data-scope", "flow-role", "flow-organize", "flow-stage", "flow-variable" -> 3; case "page", "api", "flow" -> 4; case "document" -> 5; default -> 7; }; }
    private static String token(TypedKey key) { return key.kind() + ":" + key.keyJson(); }
    private static void requireOperation(ApplicationVersionOperation operation, FrozenPlan plan, ApplicationInfo application) {
        if (operation == null || operation.getType() != ApplicationVersionOperation.Type.RESTORE || operation.getState() != ApplicationVersionOperation.State.RUNNING
                || operation.getPhase() != ApplicationVersionOperation.Phase.ARTIFACT_READY || !plan.expectedProjectIdentity().equals(operation.getProjectIdentity())
                || !plan.expectedProjectRevision().equals(operation.getExpectedRevision()) || !plan.expectedGeneration().equals(operation.getExpectedGeneration())
                || !plan.sourceArchive().manifest().getString("contentDigest").equals(operation.getContentDigest()) || operation.getFrozenInputJson() == null
                || !(operation.getFrozenInputJson().get("configRevision") instanceof String configRevision) || !configRevision.matches("0|[1-9][0-9]*")
                || application.getGitConfigRevision() == null || !application.getGitConfigRevision().toString().equals(configRevision)
                || !plan.digest().equals(FrozenPlan.fromFacts(operation.getFrozenInputJson().getJSONObject("restorePlan"), plan.sourceArchive(), plan.protectionArchive()).digest())) throw blocked("OPERATION_CHANGED", null);
    }
    private static final List<String> NODE_CONTROLS = List.of("createdAt", "createdBy", "updatedAt", "updatedBy", "nodeRevision", "contentRevision", "outbox", "dirty", "syncStatus", "receipt", "archiveSources");
    private static JSONObject workspaceBusiness(String content) {
        JSONObject body = JSON.parseObject(content); if (body == null || body.getJSONObject("fileTree") == null) throw blocked("WORKSPACE_INVALID", null);
        for (String field : List.of("workspaceSync", "outbox", "receipt", "archiveSources")) body.remove(field);
        JSONObject tree = body.getJSONObject("fileTree"); for (String field : List.of("updatedAt", "updatedBy", "archiveSources")) tree.remove(field);
        for (String list : List.of("nodes", "tombstones")) if (tree.getJSONArray(list) != null) for (Object value : tree.getJSONArray(list)) NODE_CONTROLS.forEach(((JSONObject) value)::remove);
        return body;
    }
    private static void validateWorkspace(Map<TypedKey, ProjectImportDefinition> desired) {
        ProjectImportDefinition document = desired.values().stream().filter(ProjectRestoreApplyManagerImpl::workspace).findFirst().orElseThrow(() -> blocked("WORKSPACE_MISSING", null));
        JSONObject tree = workspaceBusiness(document.body().getString("docContent")).getJSONObject("fileTree"); JSONArray nodes = tree.getJSONArray("nodes"); WorkspaceFilePaths.paths(nodes);
        Set<TypedKey> active = new HashSet<>(); for (Object value : nodes) {
            JSONObject node = (JSONObject) value; if ("file".equals(node.getString("type"))) {
                String kind = WorkspaceReferences.family(node.getString("fileType")); String field = switch (kind) { case "page" -> "pageId"; case "api" -> "optApiId"; case "flow" -> "flowCode"; default -> "docId"; };
                TypedKey key = TypedKey.of(kind, JSONObject.of(field, node.getString("remoteId")));
                ProjectImportDefinition draft = desired.get(key);
                if (draft == null || Boolean.TRUE.equals(draft.body().get("deleted"))) throw blocked("ACTIVE_NODE_WITHOUT_DRAFT", key);
                active.add(key);
            }
        }
        for (ProjectImportDefinition value : desired.values()) if (Set.of("page", "api", "flow").contains(value.sourceKey().kind())
                && !Boolean.TRUE.equals(value.body().get("deleted")) && !active.contains(value.sourceKey())) throw blocked("ACTIVE_DRAFT_NODE_REPAIR_REQUIRED", value.sourceKey());
    }
    static String rebuildWorkspace(String source, String previous, String appId, UserInfo user) {
        JSONObject body = workspaceBusiness(source); JSONObject old = previous == null ? new JSONObject() : JSON.parseObject(previous), oldSync = old == null ? null : old.getJSONObject("workspaceSync");
        long revision = 0; try { if (oldSync != null && oldSync.getString("revision") != null) revision = Long.parseLong(oldSync.getString("revision")); revision = Math.addExact(revision, 1); } catch (RuntimeException error) { throw blocked("WORKSPACE_REVISION_INVALID", null); }
        String next = Long.toString(revision); long now = System.currentTimeMillis(); JSONObject tree = body.getJSONObject("fileTree"); tree.put("applicationId", appId);
        for (String list : List.of("nodes", "tombstones")) if (tree.getJSONArray(list) != null) for (Object value : tree.getJSONArray(list)) {
            JSONObject node = (JSONObject) value; NODE_CONTROLS.forEach(node::remove); node.put("createdAt", now); node.put("createdBy", user.getUserCode()); node.put("updatedAt", now); node.put("updatedBy", user.getUserCode()); node.put("nodeRevision", next);
            if ("file".equals(node.getString("type"))) node.put("contentRevision", next);
        }
        body.put("workspaceSync", JSONObject.of("protocolVersion", 2, "mode", "v2", "revision", next, "minRetainedRevision", next, "changes", new JSONArray(), "recentOperations", new JSONArray(), "updatedAt", new Date().toInstant().toString(), "updatedBy", user.getUserCode()));
        return JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue);
    }
    private static com.centit.support.common.ObjectException blocked(String code, TypedKey key) { return ProjectRestoreDraftWriter.blocked(code, key); }
}
