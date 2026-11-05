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
    @Autowired private ProjectImportIdentityResolver identities;
    @Autowired private ProjectImportOntologyDrafts ontologyDrafts;
    @Autowired private WorkspaceSyncManager workspace;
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
        return planArchivePrepared(appId, body, uploaded, new JSONArray(), user);
    }

    @Override
    public JSONObject planArchivePrepared(String appId, JSONObject body, ProjectArchivePackage uploaded, JSONArray preparedBindings, UserInfo user) {
        ApplicationInfo app = authorized(appId, user);
        if (body == null || !body.keySet().containsAll(FIELDS) || body.keySet().stream().anyMatch(key -> !FIELDS.contains(key) && !"skippedObjectKeys".equals(key)) || !(body.get("uploadId") instanceof String uploadId)
                || !(body.get("selection") instanceof JSONObject selection) || !(body.get("moduleBindings") instanceof JSONArray moduleChoices)
                || !(body.get("resourceBindings") instanceof JSONArray resourceChoices) || !(body.get("confirmedUpdateKeys") instanceof JSONArray confirmations)
                || body.get("targetDirectoryId") != null && !(body.get("targetDirectoryId") instanceof String)) throw error("input");
        long revision = revision(body.get("expectedRevision")), generation = revision(body.get("expectedGeneration"));
        if (app.getProjectRevision() != revision || app.getGeneration() != generation) throw error("stale");
        ProjectArchivePackage archive = snapshots.selectArchive(uploaded, selection(uploaded, selection), user.getUserCode());
        List<TypedKey> selected = archive.manifest().getJSONArray("objects").stream().map(value -> {
            JSONObject row = (JSONObject) value; return TypedKey.of(row.getJSONObject("objectKey").getString("kind"), row.getJSONObject("sourceKey"));
        }).toList();
        if (body.containsKey("skippedObjectKeys") && !(body.get("skippedObjectKeys") instanceof JSONArray)) throw error("input");
        Set<TypedKey> skipped = requestedKeys(body.containsKey("skippedObjectKeys") ? body.getJSONArray("skippedObjectKeys") : new JSONArray(), selected);
        List<ProjectImportDefinition> allCandidates = ProjectImportDraftSource.candidates(archive, selected);
        for (ProjectImportDefinition row : allCandidates) if ("file-node".equals(row.sourceKey().kind())) {
            JSONObject node = row.body(); String kind = net.locode.platform.application.utils.WorkspaceReferences.family(node.getString("docType"));
            String field = switch (kind) { case "page" -> "pageId"; case "api" -> "optApiId"; case "flow" -> "flowCode"; default -> "docId"; };
            TypedKey artifact = TypedKey.of(kind, JSONObject.of(field, node.getString("remoteId")));
            if (skipped.contains(artifact) || skipped.contains(row.sourceKey())) { skipped.add(row.sourceKey()); if (selected.contains(artifact)) skipped.add(artifact); }
        }
        List<ProjectImportDefinition> candidates = allCandidates.stream().filter(value -> !skipped.contains(value.sourceKey())).toList();
        Map<TypedKey, List<ProjectImportDefinition>> definitions = group(candidates);
        JSONArray activePrepared = new JSONArray();
        if (preparedBindings == null) throw error("input");
        for (Object value : preparedBindings) {
            if (!(value instanceof JSONObject row)) throw error("input");
            if (!skipped.contains(readPreparedKey(row.getJSONObject("source")))) activePrepared.add(row);
        }
        Map<TypedKey, JSONObject> prepared = prepared(app, definitions, activePrepared);
        List<PreparedBinding> preparedFacts = prepared.entrySet().stream().map(entry -> new PreparedBinding(entry.getKey(), readPreparedKey(entry.getValue().getJSONObject("target")),
                entry.getValue().getString("targetDigest"), entry.getValue().getBooleanValue("finalize"), entry.getValue().getString("chosenSourceTableId"), entry.getValue().getBooleanValue("unverified"),
                entry.getValue().getString("targetDraftId"), entry.getValue().getString("draftFingerprint"))).toList();
        Map<TypedKey, String> requiredResources = new LinkedHashMap<>();
        Map<TypedKey, String> requiredProjects = new LinkedHashMap<>();
        for (ProjectImportDefinition definition : candidates) if (ProjectImportDraftSource.externalRole(definition))
            requiredProjects.put(definition.sourceKey(), "R");
        for (ProjectImportDefinition definition : candidates) if (!ProjectImportDraftSource.context(definition)) {
            SnapshotDefinition nativeRow = new SnapshotDefinition(definition.sourceKey().kind(), definition.sourceKey().key(), definition.state(), definition.version(), definition.docType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeRow)) if (RESOURCES.contains(reference.kind())) {
                TypedKey key = TypedKey.of(reference.kind(), reference.sourceKey()); String access = ProjectSnapshotReferences.requiredResourceAccess(nativeRow, reference);
                if (access != null) requiredResources.merge(key, access, (a, b) -> "W".equals(a) || "W".equals(b) ? "W" : "R");
            } else if (Set.of("page", "api", "flow", "role", "document").contains(reference.kind())) {
                TypedKey key = TypedKey.of(reference.kind(), reference.sourceKey());
                if (!definitions.containsKey(key)) requiredProjects.put(key, "R");
            }
        }
        Set<TypedKey> declaredDatabases = new HashSet<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(uploaded)) {
            if ("service".equals(row.objectKey().getString("kind")) && "D".equals(row.body().getString("serviceType")))
                { TypedKey key = TypedKey.of("service", row.sourceKey()); declaredDatabases.add(key); requiredResources.putIfAbsent(key, "R"); }
        }
        Map<TypedKey, TypedKey> tenantCatalogs = new LinkedHashMap<>();
        for (TypedKey key : definitions.keySet()) if (Set.of("catalog", "rule", "formula").contains(key.kind())) {
            String contextCode = "catalog".equals(key.kind()) ? ProjectImportCatalogs.tenantContextTarget(definitions.get(key).get(0).body(), app.getTopUnit()) : null;
            if (contextCode != null) tenantCatalogs.put(key, TypedKey.of("catalog", JSONObject.of("catalogCode", contextCode)));
            requiredResources.put(key, "W");
        }
        Set<TypedKey> choiceSources = new HashSet<>(definitions.keySet()); choiceSources.addAll(requiredResources.keySet()); choiceSources.addAll(requiredProjects.keySet());
        Map<TypedKey, Choice> choices = new LinkedHashMap<>();
        choices(moduleChoices, choiceSources, true, choices); choices(resourceChoices, choiceSources, false, choices);
        for (Map.Entry<TypedKey, TypedKey> context : tenantCatalogs.entrySet()) {
            Choice explicit = choices.get(context.getKey());
            if (explicit != null && !explicit.target().equals(context.getValue())) throw error("binding_conflict");
            choices.put(context.getKey(), new Choice(context.getValue()));
        }
        Set<String> catalogSourceIds = new HashSet<>();
        for (TypedKey key : definitions.keySet()) if ("catalog".equals(key.kind()) && !tenantCatalogs.containsKey(key)) {
            if (!catalogSourceIds.add(ProjectImportSourceIdentity.sourceId(key, definitions.get(key)))) throw error("binding_conflict");
            Choice explicit = choices.get(key);
            choices.put(key, new Choice(identities.resolveCatalog(app, key, definitions.get(key), explicit == null ? null : explicit.target())));
        }
        Set<TypedKey> confirmed = requestedKeys(confirmations, selected);
        if (!Collections.disjoint(confirmed, skipped)) throw error("confirmation");
        List<TypedKey> writes = definitions.keySet().stream().filter(key -> !RESOURCES.contains(key.kind())
                && !ProjectImportDraftSource.context(definitions.get(key).get(0))).toList();
        List<ResolvedMapping> known = mappings.resolveMappings(appId, app.getProjectIdentity(), archive.manifest().getString("sourceProjectIdentity"),
                java.util.stream.Stream.concat(writes.stream(), requiredProjects.keySet().stream().filter(ProjectImportPlanManagerImpl::roleDefinition))
                        .distinct().map(TypedKey::projectMappingKey).toList(), targets);
        Map<TypedKey, ResolvedMapping> resolved = new LinkedHashMap<>();
        known.forEach(value -> resolved.put(new TypedKey(value.sourceKey().kind(), value.sourceKey().keyJson()), value));
        for (TypedKey key : requiredProjects.keySet()) if (roleDefinition(key) && resolved.containsKey(key)) {
            ResolvedMapping prior = resolved.get(key);
            Choice explicit = choices.get(key);
            TypedKey mapped = new TypedKey("role", prior.mapping().getTargetKeyJson());
            if (explicit != null && !explicit.target().equals(mapped) && prior.targetState() == TargetState.AVAILABLE) throw error("binding_conflict");
            choices.putIfAbsent(key, new Choice(mapped));
        }
        JSONArray diagnostics = new JSONArray();
        Map<TypedKey, TypedKey> targetKeys = new LinkedHashMap<>(); Set<TypedKey> bound = new HashSet<>();
        Map<TypedKey, SourceIdentity> sourceIdentities = new LinkedHashMap<>(); Set<String> sourceIdentityKeys = new HashSet<>();
        for (TypedKey key : writes) {
            if ("ontology".equals(key.kind())) continue;
            ResolvedMapping prior = resolved.get(key); Choice choice = choices.get(key);
            JSONObject preparedRow = prepared.get(key);
            if (preparedRow != null) {
                TypedKey fixed = readPreparedKey(preparedRow.getJSONObject("target"));
                if (choice != null && !choice.target().equals(fixed)) throw error("binding_conflict");
                choice = new Choice(fixed);
            }
            if ("relation".equals(key.kind()) && prior == null && choice == null) { targetKeys.put(key, key); bound.add(key); continue; }
            var identity = identities.resolve(app, key, definitions.get(key), prior, choice == null ? null : choice.target());
            if (identity.sourceIdentity() != null) {
                sourceIdentities.put(key, identity.sourceIdentity());
                if (!sourceIdentityKeys.add(key.kind() + ":" + identity.sourceIdentity().sourceId())) throw error("binding_conflict");
            }
            if (identity.target() != null) targetKeys.put(key, identity.target());
            if (identity.bound()) bound.add(key);
        }
        // Context roles and explicitly bound external APIs also participate in native RolePower composite identities.
        for (TypedKey key : requiredProjects.keySet()) {
            Choice choice = choices.get(key);
            boolean externalRole = definitions.getOrDefault(key, List.of()).stream().anyMatch(ProjectImportDraftSource::externalRole);
            if (choice != null || externalRole) targetKeys.putIfAbsent(key, choice == null ? key : choice.target());
        }
        for (TypedKey key : writes) if ("ontology".equals(key.kind())) {
            ProjectImportDefinition source = definitions.get(key).get(0); Choice choice = choices.get(key);
            TypedKey module = TypedKey.of("module", JSONObject.of("moduleId", source.body().getString("moduleId")));
            var identity = identities.resolveOntology(app, source, resolved.get(key), choice == null ? null : choice.target(), targetKeys.get(module));
            targetKeys.put(key, identity.target());
            if (identity.bound()) bound.add(key);
        }
        for (TypedKey key : writes) if (!targetKeys.containsKey(key)) targetKeys.put(key, composite(key, definitions.get(key).get(0).body(), appId, targetKeys, diagnostics));
        for (TypedKey key : choices.keySet()) if (!writes.contains(key) && !requiredResources.containsKey(key) && !requiredProjects.containsKey(key)) throw error("binding_conflict");
        List<Binding> provisional = new ArrayList<>();
        for (TypedKey key : writes) provisional.add(new Binding(key, targetKeys.get(key), bound.contains(key) ? "EXISTING" : "NEW", "W",
                bound.contains(key) ? prepared.containsKey(key) ? prepared.get(key).getString("targetDigest") : "0".repeat(64) : null));
        for (Map.Entry<TypedKey, String> resource : requiredResources.entrySet()) {
            TypedKey key = resource.getKey(); Choice choice = choices.get(key);
            if (declaredDatabases.contains(key) && choice == null) throw error("binding_conflict");
            provisional.add(new Binding(key, choice == null ? key : choice.target(), "external-file".equals(key.kind()) ? "EXTERNAL_FILE" : "RESOURCE", resource.getValue(), "0".repeat(64)));
        }
        for (TypedKey key : requiredProjects.keySet()) {
            Choice choice = choices.get(key);
            boolean archivedExternalRole = definitions.getOrDefault(key, List.of()).stream().anyMatch(ProjectImportDraftSource::externalRole);
            if (choice != null || archivedExternalRole) provisional.add(new Binding(key, choice == null ? key : choice.target(), "EXISTING", "R", "0".repeat(64)));
        }
        ProjectImportBindingVerifier sourceVerifier = ProjectImportDraftSource.withSourceEvidence(archive, selected.stream().filter(key -> !skipped.contains(key)).toList(), verifier);
        sourceVerifier = ProjectImportPreparedProofs.wrap(sourceVerifier, preparedFacts, targets, false);
        Map<TypedKey, BindingProof> proofs = sourceVerifier.proveBindings(app, user, candidates, provisional);
        if (proofs == null) proofs = Map.of();
        List<Binding> bindings = new ArrayList<>();
        for (Binding binding : provisional) {
            // An automatic runtime candidate is not a claimed target binding when real proof is unavailable.
            BindingProof actual = proofs.get(binding.source());
            if ("catalog".equals(binding.source().kind()) && "W".equals(binding.requiredAccess())
                    && actual != null && actual.authorized() && actual.keyCapacityVerified() && actual.compatible()
                    && !actual.existing() && !actual.deleted() && "W".equals(actual.allowedAccess()) && actual.contentDigest() == null) {
                bindings.add(new Binding(binding.source(), binding.target(), "NEW", "W", null));
                continue;
            }
            boolean optionalRuntime = !writes.contains(binding.source()) && !choices.containsKey(binding.source())
                    && !definitions.containsKey(binding.source()) && requiredResources.containsKey(binding.source());
            if (optionalRuntime && (actual == null || !actual.authorized() || !actual.existing() || actual.deleted() || !actual.compatible())) continue;
            BindingProof proof = proofs.get(binding.source()); String digest = "NEW".equals(binding.mode()) ? null : proof == null ? "0".repeat(64) : proof.contentDigest();
            if (!"NEW".equals(binding.mode()) && (digest == null || !digest.matches("[0-9a-f]{64}"))) digest = "0".repeat(64);
            bindings.add(new Binding(binding.source(), binding.target(), binding.mode(), binding.requiredAccess(), digest));
        }
        ProjectImportBindingIndex index = new ProjectImportBindingIndex(bindings);
        Map<TypedKey, BindingProof> planProofs = Map.copyOf(proofs);
        ProjectImportReferenceManager.Preflight checked = references.prepareReferences(appId, app.getProjectIdentity(), ProjectImportDraftSource.forPreflight(candidates, index), index,
                (verifiedApp, verifiedUser, verifiedDefinitions, verifiedBindings) -> planProofs, user);
        Map<TypedKey, ProjectImportReferenceManager.ConvertedDefinition> converted = new LinkedHashMap<>();
        checked.definitions().forEach(value -> converted.put(value.sourceKey(), value));
        Map<TypedKey, List<JSONObject>> ontologyTargetDrafts = new LinkedHashMap<>();
        Set<String> ontologyModules = new HashSet<>();
        for (var value : converted.values()) if ("ontology".equals(value.sourceKey().kind())) {
            String module = value.body().getString("moduleId");
            if (!ontologyModules.add(module)) throw error("binding_conflict");
            ontologyTargetDrafts.put(value.sourceKey(), ontologyDrafts.currentDrafts(appId, module, false));
        }
        Map<TypedKey, Boolean> convertedDraftChanges = new LinkedHashMap<>();
        List<TypedKey> draftSources = converted.keySet().stream().filter(key -> Set.of("module", "page", "api", "flow", "ontology").contains(key.kind())
                && "EXISTING".equals(index.get(key).mode())
                && (resolved.get(key) == null || resolved.get(key).targetState() == TargetState.AVAILABLE)
                && !("module".equals(key.kind()) && "C".equals(converted.get(key).body().getString("moduleType")))).toList();
        List<TypedKey> draftTargets = draftSources.stream().map(key -> index.get(key).target()).distinct().toList();
        if (!draftTargets.isEmpty()) {
            Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> nativeTargets = targets.loadNativeTargets(app, draftTargets);
            for (TypedKey key : draftSources) {
                boolean changed = convertedDraftChanged(converted.get(key), index.get(key), nativeTargets.get(index.get(key).target()));
                if ("ontology".equals(key.kind())) changed |= !ProjectImportOntologyDrafts.matches(ontologyTargetDrafts.get(key), converted.get(key).body().getJSONObject("definitionJson"));
                convertedDraftChanges.put(key, changed);
            }
        }
        List<ObjectAction> actions = new ArrayList<>();
        for (TypedKey key : selected) {
            if (skipped.contains(key)) { actions.add(new ObjectAction(key, Decision.SKIP, null, null, false, null)); continue; }
            Binding resourceBinding = index.get(key);
            if (Set.of("catalog", "rule", "formula").contains(key.kind()) && resourceBinding != null && "W".equals(resourceBinding.requiredAccess())) {
                actions.add(new ObjectAction(key, "NEW".equals(resourceBinding.mode()) ? Decision.CREATE : Decision.UPDATE, null, null, true, null)); continue;
            }
            if (!writes.contains(key)) { actions.add(new ObjectAction(key, Decision.KEEP_TARGET, null, null, false, null)); continue; }
            ResolvedMapping prior = resolved.get(key); boolean common = "module".equals(key.kind()) && "C".equals(definitions.get(key).get(0).body().getString("moduleType"));
            if (common) {
                if (confirmed.contains(key)) throw error("confirmation");
                actions.add(new ObjectAction(key, Decision.KEEP_TARGET, null, null, false, null)); continue;
            }
            JSONObject preparedRow = prepared.get(key);
            if (preparedRow != null) {
                actions.add(new ObjectAction(key, preparedRow.getBooleanValue("finalize") ? Decision.UPDATE : Decision.REUSE,
                        prior == null || !new TypedKey(key.kind(), prior.mapping().getTargetKeyJson()).equals(index.get(key).target()) ? ApplicationImportMapping.MODE_BOUND : prior.mapping().getMappingMode(),
                        prior == null ? null : ExpectedMapping.of(prior.mapping()), true, sourceIdentities.get(key)));
                continue;
            }
            SourceIdentity sourceIdentity = sourceIdentities.get(key);
            Decision decision; String mode;
            if (prior == null) {
                decision = bound.contains(key) ? Decision.REUSE : Decision.CREATE; mode = bound.contains(key) ? ApplicationImportMapping.MODE_BOUND : ApplicationImportMapping.MODE_CREATED;
                if ((sourceIdentity != null && sourceIdentity.matchedExisting() || "ontology".equals(key.kind()) && bound.contains(key))
                        && Boolean.TRUE.equals(convertedDraftChanges.get(key))) {
                    if (confirmed.contains(key)) decision = Decision.UPDATE;
                    else updateDiagnostic(diagnostics, key, "EXISTING_SOURCE_ID_CONTENT_DIFFERENT", "existing_source_identity_update_confirmation_required");
                }
            }
            else if (prior.targetState() != TargetState.AVAILABLE) {
                if (roleDefinition(key) && choices.containsKey(key)
                        && !prior.mapping().getTargetKeyJson().equals(index.get(key).target().keyJson())) {
                    decision = Decision.REUSE; mode = ApplicationImportMapping.MODE_BOUND;
                } else {
                    if (!ProjectImportIdentityResolver.ordinaryFile(key.kind()) && !"ontology".equals(key.kind())) throw error("binding_conflict");
                    decision = prior.targetState() == TargetState.MISSING ? Decision.CREATE : Decision.UPDATE;
                    mode = prior.mapping().getMappingMode();
                }
            } else {
                mode = prior.mapping().getMappingMode();
                // 当前引用转换可能改变正文，即使来源及上次映射的目标都未漂移。
                boolean convertedContentChanged = Boolean.TRUE.equals(convertedDraftChanges.get(key));
                boolean changed = prior.targetChanged()
                        || !ProjectImportNativeTargetLoader.sourceDefinitionDigest(definitions.get(key)).equals(prior.mapping().getLastSourceDigest())
                        || convertedContentChanged;
                boolean referenceOnly = ApplicationImportMapping.MODE_BOUND.equals(mode) && (Set.of("table", "relation").contains(key.kind()) || roleDefinition(key));
                decision = changed && !referenceOnly ? Decision.UPDATE : Decision.REUSE;
                if (referenceOnly && prior.targetChanged() && !roleDefinition(key)) diagnostic(diagnostics, "binding_target_changed", key);
                // 未偏离上次导入的目标允许按来源/引用转换自动更新；目标已有变化时才需人工确认覆盖。
                if (decision == Decision.UPDATE && prior.targetChanged() && !confirmed.contains(key)) {
                    updateDiagnostic(diagnostics, key, "TARGET_CHANGED", "update_confirmation_required"); decision = Decision.REUSE;
                }
            }
            boolean existingOntologyDraft = !ontologyTargetDrafts.getOrDefault(key, List.of()).isEmpty();
            if ("ontology".equals(key.kind()) && !bound.contains(key) && existingOntologyDraft
                    && !ProjectImportOntologyDrafts.matches(ontologyTargetDrafts.get(key), converted.get(key).body().getJSONObject("definitionJson"))
                    && !confirmed.contains(key)) updateDiagnostic(diagnostics, key, "ONTOLOGY_DRAFT_CHANGED", "ontology_draft_update_confirmation_required");
            if (confirmed.contains(key) && (common || prior == null && (sourceIdentity == null || !sourceIdentity.matchedExisting())
                    && !("ontology".equals(key.kind()) && (bound.contains(key) || existingOntologyDraft)))) throw error("confirmation");
            actions.add(new ObjectAction(key, decision, mode, prior == null ? null : ExpectedMapping.of(prior.mapping()),
                    decision == Decision.UPDATE || "ontology".equals(key.kind()) && confirmed.contains(key)
                            || prior != null && (prior.targetState() != TargetState.AVAILABLE || roleDefinition(key) && ApplicationImportMapping.MODE_BOUND.equals(mode)), sourceIdentity));
        }
        for (ProjectImportReferenceManager.Diagnostic value : checked.diagnostics()) {
            JSONObject diagnostic = JSONObject.of("code", value.code(), "severity", value.severity(), "sourceKey", key(value.sourceKey()), "referencePath", value.referencePath(), "message", value.message());
            if (value.referenceContext() != null) diagnostic.put("referenceContext", value.referenceContext());
            diagnostics.add(diagnostic);
        }
        String directory = body.getString("targetDirectoryId"), directoryDigest = null;
        if (directory != null) {
            TypedKey directoryKey = TypedKey.of("directory", JSONObject.of("id", directory)); var actual = targets.loadNativeTargets(app, List.of(directoryKey)).get(directoryKey);
            if (actual == null || !actual.authorized() || !actual.existing() || actual.deleted() || actual.contentDigest() == null) throw error("directory");
            directoryDigest = actual.contentDigest();
        }
        List<JSONObject> incomingNodes = new ArrayList<>();
        for (ObjectAction action : actions) if ((action.decision() == Decision.CREATE || action.decision() == Decision.UPDATE)
                && Set.of("directory", "file-node").contains(action.sourceKey().kind()) && converted.containsKey(action.sourceKey())) {
            JSONObject node = converted.get(action.sourceKey()).body();
            if ((node.getString("parentId") == null || node.getString("parentId").isBlank()) && directory != null) node.put("parentId", directory);
            node.put("createdAt", System.currentTimeMillis()); node.put("updatedAt", System.currentTimeMillis()); incomingNodes.add(node);
        }
        try { workspace.validateImportNodes(appId, incomingNodes); }
        catch (ObjectException conflict) { diagnostics.add(JSONObject.of("code", "workspace_conflict", "severity", "ERROR", "message", conflict.getMessage(), "details", conflict.getObjectData())); }
        ApplicationInfo after = authorized(appId, user);
        if (!app.getProjectIdentity().equals(after.getProjectIdentity()) || after.getProjectRevision() != revision || after.getGeneration() != generation) throw error("stale");
        FrozenPlan plan = new FrozenPlan(null, app.getProjectIdentity(), revision, generation, archive, selected, index, actions, directory, directoryDigest, preparedFacts);
        boolean executable = checked.canExecute() && diagnostics.stream().noneMatch(value -> "ERROR".equals(((JSONObject) value).getString("severity")));
        Entry entry = remember(app, user, plan, executable);
        JSONObject counts = new JSONObject(); for (Decision decision : Decision.values()) counts.put(decision.name(), actions.stream().filter(value -> value.decision() == decision).count());
        JSONArray actionViews = plan.toFacts().getJSONArray("actions");
        return JSONObject.of("planId", entry.id(), "fingerprint", plan.digest(), "expiresAt", new Date(entry.expires()), "expectedRevision", Long.toString(revision),
                "expectedGeneration", Long.toString(generation), "targetProjectIdentity", app.getProjectIdentity(), "sourceProjectIdentity", archive.manifest().getString("sourceProjectIdentity"),
                "contentDigest", archive.manifest().getString("contentDigest"), "packageScope", archive.manifest().getString("packageScope"), "selection", archive.manifest().get("selection"),
                "targetDirectoryId", directory, "bindings", plan.toFacts().get("bindings"), "actions", actionViews, "diagnostics", diagnostics, "changeCounts", counts, "canExecute", executable,
                "retention", ProjectImportRetentionReport.of(plan),
                "scope", skipped.isEmpty() ? archive.manifest().getString("packageScope") : "PARTIAL", "skippedObjects", skipped.size(),
                "skippedObjectKeys", skipped.stream().map(value -> JSONObject.of("kind", value.kind(), "portableKey", value.portableKey())).toList());
    }

    private static boolean roleDefinition(TypedKey key) { return "role".equals(key.kind()) && key.key().size() == 1; }

    private Map<TypedKey, JSONObject> prepared(ApplicationInfo app, Map<TypedKey, List<ProjectImportDefinition>> definitions, JSONArray rows) {
        if (rows == null || rows.size() > 10000) throw error("input");
        Map<TypedKey, JSONObject> result = new LinkedHashMap<>();
        for (Object value : rows) {
            if (!(value instanceof JSONObject row) || !Set.of("source", "target", "targetDigest", "finalize", "chosenSourceTableId", "unverified", "targetDraftId", "draftFingerprint").containsAll(row.keySet())) throw error("input");
            TypedKey source = readPreparedKey(row.getJSONObject("source")), target = readPreparedKey(row.getJSONObject("target"));
            if (!source.kind().equals(target.kind()) || !definitions.containsKey(source)
                    || !Set.of("module", "document", "directory", "file-node", "table").contains(source.kind())
                    || row.getBooleanValue("finalize") && !"module".equals(source.kind())
                    || result.putIfAbsent(source, row) != null) throw error("input");
            var proof = targets.loadNativeTargets(app, List.of(target)).get(target);
            if (proof == null || !proof.authorized() || !proof.existing() || proof.deleted() || !proof.keyCapacityVerified()
                    || proof.contentDigest() == null || !proof.contentDigest().equals(row.getString("targetDigest"))) throw error("stale");
        }
        return result;
    }

    private static TypedKey readPreparedKey(JSONObject row) {
        if (row == null || !row.keySet().equals(Set.of("kind", "key"))) throw error("input");
        return TypedKey.of(row.getString("kind"), row.getJSONObject("key"));
    }

    /** Full native history remains the CAS proof; only the current writable definition is compared with the writer projection. */
    private static boolean convertedDraftChanged(ProjectImportReferenceManager.ConvertedDefinition converted, Binding binding,
                                                 ProjectImportNativeTargetLoader.NativeTarget actual) {
        if (actual == null || !Objects.equals(binding.expectedTargetDigest(), actual.contentDigest())) throw error("binding_conflict");
        String state = "module".equals(converted.sourceKey().kind()) ? "CURRENT" : "DRAFT";
        List<ProjectImportDefinition> drafts = "ontology".equals(converted.sourceKey().kind())
                ? ProjectImportNativeTargetLoader.currentDefinitions(actual.definitions())
                : actual.definitions().stream().filter(value -> state.equals(value.state())).toList();
        if ("ontology".equals(converted.sourceKey().kind())) drafts = drafts.stream().map(value -> {
            JSONObject body = value.body(); body.put("sourceDraftId", null);
            return ProjectImportDefinition.of("ontology", value.sourceKey().key(), value.state(), value.version(), value.scope(), value.docType(), body);
        }).toList();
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
    private static TypedKey composite(TypedKey source, JSONObject body, String appId, Map<TypedKey, TypedKey> targets, JSONArray diagnostics) {
        JSONObject key = source.key();
        if ("i18n".equals(source.kind())) key.put("applicationId", appId);
        else if (Set.of("flow-role", "flow-organize", "flow-stage", "flow-variable").contains(source.kind())) key.put("moduleId", target(targets, "module", "moduleId", key.getString("moduleId")));
        else if ("role".equals(source.kind()) && key.containsKey("optApiId")) {
            key.put("roleCode", authorizationComponent(targets, "role", "roleCode", key.getString("roleCode"), source, "$.roleCode", diagnostics));
            key.put("optApiId", "M".equals(body.getString("powerType"))
                    ? authorizationComponent(targets, "module", "moduleId", key.getString("optApiId"), source, "$.optApiId", diagnostics)
                    : authorizationComponent(targets, "api", "optApiId", key.getString("optApiId"), source, "$.optApiId", diagnostics));
        } else throw error("input"); return TypedKey.of(source.kind(), key);
    }
    /** An unresolved tuple is only a non-executable preview intent, never a target proof or persisted grant. */
    private static String authorizationComponent(Map<TypedKey, TypedKey> values, String kind, String field, String original,
                                                  TypedKey owner, String path, JSONArray diagnostics) {
        TypedKey needed = TypedKey.of(kind, JSONObject.of(field, original)), resolved = values.get(needed);
        if (resolved != null) return resolved.key().getString(field);
        diagnostics.add(JSONObject.of("code", "native_dependency_unbound", "severity", "ERROR", "sourceKey", key(owner),
                "referencePath", path, "requiredTargetKey", key(needed), "message", I18nSupport.getMessage("error.project_import_plan.native_dependency_unbound")));
        return original;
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
    private static void updateDiagnostic(JSONArray rows, TypedKey key, String reason, String messageKey) {
        rows.add(JSONObject.of("severity", "ERROR", "code", "update_confirmation_required", "sourceKey", key(key),
                "reason", reason, "message", I18nSupport.getMessage("error.project_import_plan." + messageKey)));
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
