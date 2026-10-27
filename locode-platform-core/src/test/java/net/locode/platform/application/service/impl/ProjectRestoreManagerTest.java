package net.locode.platform.application.service.impl;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.read.ListAppender;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.ProjectRestoreApplyManager;
import net.locode.platform.application.service.ProjectReleaseManager;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Change;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Decision;
import net.locode.platform.application.service.ProjectRestoreApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.slf4j.LoggerFactory;
import org.springframework.test.util.ReflectionTestUtils;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.RefUpdate;
import org.eclipse.jgit.storage.file.FileRepositoryBuilder;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.*;

/** Real native packages, durable ZIPs, production checkpoint codec and bare Git; Apply atomicity has separate H2 evidence. */
class ProjectRestoreManagerTest {
    @TempDir Path directory;
    private ProjectRestoreManagerImpl manager;
    private ProjectVersionArtifactManagerImpl artifacts;
    private TestRepository repository;
    private ProjectSnapshotManager snapshots;
    private ProjectRestoreApplyManager apply;
    private ProjectReleaseManager releases;
    private ApplicationVersionOperationManager operations;
    private ApplicationInfo app;
    private UserInfo user;
    private ProjectArchivePackage source, protection, applied;
    private String sourceCommit, originalHead;
    private boolean failApply, failCommitEvidence, failMaterialize, failCompletion;
    private final Map<String, ApplicationVersionOperation> journal = new LinkedHashMap<>();

