package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportApplyManager.*;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.service.ProjectImportMappingManager.ResolvedMapping;
import net.locode.platform.application.service.ProjectImportMappingManager.TargetState;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

/** Same source identity resolves only trusted mappings. New project identities are allocated once per frozen plan. */
@Service("projectImportPlanManager")
public class ProjectImportPlanManagerImpl implements ProjectImportPlanManager {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ModuleInfoDao modules;
    @Autowired private ProjectExchangeManager exchange;
    @Autowired private ProjectSnapshotManager snapshots;
    @Autowired private ProjectImportMappingManager mappings;
    @Autowired private ProjectImportNativeTargetLoader targets;
    @Autowired private ProjectImportBindingVerifier verifier;
    @Autowired private ProjectImportReferenceManager references;
    private static final Set<String> FIELDS = Set.of("uploadId", "selection", "targetDirectoryId", "moduleBindings", "resourceBindings", "confirmedUpdateKeys", "expectedRevision", "expectedGeneration");
    private static final Set<String> RESOURCES = Set.of("service", "catalog", "rule", "formula", "external-file");
    private static final long TTL = 30 * 60 * 1000L;
    private final Map<String, Entry> plans = new LinkedHashMap<>();
    private record Entry(String id, String owner, String tenant, String applicationId, FrozenPlan plan, boolean executable, long expires, long bytes) { }
    private record Choice(TypedKey target) { }

    @Override
    public JSONObject plan(String appId, JSONObject body, UserInfo user) {
        if (body == null || !(body.get("uploadId") instanceof String uploadId)) throw error("input");
        return planArchive(appId, body, exchange.uploadedArchive(appId, uploadId, user), user);
    }

