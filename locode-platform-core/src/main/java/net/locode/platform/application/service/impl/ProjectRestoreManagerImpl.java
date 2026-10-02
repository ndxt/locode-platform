package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectRestoreApplyManager.FrozenPlan;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 文件/Git编排不占用平台事务；DB_APPLIED之后禁止再次Apply或重新采集正文。 */
@Service("projectRestoreManager")
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public class ProjectRestoreManagerImpl implements ProjectRestoreManager {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ProjectSnapshotManager snapshots;
    @Autowired private ProjectRestoreApplyManager applyManager;
    @Autowired private ProjectVersionArtifactManager artifacts;
    @Autowired private ApplicationVersionOperationManager operations;
    @Autowired private GitRepoManager repositories;
    private static final long TTL = 30 * 60 * 1000L;
    private static final Set<String> REQUIRED = Set.of("planId", "fingerprint", "idempotencyKey", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision");
    private final Map<String, RestorePlan> plans = new LinkedHashMap<>();
    private record RestorePlan(String owner, JSONObject facts, FrozenPlan applyPlan, long expiry, long bytes) { }

    @Override
    public JSONObject plan(String appId, String sourceCommitId, UserInfo user) throws Exception {
        sha(sourceCommitId, false);
        ApplicationInfo before = application(appId, user);
        ProjectArchivePackage source = ProjectArchiveIO.readTree(repositories.readCommit(before, sourceCommitId));
        assertArchive(before, source);
        ProjectArchivePackage protection = snapshots.capture(appId, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), user);
        ApplicationInfo current = application(appId, user);
        assertSameState(before, current);
        assertArchive(current, protection);
        if (!current.getProjectRevision().toString().equals(protection.manifest().getString("captureRevision"))) throw error("stale_plan");
        if (!ProjectArchiveIO.preflight(source).valid() || !ProjectArchiveIO.preflight(protection).valid()) throw error("archive_invalid");
        FrozenPlan prepared = applyManager.prepare(appId, source, protection, user);
        if (!prepared.expectedProjectIdentity().equals(current.getProjectIdentity()) || !prepared.expectedProjectRevision().equals(current.getProjectRevision())
                || !prepared.expectedGeneration().equals(current.getGeneration())) throw error("stale_plan");
        JSONObject config = config(current); String branch = config.getString("developmentBranch");
        JSONObject local = repositories.getRepositoryStatus(current, branch), remote = repositories.getRemoteStatus(current);
        JSONObject facts = JSONObject.of("planId", UuidOpt.getUuidAsString22(), "applicationId", appId, "topUnit", current.getTopUnit(),
                "projectIdentity", current.getProjectIdentity(), "expectedRevision", current.getProjectRevision().toString(), "expectedGeneration", current.getGeneration().toString(),
                "configRevision", current.getGitConfigRevision().toString(), "repositoryKey", repositories.repositoryKey(current), "branch", branch,
                "enabled", config.getBooleanValue("enabled"), "expectedHead", local.get("head"), "expectedRemoteHead", remote.get("developmentHead"),
                "sourceCommitId", sourceCommitId, "contentDigest", source.manifest().getString("contentDigest"),
                "protectionContentDigest", protection.manifest().getString("contentDigest"), "restorePlan", prepared.toFacts());
        sha(facts.getString("expectedHead"), true); sha(facts.getString("expectedRemoteHead"), true);
        assertFrozen(application(appId, user), facts, true, null);
        String fingerprint = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts)); facts.put("fingerprint", fingerprint);
        long expiry = System.currentTimeMillis() + TTL;
        remember(new RestorePlan(user.getUserCode(), facts, prepared, expiry, bytes(source) + bytes(protection)));
        JSONObject view = copy(facts); view.remove("topUnit"); view.remove("restorePlan"); view.remove("expectedRemoteHead");
        view.put("expiresAt", new Date(expiry)); view.put("canExecute", true);
        JSONObject counts = new JSONObject();
        for (ProjectRestoreApplyManager.Decision decision : ProjectRestoreApplyManager.Decision.values()) counts.put(decision.name(), prepared.changes().stream().filter(value -> value.decision() == decision).count());
        view.put("counts", counts);
        view.put("changes", prepared.toFacts().getJSONArray("changes"));
        JSONArray diagnostics = new JSONArray(); diagnostics.addAll(source.manifest().getJSONObject("coverage").getJSONArray("diagnostics")); diagnostics.addAll(protection.manifest().getJSONObject("coverage").getJSONArray("diagnostics"));
        view.put("diagnostics", diagnostics); return view;
    }

    @Override
    public JSONObject execute(String appId, JSONObject command, UserInfo user) throws Exception {
        validate(command); String requestFingerprint = requestFingerprint(command);
        ApplicationVersionOperation previous = operations.getInternalByIdempotency(appId, command.getString("idempotencyKey"), user);
        if (previous != null) {
            if (previous.getType() != ApplicationVersionOperation.Type.RESTORE || !requestFingerprint.equals(previous.getRequestFingerprint())) throw error("idempotency_conflict");
            return operations.getOperation(appId, previous.getOperationId(), user);
        }
        RestorePlan plan = find(command.getString("planId")); ApplicationInfo app = application(appId, user);
        if (plan == null || !user.getUserCode().equals(plan.owner()) || !appId.equals(plan.facts().getString("applicationId")) || !app.getTopUnit().equals(plan.facts().getString("topUnit"))) throw error("stale_plan");
        for (String field : List.of("fingerprint", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision"))
            if (!Objects.equals(command.get(field), plan.facts().get(field))) throw error("stale_plan");
        assertFrozen(app, plan.facts(), true, null);
        return repositories.withRepositoryLock(app, () -> {
            ApplicationInfo current = application(appId, user); assertFrozen(current, plan.facts(), true, null);
            assertHeads(current, plan.facts());
            JSONObject input = copy(plan.facts()); input.put("note", "Project restore from " + input.getString("sourceCommitId"));
            OperationBeginResult begin = operations.begin(appId, ApplicationVersionOperation.Type.RESTORE, command.getString("idempotencyKey"), requestFingerprint,
                    command.getString("expectedRevision"), command.getString("expectedGeneration"), input, user);
            if (!begin.created()) return operations.getOperation(appId, begin.operation().getOperationId(), user);
            return run(appId, begin.operation(), plan.applyPlan().sourceArchive(), plan.applyPlan().protectionArchive(), user);
        });
    }

    @Override
    public JSONObject retry(String appId, String operationId, UserInfo user) throws Exception {
        ApplicationVersionOperation original = operations.getInternal(appId, operationId, user);
        if (original.getType() != ApplicationVersionOperation.Type.RESTORE) throw error("operation_type");
        if (original.getState() == ApplicationVersionOperation.State.SUCCEEDED) return operations.getOperation(appId, operationId, user);
        if (original.getState() == ApplicationVersionOperation.State.RUNNING || !Set.of(ApplicationVersionOperation.Phase.ARTIFACT_READY,
                ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                ApplicationVersionOperation.Phase.REMOTE_VERIFIED).contains(original.getPhase())) throw error("review_required");
        ApplicationInfo app = application(appId, user);
        return repositories.withRepositoryLock(app, () -> {
            ApplicationVersionOperation operation = operations.getInternal(appId, operationId, user);
            assertFrozen(application(appId, user), operation.getFrozenInputJson(), operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY, operation);
            ProjectArchivePackage source = null, protection = null;
            if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                source = artifacts.read(operation.getArtifactKey(), operation.getContentDigest());
                protection = artifacts.read(operation.getProtectionArtifactKey(), operation.getFrozenInputJson().getString("protectionContentDigest"));
                frozen(operation, source, protection); assertHeads(app, operation.getFrozenInputJson());
            } else {
                ProjectArchivePackage applied = appliedArchive(operation);
                if (operation.getPhase() != ApplicationVersionOperation.Phase.DB_APPLIED) verifyCommit(app, operation, applied);
            }
            operation = operations.retry(appId, operationId, operation.getPhase(), user);
            return run(appId, operation, source, protection, user);
        });
    }

    private JSONObject run(String appId, ApplicationVersionOperation operation, ProjectArchivePackage source, ProjectArchivePackage protection, UserInfo user) throws Exception {
        try {
            JSONObject input = operation.getFrozenInputJson();
            if (operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED) {
                frozen(operation, source, protection);
                String sourceKey = artifacts.write(operation.getOperationId(), "restore-source", source);
                String protectionKey = artifacts.write(operation.getOperationId(), "protection", protection);
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
                        new JSONObject(), sourceKey, protectionKey, source.manifest().getString("contentDigest"), user);
            }
            if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                ApplicationInfo current = application(appId, user); assertFrozen(current, input, true, operation); assertHeads(current, input);
                source = artifacts.read(operation.getArtifactKey(), operation.getContentDigest());
                protection = artifacts.read(operation.getProtectionArtifactKey(), input.getString("protectionContentDigest"));
                applyManager.apply(appId, frozen(operation, source, protection).withOperationId(operation.getOperationId()), user);
                operation = operations.getInternal(appId, operation.getOperationId(), user);
            }
            ProjectArchivePackage applied = appliedArchive(operation);
            ApplicationInfo current = application(appId, user); assertFrozen(current, input, false, operation);
            if (operation.getPhase() == ApplicationVersionOperation.Phase.DB_APPLIED) {
                String restoreKey = artifacts.write(operation.getOperationId(), "restore", applied);
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), operation.getPhase(),
                        JSONObject.of("restoreArtifactKey", restoreKey, "restoreContentDigest", applied.manifest().getString("contentDigest")), null, null, null, user);
                JSONObject commit = repositories.createSnapshotCommit(current, ProjectArchiveIO.treeFiles(applied), input.getString("branch"), input.getString("expectedHead"), operation.getOperationId(), input.getString("note"));
                sha(commit.getString("commitId"), false);
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.LOCAL_COMMITTED,
                        JSONObject.of("commitId", commit.getString("commitId"), "branch", input.getString("branch")), null, null, null, user);
            }
            verifyCommit(current, operation, applied);
            String commitId = operation.getCheckpointJson().getString("commitId");
            if (input.getBooleanValue("enabled")) {
                if (operation.getPhase() == ApplicationVersionOperation.Phase.LOCAL_COMMITTED) {
                    current = application(appId, user); assertFrozen(current, input, false, operation);
                    repositories.pushBranch(current, input.getString("branch"), commitId, input.getString("expectedRemoteHead"));
                    operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                            JSONObject.of("remoteCommitId", commitId), null, null, null, user);
                }
                if (operation.getPhase() == ApplicationVersionOperation.Phase.BRANCH_PUSHED) {
                    if (!commitId.equals(repositories.getRemoteStatus(current).getString("developmentHead"))) throw error("remote_not_verified");
                    operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.REMOTE_VERIFIED,
                            JSONObject.of("remoteVerified", true), null, null, null, user);
                }
            }
            operations.markSucceeded(appId, operation.getOperationId(), operation.getPhase(), JSONObject.of("commitId", commitId, "sourceCommitId", input.getString("sourceCommitId"),
                    "restoreContentDigest", applied.manifest().getString("contentDigest"), "syncStatus", input.getBooleanValue("enabled") ? "REMOTE_VERIFIED" : "LOCAL_ONLY"), user);
        } catch (Exception failure) {
            try {
                ApplicationVersionOperation current = operations.getInternal(appId, operation.getOperationId(), user);
                if (current.getState() != ApplicationVersionOperation.State.SUCCEEDED) {
                    if (current.getCheckpointJson() != null && current.getCheckpointJson().getBooleanValue("dbApplied"))
                        operations.markNeedsReview(appId, current.getOperationId(), current.getPhase(), "DB_APPLIED_GIT_PENDING", I18nSupport.getMessage("error.project_restore.execution_failed"), user);
                    else operations.markFailed(appId, current.getOperationId(), current.getPhase(), "RESTORE_FAILED", I18nSupport.getMessage("error.project_restore.execution_failed"), user);
                }
            } catch (Exception journalUnavailable) { throw error("review_required"); }
        }
        return operations.getOperation(appId, operation.getOperationId(), user);
    }

    private void verifyCommit(ApplicationInfo app, ApplicationVersionOperation operation, ProjectArchivePackage applied) throws Exception {
        String commitId = operation.getCheckpointJson().getString("commitId"); sha(commitId, false);
        Map<String, byte[]> actual = repositories.readCommit(app, commitId), expected = ProjectArchiveIO.treeFiles(applied);
        ProjectArchivePackage recorded = ProjectArchiveIO.readTree(actual); assertArchive(app, recorded);
        if (!actual.keySet().equals(expected.keySet()) || actual.entrySet().stream().anyMatch(row -> !Arrays.equals(row.getValue(), expected.get(row.getKey())))) throw error("review_required");
        if (!commitId.equals(repositories.getRepositoryStatus(app, operation.getFrozenInputJson().getString("branch")).getString("head"))) throw error("head_changed");
    }

    private ProjectArchivePackage appliedArchive(ApplicationVersionOperation operation) throws Exception {
        ProjectArchivePackage applied = ProjectRestoreAppliedArchiveSupport.read(operation);
        String key = operation.getCheckpointJson().getString("restoreArtifactKey");
        if (key == null) {
            if (operation.getPhase() != ApplicationVersionOperation.Phase.DB_APPLIED) throw error("review_required");
            return applied;
        }
        if (!("operations/" + operation.getOperationId() + "/restore.zip").equals(key)) throw error("review_required");
        ProjectArchivePackage stored = artifacts.read(key, operation.getCheckpointJson().getString("restoreContentDigest"));
        Map<String, byte[]> expected = ProjectArchiveIO.treeFiles(applied), actual = ProjectArchiveIO.treeFiles(stored);
        if (!actual.keySet().equals(expected.keySet()) || actual.entrySet().stream().anyMatch(row -> !Arrays.equals(row.getValue(), expected.get(row.getKey())))) throw error("review_required");
        return stored;
    }

    private FrozenPlan frozen(ApplicationVersionOperation operation, ProjectArchivePackage source, ProjectArchivePackage protection) {
        JSONObject input = operation.getFrozenInputJson(); if (input == null || source == null || protection == null) throw error("review_required");
        FrozenPlan plan = FrozenPlan.fromFacts(input.getJSONObject("restorePlan"), source, protection);
        ApplicationInfo scope = new ApplicationInfo(); scope.setApplicationId(operation.getApplicationId()); scope.setTopUnit(operation.getTopUnit()); scope.setProjectIdentity(operation.getProjectIdentity());
        assertArchive(scope, source); assertArchive(scope, protection);
        if (operation.getPhase() != ApplicationVersionOperation.Phase.PREPARED && (!("operations/" + operation.getOperationId() + "/restore-source.zip").equals(operation.getArtifactKey())
                || !("operations/" + operation.getOperationId() + "/protection.zip").equals(operation.getProtectionArtifactKey()))) throw error("review_required");
        if (!Objects.equals(plan.expectedProjectIdentity(), operation.getProjectIdentity()) || !Objects.equals(plan.expectedProjectRevision(), operation.getExpectedRevision())
                || !Objects.equals(plan.expectedGeneration(), operation.getExpectedGeneration()) || !Objects.equals(source.manifest().getString("contentDigest"), input.getString("contentDigest"))
                || !Objects.equals(protection.manifest().getString("contentDigest"), input.getString("protectionContentDigest"))
                || !plan.expectedProjectRevision().toString().equals(protection.manifest().getString("captureRevision"))) throw error("review_required");
        return plan;
    }
    private void assertHeads(ApplicationInfo app, JSONObject input) throws Exception {
        if (!Objects.equals(input.get("expectedHead"), repositories.getRepositoryStatus(app, input.getString("branch")).get("head"))) throw error("head_changed");
        if (!Objects.equals(input.get("expectedRemoteHead"), repositories.getRemoteStatus(app).get("developmentHead"))) throw error("remote_head_changed");
    }
    private void assertFrozen(ApplicationInfo app, JSONObject input, boolean beforeApply, ApplicationVersionOperation operation) {
        String expectedGeneration = beforeApply ? input == null ? null : input.getString("expectedGeneration") : operation == null || operation.getResultJson() == null ? null : operation.getResultJson().getString("appliedGeneration");
        if (input == null || !app.getApplicationId().equals(input.getString("applicationId")) || !app.getTopUnit().equals(input.getString("topUnit")) || !app.getProjectIdentity().equals(input.getString("projectIdentity"))
                || !app.getGitConfigRevision().toString().equals(input.getString("configRevision")) || !repositories.repositoryKey(app).equals(input.getString("repositoryKey"))
                || !app.getGeneration().toString().equals(expectedGeneration) || !config(app).getString("developmentBranch").equals(input.getString("branch"))
                || config(app).getBooleanValue("enabled") != input.getBooleanValue("enabled") || beforeApply && !app.getProjectRevision().toString().equals(input.getString("expectedRevision"))) throw error("stale_plan");
    }
    private void assertSameState(ApplicationInfo before, ApplicationInfo after) {
        if (!Objects.equals(before.getTopUnit(), after.getTopUnit()) || !Objects.equals(before.getProjectIdentity(), after.getProjectIdentity()) || !Objects.equals(before.getProjectRevision(), after.getProjectRevision())
                || !Objects.equals(before.getGeneration(), after.getGeneration()) || !Objects.equals(before.getGitConfigRevision(), after.getGitConfigRevision()) || !repositories.repositoryKey(before).equals(repositories.repositoryKey(after))) throw error("stale_plan");
    }
    private static void assertArchive(ApplicationInfo app, ProjectArchivePackage archive) {
        ProjectArchiveIO.validate(archive); JSONObject manifest = archive.manifest();
        if (!"FULL".equals(manifest.getString("packageScope")) || !"DRAFT".equals(manifest.getString("snapshotType")) || !app.getApplicationId().equals(manifest.getString("sourceApplicationId"))
                || !app.getTopUnit().equals(manifest.getString("sourceTopUnit")) || !app.getProjectIdentity().equals(manifest.getString("sourceProjectIdentity"))) throw error("archive_invalid");
    }
    private ApplicationInfo application(String appId, UserInfo user) {
        ApplicationInfo app = applications.getObjectById(appId);
        if (app == null || user == null || user.getUserCode() == null || !"T".equals(app.getAppStatus()) || app.getProjectRevision() == null || app.getGeneration() == null || app.getGitConfigRevision() == null) throw error("application_invalid");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), appId, user.getUserCode()); config(app); return app;
    }
    private static JSONObject config(ApplicationInfo app) { return GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity()); }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(ProjectArchiveSupport.canonicalBytes(value)); }
    private static long bytes(ProjectArchivePackage archive) { return archive.files().values().stream().mapToLong(value -> value.length).sum(); }
    private static String requestFingerprint(JSONObject command) { JSONObject facts = copy(command); facts.remove("idempotencyKey"); return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts)); }
    private static void sha(String value, boolean nullable) { if (value == null && nullable) return; if (value == null || !value.matches("[0-9a-f]{40}")) throw error("sha_invalid"); }
    private static void validate(JSONObject command) {
        if (command == null || !command.keySet().equals(REQUIRED)
                || !(command.get("planId") instanceof String id) || !id.matches("[A-Za-z0-9_-]{22}") || !(command.get("fingerprint") instanceof String digest) || !digest.matches("[0-9a-f]{64}")
                || !(command.get("idempotencyKey") instanceof String key) || !key.matches("[!-~]{1,64}")) throw error("input");
        for (String field : List.of("expectedRevision", "expectedGeneration", "configRevision")) { if (!(command.get(field) instanceof String value)) throw error("input"); GitConfigValidator.parseRevision(value); }
        if (command.get("expectedHead") != null && !(command.get("expectedHead") instanceof String)) throw error("input"); sha(command.getString("expectedHead"), true);
    }
    private synchronized void remember(RestorePlan plan) {
        plans.values().removeIf(value -> value.expiry() <= System.currentTimeMillis());
        long stored = plans.values().stream().mapToLong(RestorePlan::bytes).sum();
        while (!plans.isEmpty() && (plans.size() >= 16 || stored + plan.bytes() > 512L << 20)) { String first = plans.keySet().iterator().next(); stored -= plans.remove(first).bytes(); }
        plans.put(plan.facts().getString("planId"), plan);
    }
    private synchronized RestorePlan find(String id) { RestorePlan plan = plans.get(id); return plan == null || plan.expiry() <= System.currentTimeMillis() ? null : plan; }
    private static ObjectException error(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_restore." + key)); }
}