    @BeforeEach
    void setup() throws Exception {
        ProjectArchivePackage fixture = ProjectArchiveIO.readDirectory(Path.of(getClass().getClassLoader().getResource("project-version-v2/full-package").toURI()));
        source = body(fixture, "Historical source body", "1"); protection = body(fixture, "Current protected body", "7"); applied = body(fixture, "Exact committed restore body", "8");
        app = new ApplicationInfo(); app.setApplicationId(source.manifest().getString("sourceApplicationId")); app.setTopUnit(source.manifest().getString("sourceTopUnit"));
        app.setProjectIdentity(source.manifest().getString("sourceProjectIdentity")); app.setAppStatus("T"); app.setProjectRevision(7L); app.setGeneration(2L); app.setGitConfigRevision(0L); app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity()));
        app.getGitConfig().put("repositoryUrl", "http://git.example.invalid/test.git");
        user = new UserInfo(); user.setUserCode("developer");
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig(); config.setRepoDir(directory.toString()); properties.setApp(config);
        repository = new TestRepository(properties); artifacts = new ProjectVersionArtifactManagerImpl(properties);
        sourceCommit = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(source), branch(), null, "S".repeat(22), "Historical source").getString("commitId");
        originalHead = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(protection), branch(), sourceCommit, "P".repeat(22), "Current protected state").getString("commitId");
        snapshots = Mockito.mock(ProjectSnapshotManager.class); apply = Mockito.mock(ProjectRestoreApplyManager.class); operations = Mockito.mock(ApplicationVersionOperationManager.class);
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); Mockito.when(applications.getObjectById(app.getApplicationId())).thenReturn(app);
        Mockito.when(snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> protection);
        Mockito.when(apply.prepare(Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            ProjectArchivePackage frozenSource = call.getArgument(1), frozenProtection = call.getArgument(2);
            TypedKey document = TypedKey.of("document", JSONObject.of("docId", "fixture-plan"));
            return new FrozenPlan(null, app.getProjectIdentity(), app.getProjectRevision(), app.getGeneration(), frozenSource, frozenProtection,
                    List.of(new Change(document, Decision.UPDATE, "0".repeat(64))), List.of());
        });
        manager = new ProjectRestoreManagerImpl(); wire(manager, "applications", applications); wire(manager, "snapshots", snapshots); wire(manager, "applyManager", apply); wire(manager, "artifacts", artifacts); wire(manager, "operations", operations); wire(manager, "repositories", repository);
        releases = Mockito.mock(ProjectReleaseManager.class); wire(manager, "releases", releases); wire(manager, "releasedDraftProjection", new ReleasedDraftProjection());
        Mockito.when(operations.getInternalByIdempotency(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> journal.get(call.getArgument(1)));
        Mockito.when(operations.begin(Mockito.anyString(), Mockito.eq(ApplicationVersionOperation.Type.RESTORE), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            ApplicationVersionOperation op = new ApplicationVersionOperation(); op.setOperationId(String.format("%022d", journal.size() + 1)); op.setApplicationId(app.getApplicationId()); op.setTopUnit(app.getTopUnit()); op.setProjectIdentity(app.getProjectIdentity());
            op.setExpectedRevision(Long.parseLong(call.getArgument(4))); op.setExpectedGeneration(Long.parseLong(call.getArgument(5))); op.setExpectedHead(originalHead); op.setCreator(user.getUserCode());
            op.setOperationType("RESTORE"); op.setOperationState("RUNNING"); op.setOperationPhase("PREPARED"); op.setRequestFingerprint(call.getArgument(3)); op.setIdempotencyKey(call.getArgument(2)); op.setFrozenInputJson(call.getArgument(6)); op.setCheckpointJson(new JSONObject());
            journal.put(op.getIdempotencyKey(), op); return new OperationBeginResult(op, true);
        });
        Mockito.when(operations.getInternal(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> operation());
        Mockito.when(operations.getOperation(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> view());
        Mockito.when(operations.recordPhase(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any(), Mockito.nullable(String.class), Mockito.nullable(String.class), Mockito.nullable(String.class), Mockito.same(user))).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(); Assertions.assertEquals(op.getPhase(), call.getArgument(2));
            ApplicationVersionOperation.Phase next = call.getArgument(3);
            if (next == ApplicationVersionOperation.Phase.LOCAL_COMMITTED && failCommitEvidence) throw new IllegalStateException("Commit exists but journal evidence was not committed");
            if (next == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                Assertions.assertEquals(source.manifest(), artifacts.read(call.getArgument(5), source.manifest().getString("contentDigest")).manifest());
                Assertions.assertEquals(protection.manifest(), artifacts.read(call.getArgument(6), protection.manifest().getString("contentDigest")).manifest());
            }
            op.getCheckpointJson().putAll((JSONObject) call.getArgument(4)); op.setOperationPhase(next.name());
            if (call.getArgument(5) != null) op.setArtifactKey(call.getArgument(5)); if (call.getArgument(6) != null) op.setProtectionArtifactKey(call.getArgument(6)); if (call.getArgument(7) != null) op.setContentDigest(call.getArgument(7)); return op;
        });
        Mockito.when(apply.apply(Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            if (failApply) throw new IllegalStateException("Platform transaction rolled back");
            FrozenPlan plan = call.getArgument(1); Assertions.assertEquals(operation().getOperationId(), plan.operationId());
            Assertions.assertEquals(source.manifest(), plan.sourceArchive().manifest()); Assertions.assertEquals(protection.manifest(), plan.protectionArchive().manifest());
            Assertions.assertTrue(Files.isRegularFile(artifactPath(operation().getArtifactKey()))); Assertions.assertTrue(Files.isRegularFile(artifactPath(operation().getProtectionArtifactKey())));
            app.setProjectRevision(8L); app.setGeneration(3L);
            operation().getCheckpointJson().putAll(ProjectRestoreAppliedArchiveSupport.checkpoint(applied));
            operation().getCheckpointJson().put("dbApplied", true); operation().getCheckpointJson().put("appliedRevision", "8"); operation().getCheckpointJson().put("generation", "3");
            String appliedSourceDigest = plan.sourceArchive().manifest().getString("contentDigest");
            operation().getCheckpointJson().put("sourceContentDigest", appliedSourceDigest);
            JSONObject result = JSONObject.of("operationId", operation().getOperationId(), "sourceContentDigest", appliedSourceDigest,
                    "changed", true, "appliedRevision", "8", "appliedGeneration", "3", "generation", "3", "restoreContentDigest", applied.manifest().getString("contentDigest"));
            operation().setResultJson(result); operation().setOperationPhase("DB_APPLIED");
            if (failMaterialize) {
                // The exact database result is frozen even when the following file stage fails.
                artifacts.write(operation().getOperationId(), "restore", source);
            }
            return result;
        });
        ApplicationVersionOperationManagerImpl completionJournal = new ApplicationVersionOperationManagerImpl();
        ApplicationVersionOperationDao completionDao = Mockito.mock(ApplicationVersionOperationDao.class);
        wire(completionJournal, "applicationInfoDao", applications); wire(completionJournal, "operationDao", completionDao);
        Mockito.when(completionDao.findForUpdate(Mockito.anyString())).thenAnswer(call -> operation());
        Mockito.when(completionDao.compareAndSet(Mockito.any(), Mockito.anyString(), Mockito.anyString())).thenReturn(1);
        Mockito.when(operations.markSucceeded(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            if (failCompletion) throw new IllegalStateException("Final journal transaction failed");
            return completionJournal.markSucceeded(call.getArgument(0), call.getArgument(1), call.getArgument(2), call.getArgument(3), call.getArgument(4));
        });
        Mockito.when(operations.markFailed(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> { operation().setOperationState("FAILED"); operation().setErrorCode(call.getArgument(3)); operation().setErrorDetail(call.getArgument(4)); return operation(); });
        Mockito.when(operations.markNeedsReview(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> { operation().setOperationState("NEEDS_REVIEW"); operation().setErrorCode(call.getArgument(3)); return operation(); });
        Mockito.when(operations.retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> { Assertions.assertEquals(operation().getPhase(), call.getArgument(2)); operation().setOperationState("RUNNING"); return operation(); });
    }

    @Test
    void localReleaseUsesFrozenTripleArtifactsAndCreatesOnlyAForwardDevelopmentCommitWithoutRemote() throws Exception {
        app.getGitConfig().put("repositoryUrl", ""); repository.remoteReadsForbidden = true;
        ProjectArchivePackage released = ReleasedDraftProjectionTest.fixture(app, true, false);
        String versionId = "V".repeat(22), releaseBranch = GitConfigValidator.RELEASE_BRANCH;
        String releaseCommit = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(released), releaseBranch, null, "R".repeat(22), "Published snapshot").getString("commitId");
        String tag = GitConfigValidator.TAG_PREFIX + "restore-1";
        JSONObject tagBefore = repository.createAnnotatedTag(app, tag, releaseCommit, "R".repeat(22), "Published version");
        Mockito.when(releases.get(app.getApplicationId(), versionId, user)).thenReturn(JSONObject.of("versionId", versionId, "state", "RELEASED",
                "commitId", releaseCommit, "tagName", tag, "tagObjectId", tagBefore.getString("tagObjectId"), "contentDigest", released.manifest().getString("contentDigest")));
        Mockito.when(releases.getReleasedArchive(app.getApplicationId(), versionId, user)).thenReturn(released);
        protection = ReleasedDraftProjectionTest.fixture(app, false, true);
        wire(manager, "releasedDraftProjection", ReleasedDraftProjectionTest.projection(protection));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.planRelease(app.getApplicationId(), versionId, user);
            source = Mockito.mockingDetails(apply).getInvocations().stream().filter(call -> call.getMethod().getName().equals("prepare"))
                    .reduce((left, right) -> right).orElseThrow().getArgument(1);
            JSONObject appliedManifest = source.manifest(); appliedManifest.put("captureRevision", "8");
            applied = ProjectArchiveIO.prepare(new ProjectArchivePackage(appliedManifest, source.files()));
            Assertions.assertEquals("RELEASE", plan.getString("sourceType")); Assertions.assertEquals(versionId, plan.getString("sourceVersionId"));
            Assertions.assertEquals(released.manifest().getString("contentDigest"), plan.getString("sourceContentDigest"));
            Assertions.assertNotEquals(plan.getString("sourceContentDigest"), plan.getString("projectedContentDigest"));
            Mockito.clearInvocations(releases);
            JSONObject result = manager.execute(app.getApplicationId(), command(plan), user);
            Assertions.assertEquals("SUCCEEDED", result.getString("state"));
            Assertions.assertEquals("LOCAL_ONLY", result.getJSONObject("result").getString("syncStatus"));
            Assertions.assertEquals(released.manifest(), artifacts.read(operation().getCheckpointJson().getString("releaseArtifactKey"), plan.getString("sourceContentDigest")).manifest());
            Assertions.assertEquals(versionId, operation().getResultJson().getString("sourceVersionId"));
            String commit = operation().getCheckpointJson().getString("commitId");
            assertTree(applied, commit);
            Assertions.assertEquals(originalHead, repository.getCommits(app, branch(), 100).getJSONObject(1).getString("commitId"));
            Assertions.assertEquals(3, repository.getCommits(app, branch(), 100).size());
            Assertions.assertEquals(releaseCommit, repository.getRepositoryStatus(app, releaseBranch).getString("head"));
            Assertions.assertEquals(tagBefore.getString("tagObjectId"), repository.readTag(app, tag).getString("tagObjectId"));
            Assertions.assertEquals(releaseCommit, repository.readTag(app, tag).getString("commitId"));
            Mockito.verifyNoInteractions(releases);
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void appliedReleaseRetriesOnlyCompletionAndPreservesDistinctSourceDigests(boolean remoteEnabled) throws Exception {
        repository.remoteReadsForbidden = !remoteEnabled;
        ProjectArchivePackage released = ReleasedDraftProjectionTest.fixture(app, true, false);
        String releaseCommit = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(released), GitConfigValidator.RELEASE_BRANCH,
                null, "R".repeat(22), "Release before restore").getString("commitId");
        String versionId = "V".repeat(22), tag = GitConfigValidator.TAG_PREFIX + "completion";
        JSONObject tagBefore = repository.createAnnotatedTag(app, tag, releaseCommit, "R".repeat(22), "Selected release");
        // Seed the release branch locally before enabling the mocked remote transport.
        app.getGitConfig().put("enabled", remoteEnabled);
        Mockito.when(releases.get(app.getApplicationId(), versionId, user)).thenReturn(JSONObject.of("versionId", versionId,
                "state", "RELEASED", "commitId", releaseCommit, "tagName", tag, "tagObjectId", tagBefore.getString("tagObjectId"),
                "contentDigest", released.manifest().getString("contentDigest")));
        Mockito.when(releases.getReleasedArchive(app.getApplicationId(), versionId, user)).thenReturn(released);
        protection = ReleasedDraftProjectionTest.fixture(app, false, true);
        wire(manager, "releasedDraftProjection", ReleasedDraftProjectionTest.projection(protection));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.planRelease(app.getApplicationId(), versionId, user);
            source = Mockito.mockingDetails(apply).getInvocations().stream().filter(call -> call.getMethod().getName().equals("prepare"))
                    .reduce((left, right) -> right).orElseThrow().getArgument(1);
            JSONObject appliedManifest = source.manifest(); appliedManifest.put("captureRevision", "8");
            applied = ProjectArchiveIO.prepare(new ProjectArchivePackage(appliedManifest, source.files()));
            failCompletion = true;
            JSONObject failed = manager.execute(app.getApplicationId(), command(plan), user);
            Assertions.assertEquals("NEEDS_REVIEW", failed.getString("state"));
            Assertions.assertEquals(remoteEnabled ? "REMOTE_VERIFIED" : "LOCAL_COMMITTED", failed.getString("phase"));
            String commit = operation().getCheckpointJson().getString("commitId");
            byte[] frozenInput = ProjectArchiveSupport.canonicalBytes(operation().getFrozenInputJson());
            byte[] checkpoint = ProjectArchiveSupport.canonicalBytes(operation().getCheckpointJson());
            JSONObject databaseReceipt = JSON.parseObject(operation().getResultJson().toJSONString());
            Assertions.assertEquals(plan.getString("projectedContentDigest"), databaseReceipt.getString("sourceContentDigest"));
            Assertions.assertNotEquals(plan.getString("sourceContentDigest"), databaseReceipt.getString("sourceContentDigest"));
            repository = Mockito.spy(repository); wire(manager, "repositories", repository);
            Mockito.clearInvocations(apply, snapshots, releases); failCompletion = false;

            JSONObject completed = manager.retry(app.getApplicationId(), operation().getOperationId(), user);

            Assertions.assertEquals("SUCCEEDED", completed.getString("state"));
            JSONObject result = completed.getJSONObject("result");
            Assertions.assertEquals(plan.getString("projectedContentDigest"), result.getString("sourceContentDigest"));
            Assertions.assertEquals(plan.getString("projectedContentDigest"), result.getString("projectedContentDigest"));
            Assertions.assertEquals(plan.getString("sourceContentDigest"), result.getString("releaseSourceContentDigest"));
            Assertions.assertEquals(applied.manifest().getString("contentDigest"), result.getString("restoreContentDigest"));
            Assertions.assertEquals(commit, result.getString("commitId"));
            databaseReceipt.forEach((key, value) -> Assertions.assertEquals(value, result.get(key), key));
            Assertions.assertArrayEquals(frozenInput, ProjectArchiveSupport.canonicalBytes(operation().getFrozenInputJson()));
            Assertions.assertArrayEquals(checkpoint, ProjectArchiveSupport.canonicalBytes(operation().getCheckpointJson()));
            Mockito.verifyNoInteractions(apply, snapshots, releases);
            Mockito.verify(repository, Mockito.never()).createSnapshotCommit(Mockito.any(), Mockito.anyMap(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString());
            Mockito.verify(repository, Mockito.never()).pushBranch(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        }
    }

    @Test
    void releaseTagMovedAfterPlanCannotReplaceTheFrozenRestoreSource() throws Exception {
        ProjectArchivePackage released = ReleasedDraftProjectionTest.fixture(app, true, false);
        String versionId = "V".repeat(22), tag = GitConfigValidator.TAG_PREFIX + "frozen-source";
        String releasedCommit = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(released), GitConfigValidator.RELEASE_BRANCH,
                null, "R".repeat(22), "Release before restore").getString("commitId");
        JSONObject originalTag = repository.createAnnotatedTag(app, tag, releasedCommit, "R".repeat(22), "Original release");
        Mockito.when(releases.get(app.getApplicationId(), versionId, user)).thenReturn(JSONObject.of("versionId", versionId, "state", "RELEASED", "commitId", releasedCommit,
                "tagName", tag, "tagObjectId", originalTag.getString("tagObjectId"), "contentDigest", released.manifest().getString("contentDigest")));
        Mockito.when(releases.getReleasedArchive(app.getApplicationId(), versionId, user)).thenReturn(released);
        protection = ReleasedDraftProjectionTest.fixture(app, false, true); wire(manager, "releasedDraftProjection", ReleasedDraftProjectionTest.projection(protection));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.planRelease(app.getApplicationId(), versionId, user);
            source = Mockito.mockingDetails(apply).getInvocations().stream().filter(call -> call.getMethod().getName().equals("prepare"))
                    .reduce((left, right) -> right).orElseThrow().getArgument(1);
            // Simulate an external client replacing the tag after the verified plan was frozen.
            try (var git = new FileRepositoryBuilder().setGitDir(Path.of(repository.buildLocalRepoPath(app)).toFile()).build()) {
                RefUpdate moved = git.updateRef("refs/tags/" + tag); moved.setExpectedOldObjectId(ObjectId.fromString(originalTag.getString("tagObjectId")));
                moved.setNewObjectId(ObjectId.fromString(originalHead)); moved.setForceUpdate(true); Assertions.assertEquals(RefUpdate.Result.FORCED, moved.update());
            }
            Mockito.clearInvocations(releases);
            Assertions.assertEquals("SUCCEEDED", manager.execute(app.getApplicationId(), command(plan), user).getString("state"));
            Assertions.assertEquals(originalTag.getString("tagObjectId"), operation().getFrozenInputJson().getString("sourceTagObjectId"));
            Assertions.assertEquals(releasedCommit, operation().getResultJson().getString("sourceCommitId"));
            Assertions.assertEquals(released.manifest(), artifacts.read(operation().getCheckpointJson().getString("releaseArtifactKey"), plan.getString("sourceContentDigest")).manifest());
            try (var git = new FileRepositoryBuilder().setGitDir(Path.of(repository.buildLocalRepoPath(app)).toFile()).build()) {
                Assertions.assertEquals(originalHead, git.exactRef("refs/tags/" + tag).getObjectId().name());
            }
            Mockito.verifyNoInteractions(releases);
        }
    }

    @Test
    void mismatchedReleaseRecordAndArchiveAreRejectedBeforeProtectionOrDraftPlanning() throws Exception {
        String versionId = "V".repeat(22); ProjectArchivePackage released = ReleasedDraftProjectionTest.fixture(app, true, false);
        Mockito.when(releases.get(app.getApplicationId(), versionId, user)).thenReturn(JSONObject.of("versionId", versionId, "state", "RELEASED", "commitId", sourceCommit,
                "tagName", "release/mismatch", "tagObjectId", "a".repeat(40), "contentDigest", "f".repeat(64)));
        Mockito.when(releases.getReleasedArchive(app.getApplicationId(), versionId, user)).thenReturn(released);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.planRelease(app.getApplicationId(), versionId, user));
            Mockito.verifyNoInteractions(snapshots, apply, operations);
        }
    }

    @Test
    void releaseRetryAfterDatabaseApplyDoesNotReadTagOrAnySourceArtifactsAgain() throws Exception {
        app.getGitConfig().put("enabled", true); repository.failPush = true;
        ProjectArchivePackage released = ReleasedDraftProjectionTest.fixture(app, true, false);
        String versionId = "V".repeat(22);
        Mockito.when(releases.get(app.getApplicationId(), versionId, user)).thenReturn(JSONObject.of("versionId", versionId, "state", "RELEASED",
                "commitId", sourceCommit, "tagName", "release/frozen", "tagObjectId", "a".repeat(40), "contentDigest", released.manifest().getString("contentDigest")));
        Mockito.when(releases.getReleasedArchive(app.getApplicationId(), versionId, user)).thenReturn(released);
        protection = ReleasedDraftProjectionTest.fixture(app, false, true);
        wire(manager, "releasedDraftProjection", ReleasedDraftProjectionTest.projection(protection));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.planRelease(app.getApplicationId(), versionId, user);
            source = Mockito.mockingDetails(apply).getInvocations().stream().filter(call -> call.getMethod().getName().equals("prepare"))
                    .reduce((left, right) -> right).orElseThrow().getArgument(1);
            JSONObject failed = manager.execute(app.getApplicationId(), command(plan), user);
            Assertions.assertEquals("DB_APPLIED_GIT_PENDING", failed.getString("status"));
            Files.delete(artifactPath(operation().getArtifactKey())); Files.delete(artifactPath(operation().getProtectionArtifactKey()));
            Files.delete(artifactPath(operation().getCheckpointJson().getString("releaseArtifactKey")));
            app.setProjectRevision(9L); repository.failPush = false;
            Mockito.clearInvocations(releases, snapshots, apply);
            JSONObject retried = manager.retry(app.getApplicationId(), operation().getOperationId(), user);
            Assertions.assertEquals("SUCCEEDED", retried.getString("state"));
            Mockito.verifyNoInteractions(releases, snapshots, apply);
        }
    }

    @Test
    void fullDevelopmentBackupWithReadinessErrorsCanBecomeAWholeProjectRestorePlan() throws Exception {
        JSONObject manifest = protection.manifest();
        manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "DEVELOPMENT_NOT_READY", "severity", "ERROR", "message", "Unresolved reference"));
        ProjectArchivePackage development = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, protection.files()));
        String commit = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(development), branch(), originalHead,
                "D".repeat(22), "Development backup").getString("commitId");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.plan(app.getApplicationId(), commit, user);
            Assertions.assertTrue(plan.getBooleanValue("canExecute"));
            Assertions.assertTrue(plan.getJSONArray("diagnostics").isEmpty());
            Mockito.verify(apply).prepare(Mockito.eq(app.getApplicationId()), Mockito.any(), Mockito.any(), Mockito.same(user));
            Mockito.verifyNoInteractions(operations);
        }
    }

    @Test
    void originalDualPackagesPrecedeApplyAndForwardCommitUsesExactAppliedTree() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.plan(app.getApplicationId(), sourceCommit, user); Assertions.assertEquals("UPDATE", plan.getJSONArray("changes").getJSONObject(0).getString("decision"));
            JSONObject result = manager.execute(app.getApplicationId(), command(plan), user); Assertions.assertEquals("SUCCEEDED", result.getString("state"));
            Assertions.assertTrue(operation().getArtifactKey().endsWith("/restore-source.zip")); Assertions.assertTrue(operation().getProtectionArtifactKey().endsWith("/protection.zip"));
            Assertions.assertEquals(source.manifest().getString("contentDigest"), operation().getContentDigest());
            assertTree(applied, operation().getCheckpointJson().getString("commitId"));
            Assertions.assertEquals(applied.manifest(), artifacts.read(operation().getCheckpointJson().getString("restoreArtifactKey"), operation().getCheckpointJson().getString("restoreContentDigest")).manifest());
            Assertions.assertEquals(3, repository.getCommits(app, branch(), 100).size());
            Mockito.verify(apply, Mockito.times(1)).apply(Mockito.anyString(), Mockito.any(), Mockito.same(user));
        }
    }

    @Test
    void duplicateOriginalCommandReturnsReceiptAfterPlanExpiryWithoutAnyNewCaptureOrApply() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject command = command(manager.plan(app.getApplicationId(), sourceCommit, user)); JSONObject result = manager.execute(app.getApplicationId(), command, user);
            ((Map<?, ?>) ReflectionTestUtils.getField(manager, "plans")).clear(); Mockito.clearInvocations(snapshots, apply); app.setProjectRevision(99L);
            Assertions.assertEquals(result, manager.execute(app.getApplicationId(), command, user)); Mockito.verifyNoInteractions(snapshots, apply);
            JSONObject altered = new JSONObject(command); altered.put("expectedGeneration", "3"); Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), altered, user));
        }
    }

    @Test
    void committedDatabaseThenRemoteFailureRetriesFrozenResultAfterLaterContentEditWithoutResampling() throws Exception {
        app.getGitConfig().put("enabled", true); app.getGitConfig().put("repositoryUrl", "http://git.example.invalid/test.git"); repository.failPush = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject failed = manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Assertions.assertEquals("DB_APPLIED_GIT_PENDING", failed.getString("status")); Assertions.assertEquals("LOCAL_COMMITTED", failed.getString("phase"));
            String commit = operation().getCheckpointJson().getString("commitId"); app.setProjectRevision(9L); protection = body(protection, "Human edit after restore", "9");
            Files.delete(artifactPath(operation().getArtifactKey())); Files.delete(artifactPath(operation().getProtectionArtifactKey()));
            Mockito.clearInvocations(snapshots, apply); repository.failPush = false;
            JSONObject result = manager.retry(app.getApplicationId(), operation().getOperationId(), user); Assertions.assertEquals("SUCCEEDED", result.getString("state"));
            Assertions.assertEquals("REMOTE_VERIFIED", result.getJSONObject("result").getString("syncStatus")); Assertions.assertEquals(commit, result.getJSONObject("result").getString("commitId"));
            assertTree(applied, commit); Assertions.assertEquals(9L, app.getProjectRevision()); Assertions.assertEquals(3L, app.getGeneration()); Mockito.verifyNoInteractions(snapshots, apply);
        }
    }

    @Test
    void commitSucceededButCheckpointFailedReusesThatExactOperationCommit() throws Exception {
        failCommitEvidence = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject failed = manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Assertions.assertEquals("DB_APPLIED", failed.getString("phase")); Assertions.assertEquals("DB_APPLIED_GIT_PENDING", failed.getString("status"));
            String actualCommit = repository.getRepositoryStatus(app, branch()).getString("head"); Assertions.assertNotEquals(originalHead, actualCommit);
            failCommitEvidence = false; Mockito.clearInvocations(snapshots, apply);
            JSONObject completed = manager.retry(app.getApplicationId(), operation().getOperationId(), user);
            Assertions.assertEquals("SUCCEEDED", completed.getString("state")); Assertions.assertEquals(actualCommit, completed.getJSONObject("result").getString("commitId"));
            Assertions.assertEquals(3, repository.getCommits(app, branch(), 100).size()); assertTree(applied, actualCommit); Mockito.verifyNoInteractions(snapshots, apply);
        }
    }

    @Test
    void rolledBackApplyRetriesOnlyTheTwoDurableOriginalPackages() throws Exception {
        failApply = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject failed = manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Assertions.assertEquals("ARTIFACT_READY", failed.getString("phase")); Assertions.assertEquals("FAILED", failed.getString("state"));
            ((Map<?, ?>) ReflectionTestUtils.getField(manager, "plans")).clear(); Mockito.clearInvocations(snapshots); failApply = false;
            Assertions.assertEquals("SUCCEEDED", manager.retry(app.getApplicationId(), operation().getOperationId(), user).getString("state")); Mockito.verifyNoInteractions(snapshots);
        }
    }

    @Test
    void aKnownOriginalKeyFailureKeepsItsReasonWithoutLoggingNativeIdentityValues() throws Exception {
        TypedKey privateKey = TypedKey.of("document", JSONObject.of("docId", "private-native-identity"));
        Mockito.when(apply.apply(Mockito.anyString(), Mockito.any(), Mockito.same(user)))
                .thenThrow(ProjectRestoreDraftWriter.blocked("TARGET_CONTENT_CHANGED", privateKey));
        ListAppender<ILoggingEvent> logs = startLogs();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject result = manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Assertions.assertEquals("FAILED", result.getString("state")); Assertions.assertEquals("ARTIFACT_READY", result.getString("phase"));
            Assertions.assertEquals("RESTORE_TARGET_CONTENT_CHANGED", operation().getErrorCode());
            Assertions.assertEquals(I18nSupport.getMessage("error.project_restore.execution_blocked", "TARGET_CONTENT_CHANGED"), operation().getErrorDetail());
            Assertions.assertTrue(logText(logs).contains("stage=APPLY_DATABASE"));
            Assertions.assertTrue(logText(logs).contains("reason=RESTORE_TARGET_CONTENT_CHANGED"));
            Assertions.assertFalse(logText(logs).contains("private-native-identity"));
            Assertions.assertFalse(operation().getErrorDetail().contains("private-native-identity"));
            Assertions.assertFalse(operation().getCheckpointJson().getBooleanValue("dbApplied"));
        } finally { stopLogs(logs); }
    }

    @Test
    void aDatabaseFailureLogsItsCauseLocationsAndCodesWithoutExceptionMessagesOrParameters() throws Exception {
        SQLException connection = new SQLException("token=private-token docContent=private-native-body", "08S01", 1042);
        IllegalStateException failure = new IllegalStateException("private-sql-parameters", connection);
        failure.addSuppressed(new IllegalStateException("private-suppressed-body"));
        Mockito.when(apply.apply(Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenThrow(failure);
        ListAppender<ILoggingEvent> logs = startLogs();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Assertions.assertEquals("RESTORE_DATABASE_CONNECTION_FAILED", operation().getErrorCode());
            String text = logText(logs);
            Assertions.assertTrue(text.contains("stage=APPLY_DATABASE")); Assertions.assertTrue(text.contains("java.sql.SQLException"));
            Assertions.assertTrue(text.contains("SQLState=08S01 vendorCode=1042"));
            Assertions.assertTrue(text.contains("ProjectRestoreManagerTest"));
            for (String secret : List.of("private-token", "private-native-body", "private-sql-parameters", "private-suppressed-body")) {
                Assertions.assertFalse(text.contains(secret)); Assertions.assertFalse(operation().getErrorDetail().contains(secret));
            }
        } finally { stopLogs(logs); }
    }

    @Test
    void retryJournalFailureLogsTheStageAndPreservesTheOriginalFailureWithoutApplyingAgain() throws Exception {
        failApply = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            IllegalStateException unavailable = new IllegalStateException("private-journal-payload", new SQLException("private-checkpoint", "08S01", 0));
            Mockito.when(operations.retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenThrow(unavailable);
            Mockito.clearInvocations(apply);
            ListAppender<ILoggingEvent> logs = startLogs();
            try {
                Assertions.assertSame(unavailable, Assertions.assertThrows(IllegalStateException.class,
                        () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user)));
                Assertions.assertTrue(logText(logs).contains("stage=RETRY_JOURNAL"));
                Assertions.assertTrue(logText(logs).contains("SQLState=08S01"));
                Assertions.assertFalse(logText(logs).contains("private-journal-payload"));
                Assertions.assertFalse(logText(logs).contains("private-checkpoint"));
                Mockito.verifyNoInteractions(apply);
            } finally { stopLogs(logs); }
        }
    }

    @Test
    void damagedProtectionArtifactBlocksRetryBeforeOperationIsReactivated() throws Exception {
        failApply = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Files.write(artifactPath(operation().getProtectionArtifactKey()), new byte[]{1, 2, 3}); Mockito.clearInvocations(snapshots, apply, operations);
            Assertions.assertThrows(Exception.class, () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user));
            Mockito.verifyNoInteractions(snapshots, apply); Mockito.verify(operations, Mockito.never()).retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any());
        }
    }

    @Test
    void missingDatabaseResultTreeCannotRecaptureOrApplyAgain() throws Exception {
        failCommitEvidence = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            operation().getCheckpointJson().remove("restoreAppliedArchive"); Mockito.clearInvocations(snapshots, apply, operations);
            Assertions.assertThrows(Exception.class, () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user)); Mockito.verifyNoInteractions(snapshots, apply);
            Mockito.verify(operations, Mockito.never()).retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any());
        }
    }

    @Test
    void damagedAppliedTreeAndMissingRecordedRestoreArtifactBothBlockContinuation() throws Exception {
        app.getGitConfig().put("enabled", true); app.getGitConfig().put("repositoryUrl", "http://git.example.invalid/test.git"); repository.failPush = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            JSONObject exact = JSON.parseObject(ProjectArchiveSupport.canonicalBytes(operation().getCheckpointJson()));
            operation().getCheckpointJson().getJSONObject("restoreAppliedArchive").put("zipBase64", Base64.getEncoder().encodeToString(new byte[]{1, 2, 3}));
            Mockito.clearInvocations(snapshots, apply, operations);
            Assertions.assertThrows(Exception.class, () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user));
            operation().setCheckpointJson(exact); Files.delete(artifactPath(exact.getString("restoreArtifactKey")));
            Assertions.assertThrows(Exception.class, () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user));
            Mockito.verifyNoInteractions(snapshots, apply); Mockito.verify(operations, Mockito.never()).retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any());
        }
    }

    @Test
    void materializationConflictPreservesDbAppliedAndDoesNotCreateAGitCommit() throws Exception {
        failMaterialize = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject result = manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            Assertions.assertEquals("DB_APPLIED_GIT_PENDING", result.getString("status")); Assertions.assertEquals("DB_APPLIED", result.getString("phase"));
            Assertions.assertEquals(originalHead, repository.getRepositoryStatus(app, branch()).getString("head")); Assertions.assertEquals(8L, app.getProjectRevision()); Assertions.assertEquals(3L, app.getGeneration());
            Assertions.assertEquals(source.manifest(), artifacts.read("operations/" + operation().getOperationId() + "/restore.zip", source.manifest().getString("contentDigest")).manifest());
        }
    }

    @Test
    void staleGenerationConfigurationAndHeadsCannotStartTheDatabaseOperation() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject command = command(manager.plan(app.getApplicationId(), sourceCommit, user));
            app.setGeneration(3L); Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), command, user)); app.setGeneration(2L);
            app.setGitConfigRevision(1L); Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), command, user)); app.setGitConfigRevision(0L);
            repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(source), branch(), originalHead, "H".repeat(22), "Concurrent head");
            Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), command, user));
            Mockito.verify(apply, Mockito.never()).apply(Mockito.anyString(), Mockito.any(), Mockito.any()); Assertions.assertTrue(journal.isEmpty());
        }
    }

    @Test
    void restoreAcceptsOnlySevenFrozenCommandFieldsAndFullFortyCharacterSourceSha() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.plan(app.getApplicationId(), "HEAD", user)); Assertions.assertThrows(ObjectException.class, () -> manager.plan(app.getApplicationId(), sourceCommit.substring(0, 8), user));
            JSONObject original = command(manager.plan(app.getApplicationId(), sourceCommit, user)); JSONObject extra = new JSONObject(original); extra.put("note", "unsupported");
            Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), extra, user));
            JSONObject numeric = new JSONObject(original); numeric.put("expectedGeneration", 2); Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), numeric, user));
            JSONObject missing = new JSONObject(original); missing.remove("configRevision"); Assertions.assertThrows(ObjectException.class, () -> manager.execute(app.getApplicationId(), missing, user)); Assertions.assertTrue(journal.isEmpty());
        }
    }

    @Test
    void preparedOrRunningOperationCannotResampleMissingFrozenPackages() throws Exception {
        failApply = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.execute(app.getApplicationId(), command(manager.plan(app.getApplicationId(), sourceCommit, user)), user);
            operation().setOperationPhase("PREPARED"); Mockito.clearInvocations(snapshots, apply);
            Assertions.assertThrows(ObjectException.class, () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user));
            operation().setOperationPhase("ARTIFACT_READY"); operation().setOperationState("RUNNING"); Assertions.assertThrows(ObjectException.class, () -> manager.retry(app.getApplicationId(), operation().getOperationId(), user)); Mockito.verifyNoInteractions(snapshots, apply);
        }
    }

    private JSONObject command(JSONObject plan) { JSONObject result = new JSONObject(); for (String field : List.of("planId", "fingerprint", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision")) result.put(field, plan.get(field)); result.put("idempotencyKey", "original-restore"); return result; }
    private static ListAppender<ILoggingEvent> startLogs() { ListAppender<ILoggingEvent> logs = new ListAppender<>(); logs.start(); ((Logger) LoggerFactory.getLogger(ProjectRestoreManagerImpl.class)).addAppender(logs); return logs; }
    private static void stopLogs(ListAppender<ILoggingEvent> logs) { ((Logger) LoggerFactory.getLogger(ProjectRestoreManagerImpl.class)).detachAppender(logs); logs.stop(); }
    private static String logText(ListAppender<ILoggingEvent> logs) { StringBuilder text = new StringBuilder(); for (ILoggingEvent event : logs.list) { text.append(event.getFormattedMessage()); if (event.getThrowableProxy() != null) text.append(ThrowableProxyUtil.asString(event.getThrowableProxy())); } return text.toString(); }
    private ApplicationVersionOperation operation() { return journal.values().iterator().next(); }
    private JSONObject view() { ApplicationVersionOperation op = operation(); JSONObject result = JSONObject.of("operationId", op.getOperationId(), "state", op.getOperationState(), "phase", op.getOperationPhase(), "result", op.getResultJson(), "dbApplied", op.getCheckpointJson().getBooleanValue("dbApplied")); if (op.getState() != ApplicationVersionOperation.State.SUCCEEDED && op.getCheckpointJson().getBooleanValue("dbApplied")) result.put("status", "DB_APPLIED_GIT_PENDING"); return result; }
    private String branch() { return GitConfigValidator.DEVELOPMENT_BRANCH; }
    private Path artifactPath(String key) { return directory.resolve("project-version-artifacts").resolve(key); }
    private void assertTree(ProjectArchivePackage expected, String commit) throws Exception { Map<String, byte[]> actual = repository.readCommit(app, commit), tree = ProjectArchiveIO.treeFiles(expected); Assertions.assertEquals(tree.keySet(), actual.keySet()); for (String path : tree.keySet()) Assertions.assertArrayEquals(tree.get(path), actual.get(path), path); }
    private static void wire(Object target, String field, Object value) { ReflectionTestUtils.setField(target, field, value); }
    private static ProjectArchivePackage body(ProjectArchivePackage original, String text, String revision) {
        Map<String, byte[]> files = new LinkedHashMap<>(original.files()); String path = files.keySet().stream().filter(value -> value.endsWith(".md.json")).findFirst().orElseThrow(); JSONObject document = JSON.parseObject(files.get(path)); document.put("docContent", text); files.put(path, ProjectArchiveSupport.canonicalBytes(document));
        JSONObject manifest = original.manifest(); manifest.put("captureRevision", revision); return ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
    }
    private static class TestRepository extends GitRepoManagerImpl {
        boolean failPush, remoteReadsForbidden; String remote;
        TestRepository(ApplicationProperties properties) { super(properties); }
        @Override public JSONObject getRemoteStatus(ApplicationInfo app) {
            if (remoteReadsForbidden) throw new AssertionError("Local restore must not read a remote");
            return JSONObject.of("enabled", app.getGitConfig().getBooleanValue("enabled"), "developmentHead", remote);
        }
        @Override public JSONObject pushBranch(ApplicationInfo app, String branch, String commitId, String expectedHead) {
            if (failPush) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Explicit remote failure");
            if (!Objects.equals(remote, expectedHead) && !commitId.equals(remote)) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Remote head changed");
            remote = commitId; return JSONObject.of("remoteVerified", true);
        }
    }
}