    @Override
    public JSONObject planArchive(String appId, JSONObject body, ProjectArchivePackage uploaded, UserInfo user) {
        ApplicationInfo app = authorized(appId, user);
        if (body == null || !body.keySet().equals(FIELDS) || !(body.get("uploadId") instanceof String uploadId)
                || !(body.get("selection") instanceof JSONObject selection) || !(body.get("moduleBindings") instanceof JSONArray moduleChoices)
                || !(body.get("resourceBindings") instanceof JSONArray resourceChoices) || !(body.get("confirmedUpdateKeys") instanceof JSONArray confirmations)
                || body.get("targetDirectoryId") != null && !(body.get("targetDirectoryId") instanceof String)) throw error("input");
        long revision = revision(body.get("expectedRevision")), generation = revision(body.get("expectedGeneration"));
        if (app.getProjectRevision() != revision || app.getGeneration() != generation) throw error("stale");
        ProjectArchivePackage archive = snapshots.selectArchive(uploaded, selection(uploaded, selection), user.getUserCode());
        List<TypedKey> selected = archive.manifest().getJSONArray("objects").stream().map(value -> {
            JSONObject row = (JSONObject) value; return TypedKey.of(row.getJSONObject("objectKey").getString("kind"), row.getJSONObject("sourceKey"));
        }).toList();
        List<ProjectImportDefinition> candidates = ProjectImportDraftSource.candidates(archive, selected);
        Map<TypedKey, List<ProjectImportDefinition>> definitions = group(candidates);
        Map<TypedKey, String> requiredResources = new LinkedHashMap<>();
        Map<TypedKey, String> requiredProjects = new LinkedHashMap<>();
        for (ProjectImportDefinition definition : candidates) if (ProjectImportDraftSource.externalRole(definition))
            requiredProjects.put(definition.sourceKey(), "R");
        for (ProjectImportDefinition definition : candidates) if (!ProjectImportDraftSource.context(definition)) {
            SnapshotDefinition nativeRow = new SnapshotDefinition(definition.sourceKey().kind(), definition.sourceKey().key(), definition.state(), definition.version(), definition.fileType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeRow)) if (RESOURCES.contains(reference.kind())) {
                TypedKey key = TypedKey.of(reference.kind(), reference.sourceKey()); String access = ProjectSnapshotReferences.requiredResourceAccess(nativeRow, reference);
                requiredResources.merge(key, access, (a, b) -> "W".equals(a) || "W".equals(b) ? "W" : "R");
            } else if (Set.of("page", "api", "flow", "role").contains(reference.kind())) {
                TypedKey key = TypedKey.of(reference.kind(), reference.sourceKey());
                if (!definitions.containsKey(key)) requiredProjects.put(key, "R");
            }
        }
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(uploaded)) {
            if ("service".equals(row.objectKey().getString("kind")) && "D".equals(row.body().getString("serviceType")))
                requiredResources.putIfAbsent(TypedKey.of("service", row.sourceKey()), "R");
        }
        Set<TypedKey> choiceSources = new HashSet<>(definitions.keySet()); choiceSources.addAll(requiredResources.keySet()); choiceSources.addAll(requiredProjects.keySet());
        Map<TypedKey, Choice> choices = new LinkedHashMap<>();
        choices(moduleChoices, choiceSources, true, choices); choices(resourceChoices, choiceSources, false, choices);
        Set<TypedKey> confirmed = requestedKeys(confirmations, selected);
        List<TypedKey> writes = definitions.keySet().stream().filter(key -> !RESOURCES.contains(key.kind())
                && !ProjectImportDraftSource.context(definitions.get(key).get(0))).toList();
        List<ResolvedMapping> known = mappings.resolveMappings(appId, app.getProjectIdentity(), archive.manifest().getString("sourceProjectIdentity"),
                writes.stream().map(TypedKey::projectMappingKey).toList(), targets);
        Map<TypedKey, ResolvedMapping> resolved = new LinkedHashMap<>();
        known.forEach(value -> resolved.put(new TypedKey(value.sourceKey().kind(), value.sourceKey().keyJson()), value));
        JSONArray diagnostics = new JSONArray();
        Map<TypedKey, TypedKey> targetKeys = new LinkedHashMap<>(); Set<TypedKey> bound = new HashSet<>(), rebindings = new HashSet<>();
        Map<TypedKey, SourceIdentity> sourceIdentities = new LinkedHashMap<>(); Set<String> sourceIdentityKeys = new HashSet<>();
        for (TypedKey key : writes) {
            ResolvedMapping prior = resolved.get(key); Choice choice = choices.get(key);
            boolean common = "module".equals(key.kind()) && "C".equals(definitions.get(key).get(0).body().getString("moduleType"));
            ProjectImportNativeTargetLoader.SourceIdentityTarget lineage = common ? null : targets.sourceIdentityTarget(app, key, definitions.get(key), false);
            if (lineage != null) {
                sourceIdentities.put(key, lineage.evidence());
                if (!sourceIdentityKeys.add(key.kind() + ":" + lineage.evidence().sourceId())) throw error("binding_conflict");
            }
            if (prior != null) {
                TypedKey target = new TypedKey(key.kind(), prior.mapping().getTargetKeyJson());
                if (prior.targetState() != TargetState.AVAILABLE) {
                    if (choice == null || choice.target().equals(target)) {
                        rebindDiagnostic(diagnostics, "rebind_target_required", key, target, choice == null ? null : choice.target());
                    } else {
                        rebindings.add(key); target = choice.target();
                        if (!confirmed.contains(key)) rebindDiagnostic(diagnostics, "rebind_confirmation_required", key,
                                new TypedKey(key.kind(), prior.mapping().getTargetKeyJson()), target);
                    }
                } else if (choice != null && !choice.target().equals(target)) throw error("binding_conflict");
                if (lineage != null && lineage.target() != null && !lineage.target().equals(target)) throw error("binding_conflict");
                if (lineage != null && !"table".equals(key.kind())) {
                    var actual = targets.loadNativeTargets(app, List.of(target)).get(target);
                    String actualSourceId = actual == null ? null : ProjectImportSourceIdentity.actualSourceId(key.kind(), actual.definitions());
                    if (actualSourceId != null && !actualSourceId.equals(lineage.evidence().sourceId())) throw error("binding_conflict");
                }
                targetKeys.put(key, target); bound.add(key);
            } else if (choice != null) {
                if (lineage != null && lineage.target() != null && !lineage.target().equals(choice.target())) throw error("binding_conflict");
                targetKeys.put(key, choice.target()); bound.add(key);
            }
            else if ("relation".equals(key.kind())) { targetKeys.put(key, key); bound.add(key); }
            else if (common) {
                targetKeys.put(key, TypedKey.of("module", JSONObject.of("moduleId", modules.requireCommonModuleId(appId)))); bound.add(key);
            } else if (lineage != null && lineage.target() != null) {
                targetKeys.put(key, lineage.target()); bound.add(key);
            } else if (key.key().size() == 1) {
                String field = key.key().keySet().iterator().next();
                targetKeys.put(key, lineage != null && !lineage.evidence().originalIdOccupied() ? key
                        : TypedKey.of(key.kind(), JSONObject.of(field, "document".equals(key.kind()) ? UuidOpt.getUuidAsString() : UuidOpt.getUuidAsString22())));
            }
        }
        for (TypedKey key : writes) if (!targetKeys.containsKey(key)) targetKeys.put(key, composite(key, definitions.get(key).get(0).body(), appId, targetKeys));
        for (TypedKey key : choices.keySet()) if (!writes.contains(key) && !requiredResources.containsKey(key) && !requiredProjects.containsKey(key)) throw error("binding_conflict");
        List<Binding> provisional = new ArrayList<>();
        for (TypedKey key : writes) provisional.add(new Binding(key, targetKeys.get(key), bound.contains(key) ? "EXISTING" : "NEW", "W", bound.contains(key) ? "0".repeat(64) : null));
        for (Map.Entry<TypedKey, String> resource : requiredResources.entrySet()) {
            TypedKey key = resource.getKey(); Choice choice = choices.get(key);
            if ("service".equals(key.kind()) && choice == null) throw error("binding_conflict");
            provisional.add(new Binding(key, choice == null ? key : choice.target(), "external-file".equals(key.kind()) ? "EXTERNAL_FILE" : "RESOURCE", resource.getValue(), "0".repeat(64)));
        }
        for (TypedKey key : requiredProjects.keySet()) {
            Choice choice = choices.get(key);
            boolean archivedExternalRole = definitions.getOrDefault(key, List.of()).stream().anyMatch(ProjectImportDraftSource::externalRole);
            if (choice != null || archivedExternalRole) provisional.add(new Binding(key, choice == null ? key : choice.target(), "EXISTING", "R", "0".repeat(64)));
        }
        ProjectImportBindingVerifier sourceVerifier = ProjectImportDraftSource.withSourceEvidence(archive, selected, verifier);
        Map<TypedKey, BindingProof> proofs = sourceVerifier.proveBindings(app, user, candidates, provisional);
        if (proofs == null) proofs = Map.of();
        List<Binding> bindings = new ArrayList<>();
        for (Binding binding : provisional) {
            BindingProof proof = proofs.get(binding.source()); String digest = "NEW".equals(binding.mode()) ? null : proof == null ? "0".repeat(64) : proof.contentDigest();
            if (!"NEW".equals(binding.mode()) && (digest == null || !digest.matches("[0-9a-f]{64}"))) digest = "0".repeat(64);
            bindings.add(new Binding(binding.source(), binding.target(), binding.mode(), binding.requiredAccess(), digest));
        }
        ProjectImportBindingIndex index = new ProjectImportBindingIndex(bindings);
        ProjectImportReferenceManager.Preflight checked = references.prepareReferences(appId, app.getProjectIdentity(), ProjectImportDraftSource.forPreflight(candidates, index), index, sourceVerifier, user);
        Map<TypedKey, ProjectImportReferenceManager.ConvertedDefinition> converted = new LinkedHashMap<>();
        checked.definitions().forEach(value -> converted.put(value.sourceKey(), value));
        Map<TypedKey, Boolean> convertedDraftChanges = new LinkedHashMap<>();
        List<TypedKey> draftSources = converted.keySet().stream().filter(key -> Set.of("module", "page", "api", "flow").contains(key.kind())
                && "EXISTING".equals(index.get(key).mode())
                && (resolved.get(key) == null || resolved.get(key).targetState() == TargetState.AVAILABLE)
                && !("module".equals(key.kind()) && "C".equals(converted.get(key).body().getString("moduleType")))).toList();
        List<TypedKey> draftTargets = draftSources.stream().map(key -> index.get(key).target()).distinct().toList();
        if (!draftTargets.isEmpty()) {
            Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> nativeTargets = targets.loadNativeTargets(app, draftTargets);
            for (TypedKey key : draftSources) {
                convertedDraftChanges.put(key, convertedDraftChanged(converted.get(key), index.get(key), nativeTargets.get(index.get(key).target())));
            }
        }
        List<ObjectAction> actions = new ArrayList<>();
        for (TypedKey key : selected) {
            if (!writes.contains(key)) { actions.add(new ObjectAction(key, Decision.KEEP_TARGET, null, null, false, null)); continue; }
            ResolvedMapping prior = resolved.get(key); boolean common = "module".equals(key.kind()) && "C".equals(definitions.get(key).get(0).body().getString("moduleType"));
            if (common) {
                if (confirmed.contains(key)) throw error("confirmation");
                actions.add(new ObjectAction(key, Decision.KEEP_TARGET, null, null, false, null)); continue;
            }
            SourceIdentity sourceIdentity = sourceIdentities.get(key);
            Decision decision; String mode;
            if (prior == null) {
                decision = bound.contains(key) ? Decision.REUSE : Decision.CREATE; mode = bound.contains(key) ? ApplicationImportMapping.MODE_BOUND : ApplicationImportMapping.MODE_CREATED;
                if (sourceIdentity != null && sourceIdentity.matchedExisting() && Boolean.TRUE.equals(convertedDraftChanges.get(key))) {
                    if (confirmed.contains(key)) decision = Decision.UPDATE;
                    else diagnostic(diagnostics, "update_confirmation_required", key);
                }
            }
            else if (prior.targetState() != TargetState.AVAILABLE) {
                // The user chose an actual existing replacement. Confirmation changes lineage only, never its content.
                decision = Decision.REUSE; mode = rebindings.contains(key) ? ApplicationImportMapping.MODE_BOUND : prior.mapping().getMappingMode();
            } else {
                mode = prior.mapping().getMappingMode();
                // 当前引用转换可能改变正文，即使来源及上次映射的目标都未漂移。
                boolean convertedContentChanged = Boolean.TRUE.equals(convertedDraftChanges.get(key));
                boolean changed = prior.targetChanged()
                        || !ProjectImportNativeTargetLoader.sourceDefinitionDigest(definitions.get(key)).equals(prior.mapping().getLastSourceDigest())
                        || convertedContentChanged;
                boolean referenceOnly = ApplicationImportMapping.MODE_BOUND.equals(mode) && Set.of("table", "relation").contains(key.kind());
                decision = changed && !referenceOnly ? Decision.UPDATE : Decision.REUSE;
                if (referenceOnly && prior.targetChanged()) diagnostic(diagnostics, "binding_target_changed", key);
                if (decision == Decision.UPDATE && !confirmed.contains(key)) { diagnostic(diagnostics, "update_confirmation_required", key); decision = Decision.REUSE; }
            }
            if (confirmed.contains(key) && (common || prior == null && (sourceIdentity == null || !sourceIdentity.matchedExisting()))) throw error("confirmation");
            actions.add(new ObjectAction(key, decision, mode, prior == null ? null : ExpectedMapping.of(prior.mapping()),
                    decision == Decision.UPDATE || rebindings.contains(key) && confirmed.contains(key), sourceIdentity));
        }
        for (ProjectImportReferenceManager.Diagnostic value : checked.diagnostics()) diagnostics.add(JSONObject.of("code", value.code(), "severity", value.severity(), "sourceKey", key(value.sourceKey()), "referencePath", value.referencePath(), "message", value.message()));
        String directory = body.getString("targetDirectoryId"), directoryDigest = null;
        if (directory != null) {
            TypedKey directoryKey = TypedKey.of("directory", JSONObject.of("id", directory)); var actual = targets.loadNativeTargets(app, List.of(directoryKey)).get(directoryKey);
            if (actual == null || !actual.authorized() || !actual.existing() || actual.deleted() || actual.contentDigest() == null) throw error("directory");
            directoryDigest = actual.contentDigest();
        }
        ApplicationInfo after = authorized(appId, user);
        if (!app.getProjectIdentity().equals(after.getProjectIdentity()) || after.getProjectRevision() != revision || after.getGeneration() != generation) throw error("stale");
        FrozenPlan plan = new FrozenPlan(null, app.getProjectIdentity(), revision, generation, archive, selected, index, actions, directory, directoryDigest);
        boolean executable = checked.canExecute() && diagnostics.stream().noneMatch(value -> "ERROR".equals(((JSONObject) value).getString("severity")));
        Entry entry = remember(app, user, plan, executable);
        JSONObject counts = new JSONObject(); for (Decision decision : Decision.values()) counts.put(decision.name(), actions.stream().filter(value -> value.decision() == decision).count());
        JSONArray actionViews = plan.toFacts().getJSONArray("actions");
        for (Object item : actionViews) {
            JSONObject row = (JSONObject) item; JSONObject source = row.getJSONObject("sourceKey");
            TypedKey sourceKey = TypedKey.of(source.getString("kind"), source.getJSONObject("key"));
            if (rebindings.contains(sourceKey)) {
                row.put("previousTargetKey", key(new TypedKey(sourceKey.kind(), resolved.get(sourceKey).mapping().getTargetKeyJson())));
                row.put("targetKey", key(targetKeys.get(sourceKey)));
            }
        }
        return JSONObject.of("planId", entry.id(), "fingerprint", plan.digest(), "expiresAt", new Date(entry.expires()), "expectedRevision", Long.toString(revision),
                "expectedGeneration", Long.toString(generation), "targetProjectIdentity", app.getProjectIdentity(), "sourceProjectIdentity", archive.manifest().getString("sourceProjectIdentity"),
                "contentDigest", archive.manifest().getString("contentDigest"), "packageScope", archive.manifest().getString("packageScope"), "selection", archive.manifest().get("selection"),
                "targetDirectoryId", directory, "bindings", plan.toFacts().get("bindings"), "actions", actionViews, "diagnostics", diagnostics, "changeCounts", counts, "canExecute", executable);
    }

    /** Full native definition digest remains the CAS proof; only the current draft is compared with the writer projection. */
    private static boolean convertedDraftChanged(ProjectImportReferenceManager.ConvertedDefinition converted, Binding binding,
                                                 ProjectImportNativeTargetLoader.NativeTarget actual) {
        if (actual == null || !Objects.equals(binding.expectedTargetDigest(), actual.contentDigest())) throw error("binding_conflict");
        String state = "module".equals(converted.sourceKey().kind()) ? "CURRENT" : "DRAFT";
        List<ProjectImportDefinition> drafts = actual.definitions().stream().filter(value -> state.equals(value.state())).toList();
        return drafts.isEmpty() || !ProjectImportDraftWriter.expectedDraftDigest(converted)
                .equals(ProjectImportNativeTargetLoader.portableDigest(converted.sourceKey().kind(), drafts));
    }

    @Override
    public FrozenPlan getFrozenPlan(String appId, String id, String fingerprint, UserInfo user) {
        ApplicationInfo app = authorized(appId, user); Entry entry; synchronized (plans) { entry = plans.get(id); }
        if (entry == null || entry.expires() <= System.currentTimeMillis() || !entry.executable() || !entry.owner().equals(user.getUserCode())
                || !entry.tenant().equals(app.getTopUnit()) || !entry.applicationId().equals(appId) || !entry.plan().expectedProjectIdentity().equals(app.getProjectIdentity())
                || !entry.plan().digest().equals(fingerprint) || !entry.plan().expectedProjectRevision().equals(app.getProjectRevision())
                || !entry.plan().expectedGeneration().equals(app.getGeneration())) throw error("stale");
        return entry.plan();
    }

    private Entry remember(ApplicationInfo app, UserInfo user, FrozenPlan plan, boolean executable) {
        long bytes = plan.archive().files().values().stream().mapToLong(value -> value.length).sum();
        Entry entry = new Entry(UuidOpt.getUuidAsString22(), user.getUserCode(), app.getTopUnit(), app.getApplicationId(), plan, executable, System.currentTimeMillis() + TTL, bytes);
        synchronized (plans) {
            plans.values().removeIf(value -> value.expires() <= System.currentTimeMillis()); long used = plans.values().stream().mapToLong(Entry::bytes).sum();
            while (!plans.isEmpty() && (plans.size() >= 16 || used + bytes > 512L << 20)) used -= plans.remove(plans.keySet().iterator().next()).bytes();
            plans.put(entry.id(), entry);
        } return entry;
    }

    private ApplicationInfo authorized(String appId, UserInfo user) {
        ApplicationInfo app = applications.getObjectById(appId);
        if (app == null || user == null || user.getUserCode() == null || !"T".equals(app.getAppStatus()) || app.getProjectIdentity() == null
                || app.getProjectRevision() == null || app.getGeneration() == null) throw error("authorization");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), appId, user.getUserCode()); return app;
    }
    private static Map<TypedKey, List<ProjectImportDefinition>> group(List<ProjectImportDefinition> rows) {
        Map<TypedKey, List<ProjectImportDefinition>> result = new LinkedHashMap<>(); for (ProjectImportDefinition row : rows) result.computeIfAbsent(row.sourceKey(), ignored -> new ArrayList<>()).add(row); return result;
    }
    private static TypedKey composite(TypedKey source, JSONObject body, String appId, Map<TypedKey, TypedKey> targets) {
        JSONObject key = source.key();
        if ("i18n".equals(source.kind())) key.put("applicationId", appId);
        else if (Set.of("flow-role", "flow-organize", "flow-stage", "flow-variable").contains(source.kind())) key.put("moduleId", target(targets, "module", "moduleId", key.getString("moduleId")));
        else if ("role".equals(source.kind()) && key.containsKey("optApiId")) {
            key.put("roleCode", target(targets, "role", "roleCode", key.getString("roleCode")));
            key.put("optApiId", "M".equals(body.getString("powerType")) ? target(targets, "module", "moduleId", key.getString("optApiId")) : target(targets, "api", "optApiId", key.getString("optApiId")));
        } else throw error("input"); return TypedKey.of(source.kind(), key);
    }
    private static String target(Map<TypedKey, TypedKey> values, String kind, String field, String source) {
        TypedKey target = values.get(TypedKey.of(kind, JSONObject.of(field, source))); if (target == null) throw error("binding_conflict"); return target.key().getString(field);
    }
    private static void choices(JSONArray rows, Set<TypedKey> sourceKeys, boolean modules, Map<TypedKey, Choice> result) {
        for (Object value : rows) {
            if (!(value instanceof JSONObject row) || !Set.of("source", "target").equals(row.keySet())
                    || !(row.get("source") instanceof JSONObject objectKey) || !(row.get("target") instanceof JSONObject target)) throw error("input");
            TypedKey source = find(objectKey, sourceKeys); if (modules != "module".equals(source.kind())) throw error("binding_conflict");
            if (result.putIfAbsent(source, new Choice(TypedKey.of(source.kind(), target))) != null) throw error("binding_conflict");
        }
    }
    private static Set<TypedKey> requestedKeys(JSONArray rows, List<TypedKey> selected) {
        Set<TypedKey> result = new HashSet<>(); for (Object row : rows) if (!(row instanceof JSONObject key) || !result.add(find(key, new HashSet<>(selected)))) throw error("input"); return result;
    }
    private static TypedKey find(JSONObject objectKey, Set<TypedKey> sourceKeys) {
        if (!objectKey.keySet().equals(Set.of("kind", "portableKey")) || !(objectKey.get("kind") instanceof String kind) || !(objectKey.get("portableKey") instanceof String portable)) throw error("input");
        return sourceKeys.stream().filter(key -> key.kind().equals(kind) && key.portableKey().equals(portable)).findFirst().orElseThrow(() -> error("binding_conflict"));
    }
    private static JSONObject key(TypedKey key) { return key == null ? null : JSONObject.of("kind", key.kind(), "sourceKey", key.key()); }
    private static void diagnostic(JSONArray rows, String code, TypedKey key) { rows.add(JSONObject.of("severity", "ERROR", "code", code, "sourceKey", key(key), "message", I18nSupport.getMessage("error.project_import_plan." + code))); }
    private static void rebindDiagnostic(JSONArray rows, String code, TypedKey source, TypedKey previous, TypedKey target) {
        rows.add(JSONObject.of("severity", "ERROR", "code", code, "sourceKey", key(source), "previousTargetKey", key(previous), "targetKey", key(target),
                "message", I18nSupport.getMessage("error.project_import_plan." + code)));
    }
    private static long revision(Object value) { if (!(value instanceof String text)) throw error("input"); return GitConfigValidator.parseRevision(text); }
    private static ProjectSnapshotRequest selection(ProjectArchivePackage archive, JSONObject body) {
        if (!body.keySet().equals(Set.of("mode", "nodeIds", "objectKeys")) || !(body.get("mode") instanceof String mode)
                || !Set.of("ALL", "SELECTED").contains(mode) || !(body.get("nodeIds") instanceof JSONArray nodes) || !(body.get("objectKeys") instanceof JSONArray objects)
                || nodes.stream().anyMatch(value -> !(value instanceof String)) || objects.stream().anyMatch(value -> !(value instanceof JSONObject))) throw error("input");
        return new ProjectSnapshotRequest("DRAFT".equals(archive.manifest().getString("snapshotType")) ? ProjectSnapshotRequest.SnapshotType.CURRENT : ProjectSnapshotRequest.SnapshotType.RELEASE, ProjectSnapshotRequest.SelectionMode.valueOf(mode), nodes.toJavaList(String.class), objects.toJavaList(JSONObject.class));
    }
    private static ObjectException error(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_plan." + key)); }
}
