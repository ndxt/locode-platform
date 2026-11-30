package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Orchestration tests use real v2 archives, durable ZIP storage and bare Git; journal transactions have separate H2 tests. */
class ProjectGitManagerTest {
    @TempDir Path directory;
    private ProjectGitManagerImpl manager;
    private TestRepository repository;
    private ProjectVersionArtifactManagerImpl artifacts;
    private ApplicationInfo app;
    private UserInfo user;
    private ProjectArchivePackage archive;
    private ProjectSnapshotManager snapshots;
    private ApplicationVersionOperationManager journal;
    private final Map<String, ApplicationVersionOperation> operations = new LinkedHashMap<>();

    @BeforeEach
    void setup() throws Exception {
        archive = ProjectArchiveIO.readDirectory(Path.of(getClass().getClassLoader().getResource("project-version-v2/full-package").toURI()));
        app = new ApplicationInfo(); app.setApplicationId(archive.manifest().getString("sourceApplicationId"));
        app.setProjectIdentity(archive.manifest().getString("sourceProjectIdentity")); app.setTopUnit(archive.manifest().getString("sourceTopUnit"));
        app.setAppStatus("T"); app.setProjectRevision(Long.valueOf(archive.manifest().getString("captureRevision")));
        app.setGeneration(0L); app.setGitConfigRevision(0L); app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity()));
        user = new UserInfo(); user.setUserCode("developer");
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig settings = new ApplicationProperties.AppConfig();
        settings.setRepoDir(directory.toString()); properties.setApp(settings);
        repository = new TestRepository(properties); artifacts = new ProjectVersionArtifactManagerImpl(properties);
        snapshots = Mockito.mock(ProjectSnapshotManager.class); journal = Mockito.mock(ApplicationVersionOperationManager.class);
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(applications.getObjectById(app.getApplicationId())).thenReturn(app);
        Mockito.when(snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenAnswer(call -> archive);
        Mockito.when(snapshots.captureForObjectCommit(Mockito.anyString(), Mockito.any())).thenAnswer(call -> archive);
        manager = new ProjectGitManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "snapshotManager", snapshots); ReflectionTestUtils.setField(manager, "gitRepoManager", repository);
        ReflectionTestUtils.setField(manager, "artifactManager", artifacts); ReflectionTestUtils.setField(manager, "operationManager", journal);
        Mockito.when(journal.getInternalByIdempotency(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenAnswer(call -> operations.get(call.getArgument(1)));
        Mockito.when(journal.begin(Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any())).thenAnswer(call -> {
            ApplicationVersionOperation op = new ApplicationVersionOperation(); op.setOperationId(String.format("%022d", operations.size() + 1));
            op.setOperationType("SNAPSHOT"); op.setOperationState("RUNNING"); op.setOperationPhase("PREPARED");
            op.setIdempotencyKey(call.getArgument(2)); op.setRequestFingerprint(call.getArgument(3)); op.setFrozenInputJson(call.getArgument(6)); op.setCheckpointJson(new JSONObject());
            operations.put(op.getIdempotencyKey(), op); return new OperationBeginResult(op, true);
        });
        Mockito.when(journal.getInternal(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenAnswer(call -> operation(call.getArgument(1)));
        Mockito.when(journal.getOperation(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(call.getArgument(1));
            return JSONObject.of("operationId", op.getOperationId(), "state", op.getOperationState(), "phase", op.getOperationPhase(), "result", op.getResultJson());
        });
        Mockito.when(journal.recordPhase(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any(), Mockito.nullable(String.class), Mockito.nullable(String.class), Mockito.nullable(String.class), Mockito.any())).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(call.getArgument(1)); Assertions.assertEquals(op.getPhase(), call.getArgument(2));
            op.setOperationPhase(((ApplicationVersionOperation.Phase) call.getArgument(3)).name()); op.getCheckpointJson().putAll((JSONObject) call.getArgument(4));
            if (call.getArgument(5) != null) op.setArtifactKey(call.getArgument(5)); if (call.getArgument(7) != null) op.setContentDigest(call.getArgument(7)); return op;
        });
        Mockito.when(journal.markSucceeded(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any())).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(call.getArgument(1)); Assertions.assertEquals(op.getPhase(), call.getArgument(2));
            op.setOperationPhase("COMPLETED"); op.setOperationState("SUCCEEDED"); op.setResultJson(call.getArgument(3)); return op;
        });
        Mockito.when(journal.markNeedsReview(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(call.getArgument(1)); op.setOperationState("NEEDS_REVIEW"); return op;
        });
        Mockito.when(journal.retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any())).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(call.getArgument(1)); op.setOperationState("RUNNING"); return op;
        });
    }

    @Test
    void fullDevelopmentVersionStoresReadinessErrorsAndDownloadUsesTheOriginalFrozenPlan() throws Exception {
        JSONObject manifest = archive.manifest();
        manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "DEVELOPMENT_REFERENCE_MISSING", "severity", "ERROR", "message", "Unresolved development reference"));
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        JSONObject application = com.alibaba.fastjson2.JSON.parseObject(files.get(".locode/application.json"));
        JSONObject setup = JSONObject.of("loginPage", "legacy-page", "optAgent", JSONObject.of("userCode", "original-agent"), "applicationDesc", "Original description");
        application.put("appSetUp", setup); files.put(".locode/application.json", ProjectArchiveSupport.canonicalBytes(application));
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.snapshotPlan(app.getApplicationId(), user);
            Assertions.assertTrue(plan.getBooleanValue("canExecute"));
            Assertions.assertTrue(plan.getJSONArray("diagnostics").isEmpty());
            Assertions.assertEquals("ERROR", archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").getJSONObject(archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").size() - 1).getString("severity"));
            byte[] preview = manager.snapshotPlanArchive(app.getApplicationId(), plan.getString("planId"), user);
            Mockito.verifyNoInteractions(journal);
            Assertions.assertFalse(Files.exists(Path.of(repository.buildLocalRepoPath(app))));
            Assertions.assertEquals(archive.manifest(), ProjectArchiveIO.readZip(preview).manifest());
            Assertions.assertEquals(setup, com.alibaba.fastjson2.JSON.parseObject(ProjectArchiveIO.readZip(preview).files()
                    .get(".locode/application.json")).getJSONObject("appSetUp"));
            UserInfo other = new UserInfo(); other.setUserCode("other-developer");
            Assertions.assertThrows(ObjectException.class, () -> manager.snapshotPlanArchive(app.getApplicationId(), plan.getString("planId"), other));
            JSONObject receipt = manager.snapshot(app.getApplicationId(), command(plan), user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            String commitId = receipt.getJSONObject("result").getString("commitId");
            ProjectArchivePackage stored = ProjectArchiveIO.readTree(repository.readCommit(app, commitId));
            Assertions.assertEquals("FULL", stored.manifest().getString("packageScope"));
            Assertions.assertEquals(archive.manifest(), stored.manifest());
            Assertions.assertEquals(setup, com.alibaba.fastjson2.JSON.parseObject(stored.files().get(".locode/application.json")).getJSONObject("appSetUp"));
            Assertions.assertEquals(archive.manifest(), manager.commit(app.getApplicationId(), commitId, user).getJSONObject("manifest"));
            Mockito.clearInvocations(snapshots);
            app.setProjectRevision(app.getProjectRevision() + 1);
            Assertions.assertArrayEquals(preview, manager.snapshotPlanArchive(app.getApplicationId(), plan.getString("planId"), user));
            Mockito.verifyNoInteractions(snapshots);
            app.setProjectIdentity("ZYXWVUTSRQPONMLKJIHGFE");
            Assertions.assertThrows(ObjectException.class, () -> manager.snapshotPlanArchive(app.getApplicationId(), plan.getString("planId"), user));
        }
    }

    @Test
    void malformedNativeBodyStillBlocksTheDevelopmentPlan() throws Exception {
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        files.put("React/sample.page.tsx.json", "{}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        JSONObject manifest = archive.manifest();
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject file = (JSONObject) value;
            if ("React/sample.page.tsx.json".equals(file.getString("path"))) {
                byte[] bytes = files.get(file.getString("path"));
                file.put("bytes", bytes.length); file.put("sha256", ProjectArchiveSupport.sha256(bytes));
            }
        }
        manifest.put("contentDigest", ProjectArchiveSupport.contentDigest(manifest));
        archive = new ProjectArchivePackage(manifest, files);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.snapshotPlan(app.getApplicationId(), user);
            Assertions.assertFalse(plan.getBooleanValue("canExecute"));
            Assertions.assertTrue(plan.getJSONArray("diagnostics").stream().anyMatch(value -> "ARCHIVE_PRECHECK_FAILED".equals(((JSONObject) value).getString("code")) && "ERROR".equals(((JSONObject) value).getString("severity"))));
            Assertions.assertThrows(ObjectException.class, () -> manager.snapshotPlanArchive(app.getApplicationId(), plan.getString("planId"), user));
            Mockito.verifyNoInteractions(journal);
        }
    }

    @Test
    void localSnapshotFreezesFullTreeAndOldKeyReturnsReceiptAfterPlanIsGone() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.snapshotPlan(app.getApplicationId(), user);
            Assertions.assertTrue(plan.getBooleanValue("canExecute")); Assertions.assertFalse(Files.exists(Path.of(repository.buildLocalRepoPath(app))));
            Mockito.verifyNoInteractions(journal);
            JSONObject command = command(plan);
            JSONObject receipt = manager.snapshot(app.getApplicationId(), command, user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            String commit = receipt.getJSONObject("result").getString("commitId");
            Map<String, byte[]> tree = repository.readCommit(app, commit);
            Assertions.assertEquals(archive.files().size() + 1, tree.size());
            Assertions.assertArrayEquals(ProjectArchiveIO.treeFiles(archive).get(ProjectArchiveIO.MANIFEST_PATH), tree.get("manifest.json"));
            Assertions.assertTrue(new String(tree.get(ProjectArchiveIO.MANIFEST_PATH), java.nio.charset.StandardCharsets.UTF_8).contains("\n"));
            for (Map.Entry<String, byte[]> file : archive.files().entrySet()) Assertions.assertArrayEquals(file.getValue(), tree.get(file.getKey()));
            ApplicationVersionOperation op = operations.values().iterator().next();
            Assertions.assertEquals(archive.manifest(), artifacts.read(op.getArtifactKey(), op.getContentDigest()).manifest());
            ((Map<?, ?>) ReflectionTestUtils.getField(manager, "plans")).clear(); app.setProjectRevision(app.getProjectRevision() + 1);
            Mockito.clearInvocations(snapshots);
            Assertions.assertEquals(receipt, manager.snapshot(app.getApplicationId(), command, user)); Mockito.verifyNoInteractions(snapshots);
            JSONObject changed = new JSONObject(command); changed.put("note", "changed");
            Assertions.assertThrows(ObjectException.class, () -> manager.snapshot(app.getApplicationId(), changed, user));
            Assertions.assertEquals(1, repository.getCommits(app, GitConfigValidator.DEVELOPMENT_BRANCH, 100).size());
        }
    }

    @Test
    void changedBodyWithoutRevisionAndChangedGitConfigurationInvalidatePlanBeforeIntent() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.snapshotPlan(app.getApplicationId(), user); JSONObject command = command(plan);
            Map<String, byte[]> files = new LinkedHashMap<>(archive.files()); String path = files.keySet().stream().filter(key -> key.endsWith(".md.json")).findFirst().orElseThrow();
            JSONObject body = com.alibaba.fastjson2.JSON.parseObject(files.get(path)); body.put("docContent", "changed body");
            files.put(path, ProjectArchiveSupport.canonicalBytes(body)); archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(archive.manifest(), files));
            Assertions.assertThrows(ObjectException.class, () -> manager.snapshot(app.getApplicationId(), command, user));
            Mockito.verify(journal, Mockito.never()).begin(Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any());
            app.setGitConfigRevision(1L);
            Assertions.assertThrows(ObjectException.class, () -> manager.snapshot(app.getApplicationId(), command, user));
            Assertions.assertFalse(Files.exists(Path.of(repository.buildLocalRepoPath(app))));
        }
    }

    @Test
    void remoteFailurePreservesCommitAndRetryUsesOriginalArtifactAndOperation() throws Exception {
        app.getGitConfig().put("enabled", true); app.getGitConfig().put("repositoryUrl", "http://git.example.invalid/test.git");
        GitConfigCrypto crypto = new GitConfigCrypto();
        app.getGitConfig().put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
        app.getGitConfig().put("tokenCiphertext", crypto.encrypt("test-only-token"));
        ReflectionTestUtils.setField(repository, "gitConfigCrypto", crypto);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.snapshotPlan(app.getApplicationId(), user);
            JSONObject failed = manager.snapshot(app.getApplicationId(), command(plan), user);
            Assertions.assertEquals("NEEDS_REVIEW", failed.getString("state")); Assertions.assertEquals("LOCAL_COMMITTED", failed.getString("phase"));
            String id = failed.getString("operationId"), commit = operations.values().iterator().next().getCheckpointJson().getString("commitId");
            Mockito.clearInvocations(snapshots); repository.failPush = false;
            JSONObject result = manager.retrySnapshot(app.getApplicationId(), id, user);
            Assertions.assertEquals("SUCCEEDED", result.getString("state")); Assertions.assertEquals(commit, result.getJSONObject("result").getString("commitId"));
            Assertions.assertEquals("REMOTE_VERIFIED", result.getJSONObject("result").getString("syncStatus")); Mockito.verifyNoInteractions(snapshots);
            Assertions.assertEquals(1, repository.getCommits(app, GitConfigValidator.DEVELOPMENT_BRANCH, 100).size());
        }
    }

    @Test
    void identicalBusinessContentReusesCommitDespiteDifferentCaptureEnvelope() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject first = manager.snapshot(app.getApplicationId(), command(manager.snapshotPlan(app.getApplicationId(), user)), user);
            String original = first.getJSONObject("result").getString("commitId");
            JSONObject manifest = archive.manifest(); manifest.put("createdBy", "another-capture");
            archive = new ProjectArchivePackage(manifest, archive.files());
            JSONObject command = command(manager.snapshotPlan(app.getApplicationId(), user)); command.put("idempotencyKey", "another-key");
            JSONObject repeated = manager.snapshot(app.getApplicationId(), command, user);
            Assertions.assertEquals("SUCCEEDED", repeated.getString("state")); Assertions.assertTrue(repeated.getJSONObject("result").getBooleanValue("noChange"));
            Assertions.assertEquals(original, repeated.getJSONObject("result").getString("commitId"));
            Assertions.assertEquals(1, repository.getCommits(app, GitConfigValidator.DEVELOPMENT_BRANCH, 100).size());
            String path = archive.files().keySet().iterator().next();
            Assertions.assertEquals(new String(archive.files().get(path), java.nio.charset.StandardCharsets.UTF_8), manager.file(app.getApplicationId(), original, path, user));
            Assertions.assertThrows(ObjectException.class, () -> manager.file(app.getApplicationId(), original, "../../escape", user));
        }
    }

    @Test
    void objectHistoryUsesProjectPermissionAndNeverCapturesOrBeginsAnOperation() throws Exception {
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        String commit = repository.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(archive), branch, null,
                "0000000000000000000001", "initial").getString("commitId");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject history = manager.objectHistory(app.getApplicationId(), "page", "page-main", 30, user);
            Assertions.assertEquals(commit, history.getJSONArray("commits").getJSONObject(0).getString("commitId"));
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode()));
            Mockito.verifyNoInteractions(snapshots, journal);
        }
    }

    @Test
    void objectHistoryPermissionFailureCannotReadGitOrCreateRepository() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode()))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "permission denied"));
            Assertions.assertThrows(ObjectException.class,
                    () -> manager.objectHistory(app.getApplicationId(), "page", "page-main", 30, user));
            Assertions.assertFalse(Files.exists(Path.of(repository.buildLocalRepoPath(app))));
            Mockito.verifyNoInteractions(snapshots, journal);
        }
    }

    @Test
    void firstObjectCommitIsPartialAndOriginalKeyReturnsItsReceiptWithoutCapturingAgain() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject command = objectCommand("document", "doc-plan", "object-first-key");
            JSONObject receipt = manager.commitObject(app.getApplicationId(), command, user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            String commit = receipt.getJSONObject("result").getString("commitId");
            ProjectArchivePackage saved = ProjectArchiveIO.readTree(repository.readCommit(app, commit));
            Assertions.assertEquals("PARTIAL", saved.manifest().getString("packageScope"));
            Assertions.assertEquals(3, saved.files().size());
            Assertions.assertEquals("PARTIAL", repository.getCommits(app, GitConfigValidator.DEVELOPMENT_BRANCH, 30)
                    .getJSONObject(0).getString("packageScope"));
            JSONObject history = manager.objectHistory(app.getApplicationId(), "document", "doc-plan", 30, user);
            Assertions.assertEquals(commit, history.getJSONArray("commits").getJSONObject(0).getString("commitId"));
            app.setGeneration(1L); Mockito.clearInvocations(snapshots);
            Assertions.assertEquals(receipt, manager.commitObject(app.getApplicationId(), command, user));
            Mockito.verifyNoInteractions(snapshots);
            JSONObject other = new JSONObject(command); other.put("sourceId", "other-document");
            Assertions.assertThrows(ObjectException.class, () -> manager.commitObject(app.getApplicationId(), other, user));
            JSONObject otherNote = new JSONObject(command); otherNote.put("note", "Project snapshot");
            Assertions.assertThrows(ObjectException.class, () -> manager.commitObject(app.getApplicationId(), otherNote, user));
        }
    }

    @Test
    void aFullSnapshotAfterObjectCommitRestoresFullScope() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject partialReceipt = manager.commitObject(app.getApplicationId(), objectCommand("document", "doc-plan", "object-key"), user);
            String partialCommit = partialReceipt.getJSONObject("result").getString("commitId");
            JSONObject receipt = manager.snapshot(app.getApplicationId(), command(manager.snapshotPlan(app.getApplicationId(), user)), user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            Mockito.clearInvocations(snapshots, journal);
            String fullCommit = receipt.getJSONObject("result").getString("commitId");
            ProjectArchivePackage saved = ProjectArchiveIO.readZip(manager.commitArchive(app.getApplicationId(), fullCommit, user));
            Assertions.assertEquals("FULL", saved.manifest().getString("packageScope"));
            Assertions.assertEquals(archive.manifest(), saved.manifest());
            ProjectArchivePackage previous = ProjectArchiveIO.readZip(manager.commitArchive(app.getApplicationId(), partialCommit, user));
            Assertions.assertEquals("PARTIAL", previous.manifest().getString("packageScope"));
            Assertions.assertEquals(ProjectArchiveIO.readTree(repository.readCommit(app, partialCommit)).manifest(), previous.manifest());
            Mockito.verifyNoInteractions(snapshots, journal);
        }
    }

    @Test
    void commitArchiveRequiresApplicationAccessAndDevelopmentHistory() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String appId = app.getApplicationId();
            Map<String, byte[]> tree = ProjectArchiveIO.treeFiles(archive);
            String devCommit = repository.createSnapshotCommit(app, tree, GitConfigValidator.DEVELOPMENT_BRANCH, null,
                    "A".repeat(22), "Development").getString("commitId");
            String otherCommit = repository.createSnapshotCommit(app, tree, GitConfigValidator.RELEASE_BRANCH, null,
                    "B".repeat(22), "Other branch").getString("commitId");
            Assertions.assertThrows(ObjectException.class, () -> manager.commitArchive(appId, otherCommit, user));
            Assertions.assertThrows(ObjectException.class, () -> manager.commitArchive(appId, devCommit.substring(0, 10), user));
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), appId, user.getUserCode()))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "permission denied"));
            Assertions.assertThrows(ObjectException.class, () -> manager.commitArchive(appId, devCommit, user));
        }
    }

    @Test
    void objectCommitRemoteFailureCanRetryItsFrozenBytesAfterCurrentDocumentChanges() throws Exception {
        app.getGitConfig().put("enabled", true); app.getGitConfig().put("repositoryUrl", "http://git.example.invalid/test.git");
        GitConfigCrypto crypto = new GitConfigCrypto();
        app.getGitConfig().put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
        app.getGitConfig().put("tokenCiphertext", crypto.encrypt("test-only-token"));
        ReflectionTestUtils.setField(repository, "gitConfigCrypto", crypto);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject failed = manager.commitObject(app.getApplicationId(), objectCommand("document", "doc-plan", "object-push-key"), user);
            Assertions.assertEquals("NEEDS_REVIEW", failed.getString("state"));
            Assertions.assertEquals("LOCAL_COMMITTED", failed.getString("phase"));
            String commit = operations.values().iterator().next().getCheckpointJson().getString("commitId");
            Mockito.clearInvocations(snapshots); repository.failPush = false;
            app.setProjectRevision(app.getProjectRevision() + 1);
            JSONObject result = manager.retrySnapshot(app.getApplicationId(), failed.getString("operationId"), user);
            Assertions.assertEquals("SUCCEEDED", result.getString("state"));
            Assertions.assertEquals(commit, result.getJSONObject("result").getString("commitId"));
            Assertions.assertEquals("REMOTE_VERIFIED", result.getJSONObject("result").getString("syncStatus"));
            Mockito.verifyNoInteractions(snapshots);
        }
    }

    @Test
    void objectCommitRejectsStaleGenerationAndUnknownCommandFieldsBeforeCapture() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject stale = objectCommand("document", "doc-plan", "stale-object-key"); stale.put("expectedGeneration", "1");
            Assertions.assertThrows(ObjectException.class, () -> manager.commitObject(app.getApplicationId(), stale, user));
            JSONObject invalid = objectCommand("document", "doc-plan", "invalid-object-key"); invalid.put("files", List.of("any"));
            Assertions.assertThrows(ObjectException.class, () -> manager.commitObject(app.getApplicationId(), invalid, user));
            Mockito.verifyNoInteractions(snapshots);
            Assertions.assertTrue(operations.isEmpty());
        }
    }

    private JSONObject objectCommand(String kind, String sourceId, String key) {
        return JSONObject.of("kind", kind, "sourceId", sourceId, "idempotencyKey", key, "expectedGeneration", "0");
    }

    private ApplicationVersionOperation operation(String id) {
        return operations.values().stream().filter(value -> value.getOperationId().equals(id)).findFirst().orElseThrow();
    }

    private JSONObject command(JSONObject plan) {
        JSONObject command = new JSONObject();
        for (String field : new String[]{"planId", "fingerprint", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision"}) command.put(field, plan.get(field));
        command.put("idempotencyKey", "snapshot-test-key"); command.put("note", "checkpoint"); return command;
    }

    private static class TestRepository extends GitRepoManagerImpl {
        boolean failPush = true; String remote;
        TestRepository(ApplicationProperties properties) { super(properties); }
        @Override protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credentials) {
            Assertions.assertNotNull(credentials);
            // The first read sees a configured, authenticated empty remote. Push remains the
            // deliberate failure seam; real cold fetch behavior is covered by GitColdRepositoryTest.
            return List.of();
        }
        @Override public JSONObject getRemoteStatus(ApplicationInfo app) { return JSONObject.of("enabled", app.getGitConfig().getBooleanValue("enabled"), "developmentHead", remote); }
        @Override public JSONObject pushBranch(ApplicationInfo app, String branch, String commitId, String expectedHead) {
            if (failPush) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic remote failure");
            remote = commitId; return JSONObject.of("remoteVerified", true);
        }
    }
}
