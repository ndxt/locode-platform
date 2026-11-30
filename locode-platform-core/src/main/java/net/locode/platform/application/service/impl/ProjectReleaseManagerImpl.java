package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.eclipse.jgit.lib.Repository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

/** Formal native snapshot release; only the reservation and final receipt use shared DB transactions. */
@Service("projectReleaseManager")
public class ProjectReleaseManagerImpl implements ProjectReleaseManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ApplicationVersionDao versionDao;
    @Autowired private ApplicationVersionOperationDao operationDao;
    @Autowired private ApplicationVersionOperationManager operationManager;
    @Autowired private ProjectSnapshotManager snapshotManager;
    @Autowired private GitRepoManager gitRepoManager;
    @Autowired private ProjectVersionArtifactManager artifactManager;
    @Autowired private PlatformTransactionManager transactionManager;
    private static final long TTL = 30 * 60 * 1000L;
    private static final Set<String> COMMAND_FIELDS = Set.of("planId", "fingerprint", "idempotencyKey",
            "expectedRevision", "expectedGeneration", "expectedHead", "configRevision", "versionLabel", "note");
    private final Map<String, ReleasePlan> plans = new LinkedHashMap<>();
    private record ReleasePlan(String owner, JSONObject facts, ProjectArchivePackage archive, long expires, long bytes) { }

    @Override
    public byte[] downloadPlan(String appId, String planId, UserInfo user) throws Exception {
        return ProjectArchiveIO.writeZip(ownedPlan(app(appId, user), planId, user).archive());
    }

    private ProjectArchivePackage captureRelease(ApplicationInfo app, UserInfo user) throws Exception {
        ProjectArchivePackage archive = snapshotManager.capture(app.getApplicationId(), new ProjectSnapshotRequest(
                ProjectSnapshotRequest.SnapshotType.RELEASE, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), user);
        ProjectArchiveIO.validate(archive);
        assertArchive(app, archive);
        return archive;
    }

    @Override
    public JSONObject plan(String appId, UserInfo user) throws Exception {
        ApplicationInfo before = app(appId, user);
        ProjectArchivePackage archive = captureRelease(before, user);
        JSONObject manifest = archive.manifest();
        ApplicationInfo current = app(appId, user);
        if (!Objects.equals(before.getProjectRevision(), current.getProjectRevision()) || !Objects.equals(before.getGeneration(), current.getGeneration())
                || !Objects.equals(before.getGitConfigRevision(), current.getGitConfigRevision())
                || !current.getProjectRevision().toString().equals(manifest.getString("captureRevision"))) throw stalePlan();
        String branch = GitConfigValidator.RELEASE_BRANCH;
        JSONObject configuration = config(current);
        String localHead = null, remoteHead = null;
        JSONArray diagnostics = new JSONArray();
        try {
            localHead = gitRepoManager.getRepositoryStatus(current, branch).getString("head");
            if (configuration.getBooleanValue("enabled"))
                remoteHead = gitRepoManager.getRemoteStatus(current).getString("releaseHead");
        } catch (Exception unavailable) {
            diagnostics.add(JSONObject.of("code", "GIT_BASELINE_UNAVAILABLE", "severity", "ERROR",
                    "message", I18nSupport.getMessage("error.project_release.git_status_unavailable")));
        }
        JSONObject publicConfig = copy(configuration); publicConfig.remove("tokenCiphertext"); publicConfig.remove("encryptionVersion");
        JSONObject facts = JSONObject.of("planId", UuidOpt.getUuidAsString22(), "applicationId", current.getApplicationId(), "topUnit", current.getTopUnit(),
                "projectIdentity", current.getProjectIdentity(), "expectedRevision", current.getProjectRevision().toString(), "expectedGeneration", current.getGeneration().toString(),
                "configRevision", current.getGitConfigRevision().toString(), "expectedHead", localHead, "expectedRemoteHead", remoteHead, "canExecute", diagnostics.isEmpty(),
                "repositoryKey", gitRepoManager.repositoryKey(current), "branch", branch, "contentDigest", manifest.getString("contentDigest"), "repository", publicConfig);
        facts.put("fingerprint", ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts)));
        long expiry = System.currentTimeMillis() + TTL;
        remember(new ReleasePlan(user.getUserCode(), facts, archive, expiry, archive.fileBytes()));
        JSONObject result = copy(facts); result.remove("topUnit"); result.remove("expectedRemoteHead"); result.remove("repository");
        result.put("expiresAt", new Date(expiry));
        result.put("counts", JSONObject.of("objects", manifest.getJSONArray("objects").size(), "files", manifest.getJSONArray("files").size()));
        result.put("diagnostics", diagnostics); return result;
    }

    @Override
    public JSONObject execute(String appId, JSONObject command, UserInfo user) throws Exception {
        String tag = validateCommand(command);
        String fingerprint = requestFingerprint(command);
        String key = command.getString("idempotencyKey");
        JSONObject previous = accepted(appId, key, fingerprint, user);
        if (previous != null) return previous;
        ApplicationInfo current = app(appId, user);
        return gitRepoManager.withRepositoryLock(current, () -> {
            // Another delivery may have committed while this one waited for the same repository.
            JSONObject receipt = accepted(appId, key, fingerprint, user);
            if (receipt != null) return receipt;
            ApplicationInfo locked = app(appId, user);
            ReleasePlan plan = ownedPlan(locked, command.getString("planId"), user);
            JSONObject frozen = copy(plan.facts());
            if (!frozen.getBooleanValue("canExecute")) throw stalePlan();
            for (String field : List.of("fingerprint", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision"))
                if (command.containsKey(field) && !Objects.equals(command.get(field), frozen.get(field))) throw stalePlan();
            assertFrozen(locked, frozen, true);
            if (!Objects.equals(gitRepoManager.getRepositoryStatus(locked, frozen.getString("branch")).get("head"), frozen.get("expectedHead"))) throw stalePlan();
            String label = command.getString("versionLabel");
            if (versionDao.findByLabel(locked.getTopUnit(), appId, label) != null) throw rejectedVersion("label_conflict");
            if (gitRepoManager.readTag(locked, tag) != null) throw rejectedVersion("tag_conflict");
            if (!frozen.getString("contentDigest").equals(captureRelease(locked, user).manifest().getString("contentDigest"))) throw stalePlan();
            frozen.put("versionId", UuidOpt.getUuidAsString22());
            frozen.put("versionLabel", label);
            frozen.put("tagName", tag);
            frozen.put("note", Objects.toString(command.get("note"), ""));
            frozen.put("tracking", JSONObject.of("kind", "release", "command", copy(command)));
            OperationBeginResult begin = transaction().execute(status -> {
                ApplicationInfo actual = applicationInfoDao.getApplicationForUpdate(appId); assertFrozen(actual, frozen, true);
                OperationBeginResult created = operationManager.beginInTransaction(appId, ApplicationVersionOperation.Type.RELEASE,
                        command.getString("idempotencyKey"), fingerprint, command.getString("expectedRevision"), command.getString("expectedGeneration"), frozen, user);
                if (created.created() && versionDao.insertReservation(reservation(actual, frozen, created.operation(), user)) != 1) throw error("version_conflict");
                return created;
            });
            if (!begin.created()) return operationManager.getOperation(appId, begin.operation().getOperationId(), user);
            return run(appId, begin.operation(), plan.archive(), user);
        });
    }

    private JSONObject accepted(String appId, String key, String fingerprint, UserInfo user) {
        ApplicationVersionOperation old = operationManager.getInternalByIdempotency(appId, key, user);
        if (old == null) return null;
        if (old.getType() != ApplicationVersionOperation.Type.RELEASE || !fingerprint.equals(old.getRequestFingerprint())) throw error("idempotency_conflict");
        return operationManager.getOperation(appId, old.getOperationId(), user);
    }

    @Override
    public JSONObject retry(String appId, String id, UserInfo user) throws Exception {
        ApplicationVersionOperation original = operationManager.getInternal(appId, id, user);
        if (original.getType() != ApplicationVersionOperation.Type.RELEASE) throw error("operation_type");
        if (Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(original.getState())) return operationManager.getOperation(appId, id, user);
        if (original.getState() == ApplicationVersionOperation.State.RUNNING || original.getPhase() == ApplicationVersionOperation.Phase.PREPARED) throw error("review_required");
        ApplicationInfo current = app(appId, user); assertFrozen(current, original.getFrozenInputJson(), false);
        return gitRepoManager.withRepositoryLock(current, () -> {
            ApplicationVersionOperation operation = operationManager.getInternal(appId, id, user); assertFrozen(app(appId, user), operation.getFrozenInputJson(), false);
            ProjectArchivePackage archive = artifactManager.read(operation.getArtifactKey(), operation.getContentDigest()); assertArchive(current, archive);
            if (operation.getPhase() != ApplicationVersionOperation.Phase.ARTIFACT_READY) verifyCommit(current, operation, archive);
            if (atLeast(operation.getPhase(), ApplicationVersionOperation.Phase.TAG_CREATED)) verifyTag(current, operation);
            if (operation.getPhase() == ApplicationVersionOperation.Phase.REMOTE_VERIFIED) verifyRemoteTag(current, operation);
            operation = operationManager.retry(appId, id, operation.getPhase(), user); return run(appId, operation, archive, user);
        });
    }

    private JSONObject run(String appId, ApplicationVersionOperation operation, ProjectArchivePackage archive, UserInfo user) throws Exception {
        boolean uncertain = false;
        try {
            JSONObject frozen = operation.getFrozenInputJson(); ApplicationInfo current = app(appId, user);
            assertFrozen(current, frozen, false); assertArchive(current, archive);
            if (operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED) {
                String key = artifactManager.write(operation.getOperationId(), "release", archive);
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
                        null, key, null, archive.manifest().getString("contentDigest"), user);
            }
            if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                uncertain = true; String parent = frozen.getString("expectedHead");
                boolean noChange = parent != null && parent.equals(gitRepoManager.getRepositoryStatus(current, frozen.getString("branch")).getString("head"))
                        && archive.manifest().getString("contentDigest").equals(readArchive(current, parent).manifest().getString("contentDigest"));
                String commit = noChange ? parent : gitRepoManager.createSnapshotCommit(current, ProjectArchiveIO.treeFiles(archive), frozen.getString("branch"), parent,
                        operation.getOperationId(), "Project release " + frozen.getString("versionLabel")).getString("commitId");
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.LOCAL_COMMITTED,
                        JSONObject.of("commitId", commit, "branch", frozen.getString("branch"), "noChange", noChange), null, null, null, user);
                updateVersion(operation, "PREPARING"); uncertain = false;
            }
            verifyCommit(current, operation, archive);
            String commit = operation.getCheckpointJson().getString("commitId");
            if (operation.getPhase() == ApplicationVersionOperation.Phase.LOCAL_COMMITTED) {
                assertFrozen(app(appId, user), frozen, false); uncertain = true;
                JSONObject tag = gitRepoManager.createAnnotatedTag(current, frozen.getString("tagName"), commit, operation.getOperationId(), frozen.getString("note"));
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.TAG_CREATED,
                        JSONObject.of("tagName", tag.getString("tagName"), "tagObjectId", tag.getString("tagObjectId")), null, null, null, user);
                updateVersion(operation, remoteEnabled(frozen) ? "SYNC_PENDING" : "PREPARING"); uncertain = false;
            }
            verifyTag(current, operation);
            boolean remoteEnabled = remoteEnabled(frozen);
            if (remoteEnabled && operation.getPhase() == ApplicationVersionOperation.Phase.TAG_CREATED) {
                assertFrozen(app(appId, user), frozen, false); uncertain = true;
                gitRepoManager.pushBranch(current, frozen.getString("branch"), commit, frozen.getString("expectedRemoteHead"));
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                        JSONObject.of("remoteCommitId", commit), null, null, null, user); uncertain = false;
            }
            if (remoteEnabled && operation.getPhase() == ApplicationVersionOperation.Phase.BRANCH_PUSHED) {
                assertFrozen(app(appId, user), frozen, false); uncertain = true;
                gitRepoManager.pushTag(current, frozen.getString("tagName"), operation.getCheckpointJson().getString("tagObjectId"), commit);
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.TAG_PUSHED,
                        null, null, null, null, user); uncertain = false;
            }
            if (remoteEnabled && operation.getPhase() == ApplicationVersionOperation.Phase.TAG_PUSHED) {
                assertFrozen(app(appId, user), frozen, false); uncertain = true;
                if (!commit.equals(gitRepoManager.getRemoteStatus(current).getString("releaseHead"))) throw error("remote_not_verified");
                verifyRemoteTag(current, operation);
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.REMOTE_VERIFIED,
                        JSONObject.of("remoteVerified", true), null, null, null, user); uncertain = false;
            }
            ApplicationVersionOperation.Phase completedPhase = remoteEnabled ? ApplicationVersionOperation.Phase.REMOTE_VERIFIED
                    : ApplicationVersionOperation.Phase.TAG_CREATED;
            if (operation.getPhase() != completedPhase) throw error("review_required");
            if (remoteEnabled) verifyRemoteTag(current, operation);
            ApplicationVersionOperation finalOperation = operation;
            transaction().executeWithoutResult(status -> {
                ApplicationInfo actual = applicationInfoDao.getApplicationForUpdate(appId); assertFrozen(actual, finalOperation.getFrozenInputJson(), false);
                ApplicationVersion version = versionForOperation(finalOperation, true); applyEvidence(version, finalOperation);
                String expected = version.getReleaseState(); version.setReleaseState("RELEASED"); version.setReleaseTime(new Date());
                if (versionDao.compareAndSet(version, expected) != 1) throw error("version_conflict");
                operationManager.markSucceededInTransaction(appId, finalOperation.getOperationId(), completedPhase,
                        JSONObject.of("versionId", version.getAppVersionId(), "commitId", version.getGitCommitId(), "tagName", version.getTagName(),
                                "tagObjectId", version.getTagObjectId(), "contentDigest", version.getContentDigest(), "remoteVerified", remoteEnabled,
                                "syncStatus", remoteEnabled ? "REMOTE_VERIFIED" : "LOCAL_ONLY",
                                "noChange", finalOperation.getCheckpointJson().getBooleanValue("noChange")), user);
            });
        } catch (Exception failure) {
            try {
                ApplicationVersionOperation current = operationManager.getInternal(appId, operation.getOperationId(), user);
                if (current.getState() != ApplicationVersionOperation.State.SUCCEEDED) {
                    String message = I18nSupport.getMessage("error.project_release.execution_failed");
                    if (uncertain || atLeast(current.getPhase(), ApplicationVersionOperation.Phase.LOCAL_COMMITTED))
                        operationManager.markNeedsReview(appId, current.getOperationId(), current.getPhase(), "RELEASE_NEEDS_REVIEW", message, user);
                    else { operationManager.markFailed(appId, current.getOperationId(), current.getPhase(), "RELEASE_FAILED", message, user); updateVersion(current, "FAILED"); }
                }
            } catch (Exception journalFailure) { throw error("review_required"); }
        }
        return operationManager.getOperation(appId, operation.getOperationId(), user);
    }

    private void updateVersion(ApplicationVersionOperation operation, String state) {
        transaction().executeWithoutResult(status -> {
            ApplicationVersion version = versionForOperation(operation, true); applyEvidence(version, operation);
            String expected = version.getReleaseState(); version.setReleaseState(state);
            if (versionDao.compareAndSet(version, expected) != 1) throw error("version_conflict");
        });
    }
    private ApplicationVersion versionForOperation(ApplicationVersionOperation operation, boolean lock) {
        ApplicationVersion version = versionDao.findByOperation(operation.getOperationId(), lock);
        JSONObject facts = operation.getFrozenInputJson();
        if (version == null || !operation.getTopUnit().equals(version.getTopUnit()) || !operation.getApplicationId().equals(version.getApplicationId())
                || !operation.getProjectIdentity().equals(version.getProjectIdentity()) || !facts.getString("versionId").equals(version.getAppVersionId())
                || !facts.getString("repositoryKey").equals(version.getRepositoryKey()) || !facts.getString("tagName").equals(version.getTagName())) throw error("version_conflict");
        return version;
    }
    private static void applyEvidence(ApplicationVersion version, ApplicationVersionOperation operation) {
        JSONObject checkpoint = operation.getCheckpointJson();
        String commit = checkpoint.getString("commitId"), tag = checkpoint.getString("tagObjectId");
        if (version.getGitCommitId() != null && commit != null && !commit.equals(version.getGitCommitId())
                || version.getTagObjectId() != null && tag != null && !tag.equals(version.getTagObjectId())) throw error("version_conflict");
        if (commit != null) version.setGitCommitId(commit);
        if (tag != null) version.setTagObjectId(tag);
    }
    private ApplicationVersion reservation(ApplicationInfo app, JSONObject facts, ApplicationVersionOperation operation, UserInfo user) {
        ApplicationVersion value = new ApplicationVersion(); value.setAppVersionId(facts.getString("versionId")); value.setApplicationId(app.getApplicationId());
        value.setTopUnit(app.getTopUnit()); value.setProjectIdentity(app.getProjectIdentity()); value.setVersionLabel(facts.getString("versionLabel"));
        value.setFormatVersion(2); value.setContentDigest(facts.getString("contentDigest")); value.setRepositoryKey(facts.getString("repositoryKey"));
        value.setTagName(facts.getString("tagName")); value.setReleaseState("PREPARING"); value.setOperationId(operation.getOperationId());
        value.setNoteInfo(facts.getString("note")); value.setCreateTime(new Date()); value.setCreator(user.getUserCode()); return value;
    }

    private void verifyCommit(ApplicationInfo app, ApplicationVersionOperation operation, ProjectArchivePackage archive) throws Exception {
        String commit = operation.getCheckpointJson().getString("commitId");
        boolean gitComplete = operation.getPhase() == ApplicationVersionOperation.Phase.REMOTE_VERIFIED
                || !remoteEnabled(operation.getFrozenInputJson()) && operation.getPhase() == ApplicationVersionOperation.Phase.TAG_CREATED;
        if (commit == null || !gitComplete
                && !commit.equals(gitRepoManager.getRepositoryStatus(app, operation.getFrozenInputJson().getString("branch")).getString("head"))
                || !archive.manifest().getString("contentDigest").equals(readArchive(app, commit).manifest().getString("contentDigest"))) throw error("review_required");
    }
    private void verifyTag(ApplicationInfo app, ApplicationVersionOperation operation) throws Exception {
        JSONObject tag = gitRepoManager.readTag(app, operation.getFrozenInputJson().getString("tagName"));
        if (tag == null || !operation.getOperationId().equals(tag.getString("operationId"))
                || !operation.getCheckpointJson().getString("commitId").equals(tag.getString("commitId"))
                || !operation.getCheckpointJson().getString("tagObjectId").equals(tag.getString("tagObjectId"))) throw error("tag_conflict");
    }
    private void verifyRemoteTag(ApplicationInfo app, ApplicationVersionOperation operation) throws Exception {
        JSONObject tag = gitRepoManager.getRemoteTagStatus(app, operation.getFrozenInputJson().getString("tagName"));
        if (tag == null || !operation.getCheckpointJson().getString("tagObjectId").equals(tag.getString("tagObjectId"))
                || tag.get("commitId") != null && !operation.getCheckpointJson().getString("commitId").equals(tag.getString("commitId"))) throw error("remote_not_verified");
    }
    @Override public JSONArray list(String appId, int limit, UserInfo user) {
        ApplicationInfo current = app(appId, user); if (limit < 1 || limit > 100) throw error("invalid_command");
        JSONArray result = new JSONArray(); for (ApplicationVersion version : versionDao.listReleases(current.getTopUnit(), current.getApplicationId(), current.getProjectIdentity(), limit)) result.add(view(version));
        return result;
    }
    @Override public JSONObject get(String appId, String id, UserInfo user) { return view(version(app(appId, user), id)); }

    @Override public ProjectArchivePackage getReleasedArchive(String appId, String id, UserInfo user) throws Exception {
        ApplicationInfo current = app(appId, user); ApplicationVersion version = version(current, id);
        if (!"RELEASED".equals(version.getReleaseState())) throw error("not_released");
        ApplicationVersionOperation operation = operationDao.getObjectById(version.getOperationId());
        if (operation == null || operation.getFrozenInputJson() == null || operation.getCheckpointJson() == null
                || operation.getType() != ApplicationVersionOperation.Type.RELEASE || operation.getState() != ApplicationVersionOperation.State.SUCCEEDED
                || !current.getTopUnit().equals(operation.getTopUnit()) || !current.getApplicationId().equals(operation.getApplicationId())
                || !current.getProjectIdentity().equals(operation.getProjectIdentity()) || !version.getAppVersionId().equals(operation.getFrozenInputJson().getString("versionId"))
                || !version.getContentDigest().equals(operation.getContentDigest())
                || !version.getTagName().equals(operation.getFrozenInputJson().getString("tagName"))
                || !version.getRepositoryKey().equals(operation.getFrozenInputJson().getString("repositoryKey"))
                || !version.getGitCommitId().equals(operation.getCheckpointJson().getString("commitId"))
                || !version.getTagObjectId().equals(operation.getCheckpointJson().getString("tagObjectId"))) throw error("version_conflict");
        ApplicationInfo historical = new ApplicationInfo(); historical.setApplicationId(current.getApplicationId()); historical.setTopUnit(current.getTopUnit());
        historical.setProjectIdentity(current.getProjectIdentity()); historical.setGitConfig(copy(operation.getFrozenInputJson().getJSONObject("repository")));
        if (!version.getRepositoryKey().equals(gitRepoManager.repositoryKey(historical))) throw error("version_conflict");
        // Local objects are always authoritative. Only a missing historical object may use the
        // current credential, and only while it still belongs to that exact frozen remote.
        JSONObject currentConfig = config(current);
        if (currentConfig.getBooleanValue("enabled") && version.getRepositoryKey().equals(gitRepoManager.repositoryKey(current))) {
            for (String field : List.of("tokenCiphertext", "encryptionVersion"))
                if (currentConfig.get(field) != null) historical.getGitConfig().put(field, currentConfig.get(field));
        }
        return gitRepoManager.withRepositoryLock(historical, () -> {
            verifyTag(historical, operation); ProjectArchivePackage archive = readArchive(historical, version.getGitCommitId());
            if (!version.getContentDigest().equals(archive.manifest().getString("contentDigest"))) throw error("version_conflict"); return archive;
        });
    }
    private ApplicationVersion version(ApplicationInfo app, String id) {
        ApplicationVersion value = versionDao.getObjectById(id);
        if (value == null || !Integer.valueOf(2).equals(value.getFormatVersion()) || value.getReleaseState() == null || !app.getApplicationId().equals(value.getApplicationId())
                || !app.getTopUnit().equals(value.getTopUnit()) || !app.getProjectIdentity().equals(value.getProjectIdentity())) throw error("version_missing"); return value;
    }
    private static JSONObject view(ApplicationVersion version) {
        return JSONObject.of("versionId", version.getAppVersionId(), "versionLabel", version.getVersionLabel(), "state", version.getReleaseState(),
                "contentDigest", version.getContentDigest(), "commitId", version.getGitCommitId(), "tagName", version.getTagName(), "tagObjectId", version.getTagObjectId(),
                "operationId", version.getOperationId(), "note", version.getNoteInfo(), "createdAt", version.getCreateTime(), "createdBy", version.getCreator(), "releasedAt", version.getReleaseTime());
    }
    private static boolean remoteEnabled(JSONObject facts) {
        JSONObject repository = facts.getJSONObject("repository");
        return repository != null && repository.getBooleanValue("enabled");
    }
    private ProjectArchivePackage readArchive(ApplicationInfo app, String commit) throws Exception {
        ProjectArchivePackage archive = ProjectArchiveIO.readTree(gitRepoManager.readCommit(app, commit)); assertArchive(app, archive); return archive;
    }
    private static void assertArchive(ApplicationInfo app, ProjectArchivePackage archive) {
        JSONObject manifest = archive.manifest();
        if (!"FULL".equals(manifest.getString("packageScope")) || !"RELEASE".equals(manifest.getString("snapshotType"))
                || !app.getProjectIdentity().equals(manifest.getString("sourceProjectIdentity")) || !app.getApplicationId().equals(manifest.getString("sourceApplicationId"))
                || !app.getTopUnit().equals(manifest.getString("sourceTopUnit"))) throw error("archive_invalid");
    }
    private void assertFrozen(ApplicationInfo app, JSONObject facts, boolean revision) {
        if (app == null || !app.getApplicationId().equals(facts.getString("applicationId")) || !app.getTopUnit().equals(facts.getString("topUnit"))
                || !app.getProjectIdentity().equals(facts.getString("projectIdentity")) || !app.getGitConfigRevision().toString().equals(facts.getString("configRevision"))
                || !gitRepoManager.repositoryKey(app).equals(facts.getString("repositoryKey")) || !app.getGeneration().toString().equals(facts.getString("expectedGeneration"))
                || revision && !app.getProjectRevision().toString().equals(facts.getString("expectedRevision")))
            throw revision ? stalePlan() : error("stale_plan");
    }
    private ApplicationInfo app(String id, UserInfo user) {
        ApplicationInfo value = applicationInfoDao.getObjectById(id);
        if (value == null || user == null || user.getUserCode() == null) throw error("application_invalid");
        SecurityMetadata.assertAdminOrDeveloper(value.getTopUnit(), value.getApplicationId(), user.getUserCode());
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(value.getAppStatus()) || value.getProjectRevision() == null || value.getGeneration() == null || value.getGitConfigRevision() == null) throw error("application_invalid");
        config(value); versionDao.assertSchemaAvailable(); return value;
    }
    private TransactionTemplate transaction() {
        TransactionTemplate tx = new TransactionTemplate(transactionManager); tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW); return tx;
    }
    private static JSONObject config(ApplicationInfo app) { return GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity()); }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(ProjectArchiveSupport.canonicalBytes(value)); }
    private static boolean atLeast(ApplicationVersionOperation.Phase phase, ApplicationVersionOperation.Phase threshold) { return phase.ordinal() >= threshold.ordinal(); }
    private static String requestFingerprint(JSONObject request) { JSONObject copy = copy(request); copy.remove("idempotencyKey"); return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(copy)); }
    private static String validateCommand(JSONObject command) {
        if (command == null || !COMMAND_FIELDS.containsAll(command.keySet()) || !(command.get("planId") instanceof String plan) || !plan.matches("[A-Za-z0-9_-]{22}")
                || !(command.get("fingerprint") instanceof String fingerprint) || !fingerprint.matches("[0-9a-f]{64}")
                || !(command.get("idempotencyKey") instanceof String key) || !key.matches("[!-~]{1,64}")) throw error("invalid_command");
        for (String field : List.of("expectedRevision", "expectedGeneration", "configRevision")) {
            if ("configRevision".equals(field) && !command.containsKey(field)) continue;
            if (!(command.get(field) instanceof String revision)) throw error("invalid_command"); GitConfigValidator.parseRevision(revision);
        }
        if (command.get("expectedHead") != null && (!(command.get("expectedHead") instanceof String head) || !head.matches("[0-9a-f]{40}"))) throw error("invalid_command");
        if (command.get("note") != null && (!(command.get("note") instanceof String note) || note.length() > 2000 || note.indexOf('\u0000') >= 0))
            throw rejectedVersion("invalid_command");
        return releaseTag(command.get("versionLabel"));
    }
    static String releaseTag(Object value) {
        if (!(value instanceof String label) || label.isBlank() || label.length() > 200
                || !label.equals(label.trim()) || GitConfigValidator.containsControl(label))
            throw rejectedVersion("invalid_command");
        String tag = GitConfigValidator.TAG_PREFIX + label;
        if (!Repository.isValidRefName("refs/tags/" + tag)) throw rejectedVersion("tag_invalid");
        return tag;
    }
    private synchronized void remember(ReleasePlan plan) {
        plans.values().removeIf(value -> value.expires() <= System.currentTimeMillis());
        long bytes = plans.values().stream().mapToLong(ReleasePlan::bytes).sum();
        while (!plans.isEmpty() && (plans.size() >= 16 || bytes + plan.bytes() > 512L << 20)) bytes -= plans.remove(plans.keySet().iterator().next()).bytes();
        plans.put(plan.facts().getString("planId"), plan);
    }
    private synchronized ReleasePlan ownedPlan(ApplicationInfo app, String id, UserInfo user) {
        ReleasePlan plan = plans.get(id);
        if (plan == null || plan.expires() <= System.currentTimeMillis() || !plan.owner().equals(user.getUserCode())
                || !app.getApplicationId().equals(plan.facts().getString("applicationId"))
                || !app.getTopUnit().equals(plan.facts().getString("topUnit"))
                || !app.getProjectIdentity().equals(plan.facts().getString("projectIdentity"))) throw stalePlan();
        return plan;
    }
    private static ObjectException stalePlan() {
        return new ObjectException("RELEASE_PLAN_STALE", ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_release.stale_plan"));
    }
    private static ObjectException rejectedVersion(String suffix) {
        return new ObjectException("RELEASE_VERSION_REJECTED", ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_release." + suffix));
    }
    private static ObjectException error(String suffix) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_release." + suffix)); }
}
