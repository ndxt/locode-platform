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
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Synchronous orchestration. Database journal transactions never contain Git or ZIP work. */
@Service("projectGitManager")
public class ProjectGitManagerImpl implements ProjectGitManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ProjectSnapshotManager snapshotManager;
    @Autowired private GitRepoManager gitRepoManager;
    @Autowired private ApplicationVersionOperationManager operationManager;
    @Autowired private ProjectVersionArtifactManager artifactManager;
    @Autowired private ProjectSnapshotDatabaseLoader databaseLoader;
    private static final long TTL = 30 * 60 * 1000L;
    private static final Set<String> FIELDS = Set.of("planId", "fingerprint", "idempotencyKey", "expectedRevision",
            "expectedGeneration", "expectedHead", "configRevision", "note");
    private static final Set<String> OBJECT_FIELDS = Set.of("kind", "sourceId", "idempotencyKey", "expectedGeneration", "note");
    private final Map<String, SnapshotPlan> plans = new LinkedHashMap<>();
    private record SnapshotPlan(String owner, JSONObject facts, ProjectArchivePackage archive, long expiry, long bytes) { }

    @Override
    public JSONObject status(String appId, UserInfo user) throws Exception {
        ApplicationInfo app = app(appId, user);
        JSONObject config = config(app);
        JSONObject view = gitRepoManager.getRepositoryStatus(app, GitConfigValidator.DEVELOPMENT_BRANCH);
        view.put("projectIdentity", app.getProjectIdentity()); view.put("projectRevision", app.getProjectRevision().toString());
        view.put("generation", app.getGeneration().toString()); view.put("configRevision", app.getGitConfigRevision().toString());
        view.put("enabled", config.getBooleanValue("enabled"));
        return view;
    }

    @Override
    public JSONArray commits(String appId, int count, UserInfo user) throws Exception {
        ApplicationInfo app = app(appId, user);
        return gitRepoManager.getCommits(app, GitConfigValidator.DEVELOPMENT_BRANCH, count);
    }

    @Override
    public JSONObject objectHistory(String appId, String kind, String sourceId, int count, UserInfo user) throws Exception {
        ApplicationInfo app = app(appId, user);
        return gitRepoManager.getObjectHistory(app, GitConfigValidator.DEVELOPMENT_BRANCH, kind, sourceId, count);
    }

    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public JSONObject objectCurrent(String appId, String kind, String sourceId, UserInfo user) {
        SnapshotDefinition nativeDefinition = databaseLoader.loadObject(app(appId, user), kind, sourceId);
        SnapshotDefinition definition = "document".equals(kind) ? nativeDefinition : ProjectImportSourceIdentity.exportDefinition(nativeDefinition);
        return JSONObject.of("kind", kind, "sourceId", sourceId, "state", definition.state(),
                "version", definition.version(), "body", definition.body());
    }

    @Override
    public JSONObject commitObject(String appId, JSONObject command, UserInfo user) throws Exception {
        validateObjectCommand(command);
        JSONObject requestFacts = copy(command); requestFacts.remove("idempotencyKey"); requestFacts.put("note", objectNote(command));
        String fingerprint = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(requestFacts));
        ApplicationVersionOperation previous = operationManager.getInternalByIdempotency(appId, command.getString("idempotencyKey"), user);
        if (previous != null) {
            if (previous.getType() != ApplicationVersionOperation.Type.SNAPSHOT || !fingerprint.equals(previous.getRequestFingerprint())) throw error("idempotency_conflict");
            return operationManager.getOperation(appId, previous.getOperationId(), user);
        }
        ApplicationInfo app = app(appId, user);
        return gitRepoManager.withRepositoryLock(app, () -> {
            ApplicationInfo before = app(appId, user);
            if (command.containsKey("expectedGeneration") && !before.getGeneration().toString().equals(command.getString("expectedGeneration"))) throw error("stale_plan");
            JSONObject config = config(before);
            String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
            String parent = gitRepoManager.getRepositoryStatus(before, branch).getString("head");
            JSONObject remote = gitRepoManager.getRemoteStatus(before);
            ProjectArchivePackage captured = snapshotManager.captureForObjectCommit(appId, user);
            ApplicationInfo current = app(appId, user);
            if (!Objects.equals(before.getProjectRevision(), current.getProjectRevision())
                    || !Objects.equals(before.getGeneration(), current.getGeneration())
                    || !Objects.equals(before.getGitConfigRevision(), current.getGitConfigRevision())
                    || !current.getProjectRevision().toString().equals(captured.manifest().getString("captureRevision"))) throw error("stale_plan");
            ProjectArchivePackage archive = ProjectObjectCommitArchive.merge(parent == null ? null : readArchive(current, parent), captured,
                    command.getString("kind"), command.getString("sourceId"));
            JSONObject input = JSONObject.of("projectIdentity", current.getProjectIdentity(), "topUnit", current.getTopUnit(),
                    "applicationId", appId, "expectedRevision", current.getProjectRevision().toString(), "expectedGeneration", current.getGeneration().toString(),
                    "configRevision", current.getGitConfigRevision().toString(), "repositoryKey", gitRepoManager.repositoryKey(current),
                    "branch", branch, "expectedHead", parent, "expectedRemoteHead", remote.get("developmentHead"),
                    "enabled", config.getBooleanValue("enabled"), "contentDigest", archive.manifest().getString("contentDigest"),
                    "packageScope", archive.manifest().getString("packageScope"), "snapshotType", "DRAFT", "kind", command.getString("kind"),
                    "sourceId", command.getString("sourceId"), "note", objectNote(command));
            assertFrozen(current, input, true);
            OperationBeginResult begin = operationManager.begin(appId, ApplicationVersionOperation.Type.SNAPSHOT, command.getString("idempotencyKey"),
                    fingerprint, input.getString("expectedRevision"), input.getString("expectedGeneration"), input, user);
            if (!begin.created()) return operationManager.getOperation(appId, begin.operation().getOperationId(), user);
            return run(appId, begin.operation(), archive, user);
        });
    }

    @Override
    public JSONObject commit(String appId, String commitId, UserInfo user) throws Exception {
        ProjectArchivePackage archive = readArchive(app(appId, user), commitId);
        return JSONObject.of("commitId", commitId, "manifest", archive.manifest());
    }

    @Override
    public byte[] commitArchive(String appId, String commitId, UserInfo user) throws Exception {
        ApplicationInfo app = app(appId, user);
        ProjectArchivePackage archive = ProjectArchiveIO.readTree(gitRepoManager.readDevelopmentCommit(app, commitId));
        if (!"DRAFT".equals(archive.manifest().getString("snapshotType"))) throw error("archive_invalid");
        return ProjectArchiveIO.writeZip(archive);
    }

    @Override
    public String file(String appId, String commitId, String path, UserInfo user) throws Exception {
        ProjectArchivePackage archive = readArchive(app(appId, user), commitId);
        byte[] bytes = archive.file(path);
        if (bytes == null) throw error("path_invalid");
        try { return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString(); }
        catch (CharacterCodingException invalid) { throw error("archive_invalid"); }
    }

    @Override
    public JSONArray diff(String appId, String oldCommit, String newCommit, UserInfo user) throws Exception {
        ApplicationInfo app = app(appId, user);
        readArchive(app, oldCommit); readArchive(app, newCommit);
        return gitRepoManager.getDiff(app, oldCommit, newCommit);
    }

    @Override
    public JSONObject snapshotPlan(String appId, UserInfo user) throws Exception {
        ApplicationInfo before = app(appId, user);
        ProjectArchivePackage archive = capture(appId, user);
        ApplicationInfo app = app(appId, user);
        if (!Objects.equals(before.getProjectRevision(), app.getProjectRevision()) || !Objects.equals(before.getGeneration(), app.getGeneration())
                || !archive.manifest().getString("captureRevision").equals(app.getProjectRevision().toString())) throw error("stale_plan");
        JSONObject config = config(app);
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        JSONObject local = gitRepoManager.getRepositoryStatus(app, branch), remote;
        JSONArray diagnostics = new JSONArray();
        boolean valid = true;
        try { ProjectArchiveIO.validate(archive); }
        catch (ObjectException invalidArchive) {
            valid = false;
            diagnostics.add(JSONObject.of("code", "ARCHIVE_PRECHECK_FAILED", "severity", "ERROR", "message", invalidArchive.getMessage()));
        }
        boolean remoteKnown = true;
        try { remote = gitRepoManager.getRemoteStatus(app); }
        catch (Exception unavailable) {
            remoteKnown = false; remote = new JSONObject();
            diagnostics.add(JSONObject.of("code", "REMOTE_UNAVAILABLE", "severity", "ERROR", "message", I18nSupport.getMessage("error.project_git.remote_unavailable")));
        }
        JSONObject facts = JSONObject.of("planId", UuidOpt.getUuidAsString22(), "applicationId", appId, "topUnit", app.getTopUnit(),
                "projectIdentity", app.getProjectIdentity(), "expectedRevision", app.getProjectRevision().toString(),
                "expectedGeneration", app.getGeneration().toString(), "configRevision", app.getGitConfigRevision().toString(),
                "repositoryKey", gitRepoManager.repositoryKey(app), "expectedHead", local.get("head"), "branch", branch,
                "enabled", config.getBooleanValue("enabled"), "expectedRemoteHead", remote.get("developmentHead"),
                "contentDigest", archive.manifest().getString("contentDigest"), "packageScope", "FULL", "snapshotType", "DRAFT");
        String fingerprint = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts));
        facts.put("fingerprint", fingerprint);
        long expiry = System.currentTimeMillis() + TTL;
        if (valid && remoteKnown) remember(new SnapshotPlan(user.getUserCode(), facts, archive, expiry, archive.fileBytes()));
        JSONObject view = copy(facts);
        view.remove("topUnit"); view.remove("expectedRemoteHead");
        view.put("expiresAt", new Date(expiry)); view.put("canExecute", valid && remoteKnown);
        view.put("counts", JSONObject.of("objects", archive.manifest().getJSONArray("objects").size(), "files", archive.filePaths().size()));
        view.put("diagnostics", diagnostics);
        return view;
    }

    @Override
    public byte[] snapshotPlanArchive(String appId, String planId, UserInfo user) throws Exception {
        ApplicationInfo app = app(appId, user);
        SnapshotPlan plan = find(planId);
        if (plan == null || !plan.owner().equals(user.getUserCode()) || !appId.equals(plan.facts().getString("applicationId"))
                || !app.getTopUnit().equals(plan.facts().getString("topUnit"))
                || !app.getProjectIdentity().equals(plan.facts().getString("projectIdentity"))) throw error("stale_plan");
        return ProjectArchiveIO.writeZip(plan.archive());
    }

    @Override
    public JSONObject snapshot(String appId, JSONObject command, UserInfo user) throws Exception {
        validateCommand(command);
        String fingerprint = requestFingerprint(command);
        ApplicationVersionOperation previous = operationManager.getInternalByIdempotency(appId, command.getString("idempotencyKey"), user);
        if (previous != null) {
            if (previous.getType() != ApplicationVersionOperation.Type.SNAPSHOT || !fingerprint.equals(previous.getRequestFingerprint())) throw error("idempotency_conflict");
            return operationManager.getOperation(appId, previous.getOperationId(), user);
        }
        SnapshotPlan plan = find(command.getString("planId"));
        ApplicationInfo app = app(appId, user);
        if (plan == null || !plan.owner().equals(user.getUserCode()) || !appId.equals(plan.facts().getString("applicationId"))
                || !app.getTopUnit().equals(plan.facts().getString("topUnit"))) throw error("stale_plan");
        for (String field : List.of("fingerprint", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision")) {
            if (field.equals("configRevision") && !command.containsKey(field)) continue;
            if (!Objects.equals(command.get(field), plan.facts().get(field))) throw error("stale_plan");
        }
        assertFrozen(app, plan.facts(), true);
        // Also verifies content written through existing domain entry points before all write gates are installed.
        if (!capture(appId, user).manifest().getString("contentDigest").equals(plan.facts().getString("contentDigest"))) throw error("stale_plan");
        return gitRepoManager.withRepositoryLock(app, () -> {
            ApplicationInfo current = app(appId, user); assertFrozen(current, plan.facts(), true);
            if (!Objects.equals(gitRepoManager.getRepositoryStatus(current, plan.facts().getString("branch")).get("head"), command.get("expectedHead"))) throw error("stale_plan");
            JSONObject input = copy(plan.facts()); input.put("note", note(command));
            input.put("tracking", JSONObject.of("kind", "snapshot", "command", copy(command)));
            OperationBeginResult begin = operationManager.begin(appId, ApplicationVersionOperation.Type.SNAPSHOT, command.getString("idempotencyKey"),
                    fingerprint, command.getString("expectedRevision"), command.getString("expectedGeneration"), input, user);
            if (!begin.created()) return operationManager.getOperation(appId, begin.operation().getOperationId(), user);
            return run(appId, begin.operation(), plan.archive(), user);
        });
    }

    @Override
    public JSONObject retrySnapshot(String appId, String id, UserInfo user) throws Exception {
        ApplicationVersionOperation original = operationManager.getInternal(appId, id, user);
        if (original.getType() != ApplicationVersionOperation.Type.SNAPSHOT) throw error("operation_type");
        if (Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(original.getState())) return operationManager.getOperation(appId, id, user);
        if (original.getState() == ApplicationVersionOperation.State.RUNNING || original.getPhase() == ApplicationVersionOperation.Phase.PREPARED) throw error("review_required");
        ApplicationInfo app = app(appId, user); assertFrozen(app, original.getFrozenInputJson(), false);
        return gitRepoManager.withRepositoryLock(app, () -> {
            ApplicationVersionOperation operation = operationManager.getInternal(appId, id, user);
            ProjectArchivePackage archive = artifactManager.read(operation.getArtifactKey(), operation.getContentDigest());
            assertArchive(app, archive);
            if (operation.getPhase() != ApplicationVersionOperation.Phase.ARTIFACT_READY) verifyCommit(app, operation, archive);
            operation = operationManager.retry(appId, id, operation.getPhase(), user);
            return run(appId, operation, archive, user);
        });
    }

    private JSONObject run(String appId, ApplicationVersionOperation operation, ProjectArchivePackage archive, UserInfo user) throws Exception {
        boolean uncertain = false;
        try {
            JSONObject input = operation.getFrozenInputJson();
            ApplicationInfo app = app(appId, user); assertFrozen(app, input, false); assertArchive(app, archive);
            if (operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED) {
                String key = artifactManager.write(operation.getOperationId(), "snapshot", archive);
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
                        new JSONObject(), key, null, archive.manifest().getString("contentDigest"), user);
            }
            if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                uncertain = true;
                String parent = input.getString("expectedHead");
                boolean noChange = parent != null && parent.equals(gitRepoManager.getRepositoryStatus(app, input.getString("branch")).getString("head"))
                        && archive.manifest().getString("contentDigest").equals(readArchive(app, parent).manifest().getString("contentDigest"));
                JSONObject commit = noChange ? JSONObject.of("commitId", parent)
                        : gitRepoManager.createSnapshotCommit(app, tree(archive), input.getString("branch"), parent,
                                operation.getOperationId(), input.getString("note"));
                operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.LOCAL_COMMITTED,
                        JSONObject.of("commitId", commit.getString("commitId"), "branch", input.getString("branch"), "noChange", noChange), null, null, null, user);
                uncertain = false;
            }
            String commitId = operation.getCheckpointJson().getString("commitId");
            verifyCommit(app, operation, archive);
            if (input.getBooleanValue("enabled")) {
                if (operation.getPhase() == ApplicationVersionOperation.Phase.LOCAL_COMMITTED) {
                    assertFrozen(app(appId, user), input, false); uncertain = true;
                    gitRepoManager.pushBranch(app, input.getString("branch"), commitId, input.getString("expectedRemoteHead"));
                    operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                            JSONObject.of("remoteCommitId", commitId), null, null, null, user); uncertain = false;
                }
                if (operation.getPhase() == ApplicationVersionOperation.Phase.BRANCH_PUSHED) {
                    JSONObject remote = gitRepoManager.getRemoteStatus(app);
                    if (!commitId.equals(remote.getString("developmentHead"))) throw error("remote_not_verified");
                    operation = operationManager.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.REMOTE_VERIFIED,
                            JSONObject.of("remoteVerified", true), null, null, null, user);
                }
            }
            operationManager.markSucceeded(appId, operation.getOperationId(), operation.getPhase(),
                    JSONObject.of("commitId", commitId, "syncStatus", input.getBooleanValue("enabled") ? "REMOTE_VERIFIED" : "LOCAL_ONLY",
                            "contentDigest", operation.getContentDigest(), "noChange", operation.getCheckpointJson().getBooleanValue("noChange")), user);
        } catch (Exception failure) {
            String message = I18nSupport.getMessage("error.project_git.execution_failed");
            try {
                ApplicationVersionOperation current = operationManager.getInternal(appId, operation.getOperationId(), user);
                if (uncertain) operationManager.markNeedsReview(appId, current.getOperationId(), current.getPhase(), "SNAPSHOT_NEEDS_REVIEW", message, user);
                else operationManager.markFailed(appId, current.getOperationId(), current.getPhase(), "SNAPSHOT_FAILED", message, user);
            } catch (Exception journalUnavailable) { throw error("review_required"); }
        }
        return operationManager.getOperation(appId, operation.getOperationId(), user);
    }

    private void verifyCommit(ApplicationInfo app, ApplicationVersionOperation operation, ProjectArchivePackage archive) throws Exception {
        String id = operation.getCheckpointJson().getString("commitId");
        if (id == null) throw error("review_required");
        ProjectArchivePackage recorded = readArchive(app, id);
        if (!recorded.manifest().getString("contentDigest").equals(archive.manifest().getString("contentDigest"))) throw error("review_required");
        if (!id.equals(gitRepoManager.getRepositoryStatus(app, operation.getFrozenInputJson().getString("branch")).getString("head"))) throw error("head_changed");
    }

    private ProjectArchivePackage readArchive(ApplicationInfo app, String commitId) throws Exception {
        ProjectArchivePackage archive = ProjectArchiveIO.readTree(gitRepoManager.readCommit(app, commitId));
        assertArchive(app, archive); return archive;
    }

    private static Map<String, byte[]> tree(ProjectArchivePackage archive) {
        return ProjectArchiveIO.treeFiles(archive);
    }

    private ProjectArchivePackage capture(String appId, UserInfo user) {
        return snapshotManager.capture(appId, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), user);
    }

    private void assertFrozen(ApplicationInfo app, JSONObject input, boolean contentRevision) {
        if (input == null || !app.getProjectIdentity().equals(input.getString("projectIdentity")) || !app.getTopUnit().equals(input.getString("topUnit"))
                || !app.getGitConfigRevision().toString().equals(input.getString("configRevision")) || !gitRepoManager.repositoryKey(app).equals(input.getString("repositoryKey"))
                || !app.getGeneration().toString().equals(input.getString("expectedGeneration"))
                || contentRevision && !app.getProjectRevision().toString().equals(input.getString("expectedRevision"))) throw error("stale_plan");
    }

    private static void assertArchive(ApplicationInfo app, ProjectArchivePackage archive) {
        JSONObject manifest = archive.manifest();
        if (!Set.of("FULL", "PARTIAL").contains(manifest.getString("packageScope")) || !app.getProjectIdentity().equals(manifest.getString("sourceProjectIdentity"))
                || !app.getApplicationId().equals(manifest.getString("sourceApplicationId")) || !app.getTopUnit().equals(manifest.getString("sourceTopUnit"))) throw error("archive_invalid");
    }

    private ApplicationInfo app(String id, UserInfo user) {
        ApplicationInfo app = applicationInfoDao.getObjectById(id);
        if (app == null || user == null || user.getUserCode() == null) throw error("application_invalid");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), id, user.getUserCode());
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus())) throw error("application_invalid");
        config(app);
        if (app.getProjectRevision() == null || app.getGeneration() == null || app.getGitConfigRevision() == null) throw error("application_invalid");
        return app;
    }

    private static JSONObject config(ApplicationInfo app) { return GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity()); }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(ProjectArchiveSupport.canonicalBytes(value)); }
    private static String note(JSONObject command) { String note = command.getString("note"); return note == null || note.isBlank() ? "Project snapshot" : note; }
    private static String objectNote(JSONObject command) { String note = command.getString("note"); return note == null || note.isBlank() ? "Commit " + command.getString("kind") + ": " + command.getString("sourceId") : note; }
    private static String requestFingerprint(JSONObject command) { JSONObject facts = copy(command); facts.remove("idempotencyKey"); facts.put("note", note(command)); return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts)); }
    private static void validateCommand(JSONObject command) {
        if (command == null || !FIELDS.containsAll(command.keySet()) || !command.containsKey("expectedHead")
                || !(command.get("planId") instanceof String plan) || !plan.matches("[A-Za-z0-9_-]{22}")
                || !(command.get("fingerprint") instanceof String fingerprint) || !fingerprint.matches("[0-9a-f]{64}")
                || !(command.get("idempotencyKey") instanceof String key) || !key.matches("[!-~]{1,64}")) throw error("invalid_command");
        for (String field : List.of("expectedRevision", "expectedGeneration", "configRevision")) {
            if (field.equals("configRevision") && !command.containsKey(field)) continue;
            if (!(command.get(field) instanceof String revision)) throw error("invalid_command");
            GitConfigValidator.parseRevision(revision);
        }
        if (command.get("expectedHead") != null && (!(command.get("expectedHead") instanceof String head) || !head.matches("[0-9a-f]{40}"))) throw error("invalid_command");
        if (command.get("note") != null && (!(command.get("note") instanceof String text) || text.length() > 2000 || text.indexOf('\u0000') >= 0)) throw error("invalid_command");
    }

    private static void validateObjectCommand(JSONObject command) {
        if (command == null || !OBJECT_FIELDS.containsAll(command.keySet())
                || !(command.get("kind") instanceof String kind) || !Set.of("page", "api", "flow", "document").contains(kind)
                || !(command.get("sourceId") instanceof String sourceId) || sourceId.isBlank() || sourceId.length() > 160 || GitConfigValidator.containsControl(sourceId)
                || !(command.get("idempotencyKey") instanceof String key) || !key.matches("[!-~]{1,64}")) throw error("invalid_command");
        if (command.containsKey("expectedGeneration")) {
            if (!(command.get("expectedGeneration") instanceof String generation)) throw error("invalid_command");
            GitConfigValidator.parseRevision(generation);
        }
        if (command.get("note") != null && (!(command.get("note") instanceof String text) || text.length() > 2000 || text.indexOf('\u0000') >= 0)) throw error("invalid_command");
    }

    private synchronized void remember(SnapshotPlan plan) {
        plans.values().removeIf(old -> old.expiry() <= System.currentTimeMillis());
        long bytes = plans.values().stream().mapToLong(SnapshotPlan::bytes).sum();
        while (!plans.isEmpty() && (plans.size() >= 16 || bytes + plan.bytes() > 512L << 20)) {
            String key = plans.keySet().iterator().next(); bytes -= plans.remove(key).bytes();
        }
        plans.put(plan.facts().getString("planId"), plan);
    }
    private synchronized SnapshotPlan find(String id) { SnapshotPlan plan = plans.get(id); return plan == null || plan.expiry() <= System.currentTimeMillis() ? null : plan; }
    private static ObjectException error(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_git." + key)); }
}
