package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.HashMap;
import java.util.Map;

class ApplicationVersionOperationManagerTest {
    private ApplicationVersionOperationManagerImpl manager;
    private ApplicationInfoDao applications;
    private ApplicationVersionOperationDao operations;
    private ApplicationInfo app;
    private UserInfo user;
    private MockedStatic<SecurityMetadata> security;
    private final Map<String, ApplicationVersionOperation> stored = new HashMap<>();
    private final String fingerprint = "a".repeat(64), digest = "b".repeat(64), commit = "c".repeat(40);

    @BeforeEach
    void setup() {
        applications = Mockito.mock(ApplicationInfoDao.class); operations = Mockito.mock(ApplicationVersionOperationDao.class);
        manager = new ApplicationVersionOperationManagerImpl(); ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "operationDao", operations);
        app = new ApplicationInfo(); app.setApplicationId("actual-app"); app.setTopUnit("actual-tenant"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setAppStatus("T");
        app.setProjectRevision(9007199254740993L); app.setGeneration(7L); user = new UserInfo(); user.setUserCode("original-user");
        Mockito.when(applications.getObjectById(Mockito.anyString())).thenReturn(app); Mockito.when(applications.getApplicationForUpdate(Mockito.anyString())).thenReturn(app);
        Mockito.when(operations.findByKey(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyBoolean())).thenAnswer(call -> stored.values().stream()
            .filter(value -> call.getArgument(0).equals(value.getTopUnit()) && call.getArgument(1).equals(value.getApplicationId()) && call.getArgument(2).equals(value.getIdempotencyKey()))
            .findFirst().map(this::copy).orElse(null));
        Mockito.when(operations.insertIntent(Mockito.any())).thenAnswer(call -> { ApplicationVersionOperation value = copy(call.getArgument(0)); stored.put(value.getOperationId(), value); return 1; });
        Mockito.when(operations.getObjectById(Mockito.anyString())).thenAnswer(call -> copy(stored.get(call.getArgument(0))));
        Mockito.when(operations.findForUpdate(Mockito.anyString())).thenAnswer(call -> copy(stored.get(call.getArgument(0))));
        Mockito.when(operations.compareAndSet(Mockito.any(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
            ApplicationVersionOperation value = call.getArgument(0), old = stored.get(value.getOperationId());
            if (!old.getOperationState().equals(call.getArgument(1)) || !old.getOperationPhase().equals(call.getArgument(2))) return 0;
            stored.put(value.getOperationId(), copy(value)); return 1;
        });
        security = Mockito.mockStatic(SecurityMetadata.class);
    }

    @AfterEach void cleanup() { security.close(); TransactionSynchronizationManager.setActualTransactionActive(false); }

    private ApplicationVersionOperation copy(ApplicationVersionOperation value) {
        if (value == null) return null;
        ApplicationVersionOperation result = new ApplicationVersionOperation();
        org.springframework.beans.BeanUtils.copyProperties(value, result);
        result.setFrozenInputJson(value.getFrozenInputJson() == null ? null : JSON.parseObject(value.getFrozenInputJson().toJSONString(JSONWriter.Feature.WriteMapNullValue)));
        result.setCheckpointJson(value.getCheckpointJson() == null ? null : JSON.parseObject(value.getCheckpointJson().toJSONString(JSONWriter.Feature.WriteMapNullValue)));
        result.setResultJson(value.getResultJson() == null ? null : JSON.parseObject(value.getResultJson().toJSONString(JSONWriter.Feature.WriteMapNullValue))); return result;
    }

    private OperationBeginResult begin(ApplicationVersionOperation.Type type, String key) {
        return manager.begin("path-case-alias", type, key, fingerprint, "9007199254740993", "7", JSONObject.of("planId", "original-plan", "contentDigest", digest), user);
    }

    private ApplicationVersionOperation ready(ApplicationVersionOperation.Type type, String key) {
        ApplicationVersionOperation operation = begin(type, key).operation();
        return manager.recordPhase(app.getApplicationId(), operation.getOperationId(), ApplicationVersionOperation.Phase.PREPARED,
            ApplicationVersionOperation.Phase.ARTIFACT_READY, new JSONObject(), "ops/" + operation.getOperationId() + "/snapshot.zip",
            type == ApplicationVersionOperation.Type.RESTORE ? "ops/" + operation.getOperationId() + "/protection.zip" : null, digest, user);
    }

    @Test
    void explicitRestoreAbandonmentIsTerminalAndPreservesOpaqueEvidenceAndOriginalReceipt() {
        ApplicationVersionOperation original = ready(ApplicationVersionOperation.Type.RESTORE, "abandon"); String id = original.getOperationId();
        ApplicationVersionOperation storedOperation = stored.get(id); storedOperation.setOperationState("NEEDS_REVIEW"); storedOperation.setOperationPhase("LOCAL_COMMITTED");
        storedOperation.setCheckpointJson(JSONObject.of("dbApplied", true, "commitId", commit,
                ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD, JSONObject.of("damagedEvidence", "must remain unchanged")));
        storedOperation.setResultJson(JSONObject.of("appliedRevision", "9007199254740994", "appliedGeneration", "8", "changed", true));
        byte[] receipt = net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(storedOperation.getResultJson());
        JSONObject command = JSONObject.of("expectedState", "NEEDS_REVIEW", "expectedPhase", "LOCAL_COMMITTED", "confirmStopGitSync", true);
        Assertions.assertTrue(manager.getOperation(app.getApplicationId(), id, user).getBooleanValue("canAbandonGitSync"));
        JSONObject result = manager.abandonGitSync(app.getApplicationId(), id, command, user);
        Assertions.assertEquals("ABANDONED", result.getString("state")); Assertions.assertEquals("LOCAL_COMMITTED", result.getString("phase"));
        Assertions.assertEquals("GIT_SYNC_ABANDONED", result.getString("syncStatus")); Assertions.assertTrue(result.getBooleanValue("dbApplied"));
        Assertions.assertFalse(result.getBooleanValue("canRetry")); Assertions.assertFalse(result.getBooleanValue("canAbandonGitSync"));
        Assertions.assertTrue(result.getJSONObject("checkpoint").getBooleanValue("gitSyncAbandoned"));
        Assertions.assertEquals(commit, result.getJSONObject("checkpoint").getString("commitId"));
        Assertions.assertArrayEquals(receipt, net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(stored.get(id).getResultJson()));
        Assertions.assertEquals("must remain unchanged", stored.get(id).getCheckpointJson().getJSONObject(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD).getString("damagedEvidence"));
        Assertions.assertEquals(result, manager.abandonGitSync(app.getApplicationId(), id, command, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.retry(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.markFailed(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, "LATE_FAILURE", "Late", user));
        Assertions.assertEquals(9007199254740993L, app.getProjectRevision()); Assertions.assertEquals(7L, app.getGeneration());
    }

    @Test
    void abandonmentRejectsUnconfirmedStaleRunningForeignAndUnappliedOperationsAndCasLoss() {
        ApplicationVersionOperation original = ready(ApplicationVersionOperation.Type.RESTORE, "abandon-safety"); String id = original.getOperationId();
        ApplicationVersionOperation value = stored.get(id); value.setOperationState("NEEDS_REVIEW"); value.setOperationPhase("DB_APPLIED");
        value.setCheckpointJson(JSONObject.of("dbApplied", true));
        JSONObject command = JSONObject.of("expectedState", "NEEDS_REVIEW", "expectedPhase", "DB_APPLIED", "confirmStopGitSync", true);
        JSONObject noConfirmation = new JSONObject(command); noConfirmation.put("confirmStopGitSync", false);
        Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, noConfirmation, user));
        JSONObject stale = new JSONObject(command); stale.put("expectedPhase", "LOCAL_COMMITTED");
        Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, stale, user));
        value.setOperationState("RUNNING"); Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, command, user));
        value.setOperationState("NEEDS_REVIEW"); value.getCheckpointJson().put("dbApplied", false);
        Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, command, user)); value.getCheckpointJson().put("dbApplied", true);
        value.setOperationType("IMPORT"); Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, command, user)); value.setOperationType("RESTORE");
        UserInfo other = new UserInfo(); other.setUserCode("other"); Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, command, other));
        Mockito.when(operations.compareAndSet(Mockito.any(), Mockito.eq("NEEDS_REVIEW"), Mockito.eq("DB_APPLIED"))).thenReturn(0);
        Assertions.assertThrows(ObjectException.class, () -> manager.abandonGitSync(app.getApplicationId(), id, command, user));
        Assertions.assertEquals("NEEDS_REVIEW", stored.get(id).getOperationState()); Assertions.assertFalse(stored.get(id).getCheckpointJson().containsKey("gitSyncAbandoned"));
    }

    @Test
    void automaticGitAbandonmentUsesExactTypePhaseStateAndDatabaseReceiptMatrix() {
        for (ApplicationVersionOperation.Type type : ApplicationVersionOperation.Type.values()) {
            for (ApplicationVersionOperation.Phase phase : ApplicationVersionOperation.Phase.values()) {
                for (boolean dbApplied : new boolean[]{false, true}) {
                    for (ApplicationVersionOperation.State state : ApplicationVersionOperation.State.values()) {
                        String key = "stop-" + type + "-" + phase.ordinal() + "-" + dbApplied + "-" + state.ordinal();
                        ApplicationVersionOperation intent = begin(ApplicationVersionOperation.Type.SNAPSHOT, key).operation();
                        ApplicationVersionOperation operation = stored.get(intent.getOperationId());
                        operation.setOperationType(type.name()); operation.setOperationPhase(phase.name()); operation.setOperationState(state.name());
                        operation.setCheckpointJson(JSONObject.of("dbApplied", dbApplied));
                        if (phase != ApplicationVersionOperation.Phase.ARTIFACT_READY) operation.getCheckpointJson().put("commitId", commit);
                        operation.setResultJson(JSONObject.of("syncStatus", "original-receipt"));
                        operation.setErrorCode("ORIGINAL_UNKNOWN"); operation.setErrorDetail("Original result remains unknown");
                        operation.setArtifactKey("ops/frozen/source.zip");
                        boolean permittedPhase = switch (type) {
                            case SNAPSHOT -> !dbApplied && java.util.Set.of("ARTIFACT_READY", "LOCAL_COMMITTED", "BRANCH_PUSHED", "REMOTE_VERIFIED").contains(phase.name());
                            case RELEASE -> !dbApplied && java.util.Set.of("ARTIFACT_READY", "LOCAL_COMMITTED", "TAG_CREATED", "BRANCH_PUSHED", "TAG_PUSHED", "REMOTE_VERIFIED").contains(phase.name());
                            case RESTORE -> dbApplied && java.util.Set.of("DB_APPLIED", "LOCAL_COMMITTED", "BRANCH_PUSHED", "REMOTE_VERIFIED").contains(phase.name());
                            default -> false;
                        };
                        boolean allowed = permittedPhase && java.util.Set.of("FAILED", "NEEDS_REVIEW").contains(state.name());
                        String requestedState = state == ApplicationVersionOperation.State.FAILED ? "FAILED" : "NEEDS_REVIEW";
                        JSONObject command = JSONObject.of("expectedState", requestedState, "expectedPhase", phase.name(), "confirmStopGitSync", true);
                        Assertions.assertEquals(allowed, manager.getOperation(app.getApplicationId(), operation.getOperationId(), user).getBooleanValue("canAbandonGitSync"), key);
                        if (!allowed) {
                            Assertions.assertThrows(ObjectException.class,
                                    () -> manager.abandonGitSync(app.getApplicationId(), operation.getOperationId(), command, user), key);
                            Assertions.assertEquals(state.name(), stored.get(operation.getOperationId()).getOperationState(), key);
                            continue;
                        }
                        byte[] originalResult = net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(operation.getResultJson());
                        byte[] originalInput = net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(operation.getFrozenInputJson());
                        JSONObject stopped = manager.abandonGitSync(app.getApplicationId(), operation.getOperationId(), command, user);
                        Assertions.assertEquals("ABANDONED", stopped.getString("state"), key);
                        Assertions.assertEquals(phase.name(), stopped.getString("phase"), key);
                        Assertions.assertEquals("GIT_SYNC_ABANDONED", stopped.getString("syncStatus"), key);
                        Assertions.assertTrue(stopped.getJSONObject("checkpoint").getBooleanValue("gitSyncAbandoned"), key);
                        Assertions.assertEquals(dbApplied, stopped.getBooleanValue("dbApplied"), key);
                        if (phase == ApplicationVersionOperation.Phase.ARTIFACT_READY) Assertions.assertFalse(stopped.getJSONObject("checkpoint").containsKey("commitId"), key);
                        ApplicationVersionOperation saved = stored.get(operation.getOperationId());
                        Assertions.assertEquals("ORIGINAL_UNKNOWN", saved.getErrorCode(), key);
                        Assertions.assertEquals("ops/frozen/source.zip", saved.getArtifactKey(), key);
                        Assertions.assertArrayEquals(originalResult, net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(saved.getResultJson()), key);
                        Assertions.assertArrayEquals(originalInput, net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(saved.getFrozenInputJson()), key);
                        Assertions.assertEquals(stopped, manager.abandonGitSync(app.getApplicationId(), operation.getOperationId(), command, user), key);
                        Assertions.assertThrows(ObjectException.class, () -> manager.retry(app.getApplicationId(), operation.getOperationId(), phase, user), key);
                    }
                }
            }
        }
    }

    @Test
    void localFrozenRepositoryAllowsEmptyUrlButRejectsMalformedOrSecretBearingUrls() {
        JSONObject frozen = JSONObject.of("repository", JSONObject.of("enabled", false, "repositoryUrl", ""));
        Assertions.assertTrue(manager.begin(app.getApplicationId(), ApplicationVersionOperation.Type.SNAPSHOT,
                "local-empty-remote", fingerprint, "9007199254740993", "7", frozen, user).created());
        for (String url : new String[]{"relative/path", "https://user:secret@example.test/repo", "https://example.test/repo?token=secret"}) {
            JSONObject invalid = JSONObject.of("repository", JSONObject.of("enabled", false, "repositoryUrl", url));
            Assertions.assertThrows(ObjectException.class, () -> manager.begin(app.getApplicationId(), ApplicationVersionOperation.Type.SNAPSHOT,
                    "invalid-url-" + url.length(), fingerprint, "9007199254740993", "7", invalid, user));
        }
    }

    @Test
    void canonicalActualScopeAndStaleCounterReuseNeverCreateAnotherIntent() {
        OperationBeginResult first = begin(ApplicationVersionOperation.Type.SNAPSHOT, "key"); Assertions.assertTrue(first.created());
        Assertions.assertEquals("actual-app", first.operation().getApplicationId()); Assertions.assertEquals("actual-tenant", first.operation().getTopUnit());
        app.setProjectRevision(9007199254740994L); app.setGeneration(8L);
        OperationBeginResult repeated = manager.begin("path-case-alias", ApplicationVersionOperation.Type.SNAPSHOT, "key", fingerprint, null, null, null, user);
        Assertions.assertFalse(repeated.created()); Assertions.assertEquals(first.operation().getOperationId(), repeated.operation().getOperationId());
        Assertions.assertEquals(1, stored.size()); Mockito.verify(applications, Mockito.times(1)).getApplicationForUpdate(Mockito.anyString());
        Assertions.assertEquals("9007199254740993", manager.getByIdempotency(app.getApplicationId(), "key", user).getString("expectedRevision"));
        security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("actual-tenant", "actual-app", "original-user"), Mockito.atLeast(3));
    }

    @Test
    void sameKeyRejectsOtherTypeFingerprintUserIdentityAndCurrentAuthorization() {
        begin(ApplicationVersionOperation.Type.SNAPSHOT, "key");
        Assertions.assertThrows(ObjectException.class, () -> begin(ApplicationVersionOperation.Type.IMPORT, "key"));
        Assertions.assertThrows(ObjectException.class, () -> manager.begin(app.getApplicationId(), ApplicationVersionOperation.Type.SNAPSHOT, "key", "d".repeat(64), "9007199254740993", "7", new JSONObject(), user));
        UserInfo other = new UserInfo(); other.setUserCode("other"); Assertions.assertThrows(ObjectException.class, () -> manager.getByIdempotency(app.getApplicationId(), "key", other));
        app.setProjectIdentity("ZYXWVUTSRQPONMLKJIHGFE"); Assertions.assertThrows(ObjectException.class, () -> manager.getByIdempotency(app.getApplicationId(), "key", user));
        app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setAppStatus("F"); Assertions.assertThrows(ObjectException.class, () -> manager.getByIdempotency(app.getApplicationId(), "key", user));
        app.setAppStatus("T"); security.when(() -> SecurityMetadata.assertAdminOrDeveloper("actual-tenant", "actual-app", "original-user")).thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic permission denial"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getByIdempotency(app.getApplicationId(), "key", user)); Assertions.assertEquals(1, stored.size());
    }

    @Test
    void newRequestsRejectStaleCountersSecretsAndAbsoluteServerPaths() {
        Assertions.assertThrows(ObjectException.class, () -> manager.begin(app.getApplicationId(), ApplicationVersionOperation.Type.SNAPSHOT, "stale", fingerprint, "1", "7", new JSONObject(), user));
        for (JSONObject input : java.util.List.of(JSONObject.of("token", "synthetic-secret"), JSONObject.of("repositoryUrl", "https://user:secret@example.test/repo.git"), JSONObject.of("serverPath", "C:/private/data"))) {
            Assertions.assertThrows(ObjectException.class, () -> manager.begin(app.getApplicationId(), ApplicationVersionOperation.Type.SNAPSHOT, "invalid", fingerprint, "9007199254740993", "7", input, user));
        }
        Assertions.assertTrue(stored.isEmpty());
    }

    @Test
    void phaseCasPreservesFrozenEvidenceAndSafeReadsHideInternalFields() {
        ApplicationVersionOperation operation = ready(ApplicationVersionOperation.Type.SNAPSHOT, "key");
        operation = manager.recordPhase(app.getApplicationId(), operation.getOperationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
            ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("commitId", commit), null, null, null, user);
        String id = operation.getOperationId();
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, new JSONObject(), null, null, null, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("commitId", "d".repeat(40)), null, null, null, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, new JSONObject(), null, null, "d".repeat(64), user));
        JSONObject view = manager.getOperation(app.getApplicationId(), id, user); String serialized = view.toJSONString();
        Assertions.assertFalse(serialized.contains("snapshot.zip")); Assertions.assertFalse(serialized.contains("original-plan")); Assertions.assertFalse(serialized.contains(fingerprint));
        Assertions.assertFalse(view.getBooleanValue("dbApplied")); Assertions.assertEquals(commit, view.getString("commitId"));
    }

    @Test
    void failureAndManualRetryRetainPhaseCommitAndOriginalInput() {
        ApplicationVersionOperation operation = ready(ApplicationVersionOperation.Type.SNAPSHOT, "key"); String id = operation.getOperationId();
        manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("commitId", commit), null, null, null, user);
        manager.markNeedsReview(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, "JOURNAL_WRITE_UNCERTAIN", "Synthetic translated diagnostic", user);
        Assertions.assertTrue(manager.getOperation(app.getApplicationId(), id, user).getBooleanValue("canRetry"));
        ApplicationVersionOperation retry = manager.retry(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, user);
        Assertions.assertEquals(ApplicationVersionOperation.Phase.LOCAL_COMMITTED, retry.getPhase()); Assertions.assertEquals(commit, retry.getCheckpointJson().getString("commitId"));
        Assertions.assertEquals("original-plan", retry.getFrozenInputJson().getString("planId"));
        manager.markSucceeded(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("syncStatus", "LOCAL_ONLY", "commitId", commit), user);
        Assertions.assertEquals("SUCCEEDED", manager.getOperation(app.getApplicationId(), id, user).getString("state"));
        Assertions.assertThrows(ObjectException.class, () -> manager.markFailed(app.getApplicationId(), id, ApplicationVersionOperation.Phase.COMPLETED, "ERR", "Cannot downgrade", user));
    }

    @Test
    void dbAppliedRequiresARealDomainTransactionAndIsAvailableOnlyForImportRestore() {
        ApplicationVersionOperation operation = ready(ApplicationVersionOperation.Type.IMPORT, "key"); String id = operation.getOperationId();
        JSONObject receipt = JSONObject.of("appliedRevision", "9007199254740994", "generation", "8", "counts", JSONObject.of("pages", 1));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordDbApplied(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user));
        TransactionSynchronizationManager.setActualTransactionActive(true);
        manager.recordDbApplied(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user);
        Assertions.assertTrue(manager.getOperation(app.getApplicationId(), id, user).getBooleanValue("dbApplied"));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordDbApplied(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user));
    }

    @Test
    void noOpDatabaseReceiptExposesExplicitBooleanAndOriginalCounters() {
        ApplicationVersionOperation operation = ready(ApplicationVersionOperation.Type.IMPORT, "no-op");
        JSONObject receipt = JSONObject.of("changed", false, "appliedRevision", operation.getExpectedRevision().toString(),
                "appliedGeneration", operation.getExpectedGeneration().toString(), "generation", operation.getExpectedGeneration().toString());
        Assertions.assertFalse(manager.getOperation(app.getApplicationId(), operation.getOperationId(), user).containsKey("changed"));
        TransactionSynchronizationManager.setActualTransactionActive(true);
        manager.recordDbApplied(app.getApplicationId(), operation.getOperationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user);
        manager.markSucceeded(app.getApplicationId(), operation.getOperationId(), ApplicationVersionOperation.Phase.DB_APPLIED, JSONObject.of("status", "IMPORTED"), user);
        JSONObject view = manager.getOperation(app.getApplicationId(), operation.getOperationId(), user);
        Assertions.assertEquals(Boolean.FALSE, view.get("changed"));
        Assertions.assertEquals(Boolean.FALSE, view.getJSONObject("result").get("changed"));
        Assertions.assertEquals(view.getString("expectedRevision"), view.getString("appliedRevision"));
        Assertions.assertEquals(view.getString("expectedGeneration"), view.getString("appliedGeneration"));
        Assertions.assertEquals(view.getString("expectedGeneration"), view.getString("generation"));
    }

    @Test
    void restoreNativeCheckpointCanExceedMetadataLimitAndSurvivesImmutablePhaseEvidenceWithoutPublicExposure() {
        ApplicationVersionOperation operation = ready(ApplicationVersionOperation.Type.RESTORE, "restore"); String id = operation.getOperationId();
        ProjectArchivePackage archive = ProjectRestoreAppliedArchiveSupportTest.archive(app.getApplicationId(), app.getTopUnit(), app.getProjectIdentity(), 9007199254740994L, "Native private body " + "x".repeat(300000));
        JSONObject checkpoint = ProjectRestoreAppliedArchiveSupport.checkpoint(archive);
        JSONObject receipt = JSONObject.of("changed", true, "appliedRevision", "9007199254740994", "appliedGeneration", "8", "generation", "8",
                "counts", JSONObject.of("UPDATE", 1), "restoreContentDigest", archive.manifest().getString("contentDigest"));
        TransactionSynchronizationManager.setActualTransactionActive(true);
        manager.recordDbApplied(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, checkpoint, receipt, user);
        JSONObject pending = manager.getOperation(app.getApplicationId(), id, user);
        Assertions.assertEquals("DB_APPLIED_GIT_PENDING", pending.getString("syncStatus"));
        Assertions.assertEquals(archive.manifest().getString("contentDigest"), pending.getJSONObject("result").getString("restoreContentDigest"));
        Assertions.assertFalse(pending.toJSONString().contains("Native private body")); Assertions.assertFalse(pending.toJSONString().contains("restoreAppliedArchive")); Assertions.assertFalse(pending.toJSONString().contains("snapshot.zip"));
        ApplicationVersionOperation beforeAppend = manager.getInternal(app.getApplicationId(), id, user);
        String frozenInput = beforeAppend.getFrozenInputJson().toJSONString(JSONWriter.Feature.WriteMapNullValue);
        String frozenArchive = beforeAppend.getCheckpointJson().getJSONObject(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD).toJSONString(JSONWriter.Feature.WriteMapNullValue);
        String frozenReceipt = beforeAppend.getResultJson().toJSONString(JSONWriter.Feature.WriteMapNullValue);
        String restoreKey = "operations/" + id + "/restore.zip";
        manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED,
                JSONObject.of("restoreArtifactKey", restoreKey, "restoreContentDigest", archive.manifest().getString("contentDigest")), null, null, null, user);
        ApplicationVersionOperation afterAppend = manager.getInternal(app.getApplicationId(), id, user);
        Assertions.assertEquals(ApplicationVersionOperation.Phase.DB_APPLIED, afterAppend.getPhase());
        Assertions.assertEquals(restoreKey, afterAppend.getCheckpointJson().getString("restoreArtifactKey"));
        Assertions.assertEquals(frozenInput, afterAppend.getFrozenInputJson().toJSONString(JSONWriter.Feature.WriteMapNullValue));
        Assertions.assertEquals(frozenArchive, afterAppend.getCheckpointJson().getJSONObject(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD).toJSONString(JSONWriter.Feature.WriteMapNullValue));
        Assertions.assertEquals(frozenReceipt, afterAppend.getResultJson().toJSONString(JSONWriter.Feature.WriteMapNullValue));
        Assertions.assertEquals(beforeAppend.getExpectedRevision(), afterAppend.getExpectedRevision());
        Assertions.assertEquals(beforeAppend.getExpectedGeneration(), afterAppend.getExpectedGeneration());
        Assertions.assertEquals("9007199254740994", afterAppend.getCheckpointJson().getString("appliedRevision"));
        Assertions.assertEquals("8", afterAppend.getCheckpointJson().getString("generation"));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED, JSONObject.of("restoreArtifactKey", "operations/other/restore.zip"), null, null, null, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED, checkpoint, null, null, null, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED, JSONObject.of("ordinaryMetadata", "x".repeat(300000)), null, null, null, user));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.ARTIFACT_READY, ApplicationVersionOperation.Phase.DB_APPLIED, new JSONObject(), null, null, null, user));
        String checkpointBeforeCas = afterAppend.getCheckpointJson().toJSONString(JSONWriter.Feature.WriteMapNullValue);
        Mockito.doReturn(0).when(operations).compareAndSet(Mockito.any(), Mockito.eq("RUNNING"), Mockito.eq("DB_APPLIED"));
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED, JSONObject.of("commitId", commit), null, null, null, user));
        Assertions.assertEquals(checkpointBeforeCas, manager.getInternal(app.getApplicationId(), id, user).getCheckpointJson().toJSONString(JSONWriter.Feature.WriteMapNullValue));
        Mockito.when(operations.compareAndSet(Mockito.any(), Mockito.eq("RUNNING"), Mockito.eq("DB_APPLIED"))).thenAnswer(call -> {
            ApplicationVersionOperation value = call.getArgument(0), old = stored.get(value.getOperationId());
            if (!old.getOperationState().equals(call.getArgument(1)) || !old.getOperationPhase().equals(call.getArgument(2))) return 0;
            stored.put(value.getOperationId(), copy(value)); return 1;
        });
        manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("commitId", commit), null, null, null, user);
        ApplicationVersionOperation persisted = manager.getInternal(app.getApplicationId(), id, user);
        Assertions.assertEquals(archive.manifest().getString("contentDigest"), ProjectRestoreAppliedArchiveSupport.read(persisted).manifest().getString("contentDigest"));
        Assertions.assertFalse(persisted.getResultJson().containsKey("syncStatus"));
        manager.markNeedsReview(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, "REMOTE_FAILURE", "Synthetic remote failure", user);
        Assertions.assertEquals("DB_APPLIED_GIT_PENDING", manager.getOperation(app.getApplicationId(), id, user).getString("syncStatus"));
        manager.retry(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, user);
        manager.markSucceeded(app.getApplicationId(), id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("commitId", commit, "syncStatus", "LOCAL_ONLY"), user);
        Assertions.assertEquals("LOCAL_ONLY", manager.getOperation(app.getApplicationId(), id, user).getString("syncStatus"));
    }

    @Test
    void ordinaryPhaseRecordingCannotEnterDatabaseAppliedOrCompletedOrAppendAnotherTypesDatabaseStage() {
        for (ApplicationVersionOperation.Type type : ApplicationVersionOperation.Type.values()) {
            ApplicationVersionOperation operation;
            if (type == ApplicationVersionOperation.Type.RELEASE) {
                TransactionSynchronizationManager.setActualTransactionActive(true);
                operation = manager.beginInTransaction(app.getApplicationId(), type, "phase-" + type, fingerprint, "9007199254740993", "7", JSONObject.of("contentDigest", digest), user).operation();
                operation = manager.recordPhase(app.getApplicationId(), operation.getOperationId(), ApplicationVersionOperation.Phase.PREPARED,
                        ApplicationVersionOperation.Phase.ARTIFACT_READY, new JSONObject(), "ops/" + operation.getOperationId() + "/release.zip", null, digest, user);
            } else if (type == ApplicationVersionOperation.Type.GIT_SYNC) operation = begin(type, "phase-" + type).operation();
            else operation = ready(type, "phase-" + type);
            String id = operation.getOperationId();
            ApplicationVersionOperation.Phase before = operation.getPhase();
            Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, before, ApplicationVersionOperation.Phase.DB_APPLIED, new JSONObject(), null, null, null, user));
            Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, before, ApplicationVersionOperation.Phase.COMPLETED, new JSONObject(), null, null, null, user));
            if (type != ApplicationVersionOperation.Type.RESTORE) {
                stored.get(id).setOperationPhase("DB_APPLIED");
                Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED, new JSONObject(), null, null, null, user));
            }
        }
    }

    @Test
    void restoreDbAppliedRequiresValidatedNativeCheckpointAndImportCannotSmuggleTheArchiveField() {
        ApplicationVersionOperation restore = ready(ApplicationVersionOperation.Type.RESTORE, "restore");
        ApplicationVersionOperation imported = ready(ApplicationVersionOperation.Type.IMPORT, "import");
        TransactionSynchronizationManager.setActualTransactionActive(true);
        JSONObject receipt = JSONObject.of("changed", true, "appliedRevision", "9007199254740994", "appliedGeneration", "8");
        Assertions.assertThrows(ObjectException.class, () -> manager.recordDbApplied(app.getApplicationId(), restore.getOperationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user));
        ProjectArchivePackage archive = ProjectRestoreAppliedArchiveSupportTest.archive(app.getApplicationId(), app.getTopUnit(), app.getProjectIdentity(), 9007199254740994L, "Original");
        Assertions.assertThrows(ObjectException.class, () -> manager.recordDbApplied(app.getApplicationId(), imported.getOperationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY, ProjectRestoreAppliedArchiveSupport.checkpoint(archive), receipt, user));
        Assertions.assertEquals(ApplicationVersionOperation.Phase.ARTIFACT_READY, manager.getInternal(app.getApplicationId(), restore.getOperationId(), user).getPhase());
    }

    @Test
    void unacceptedReleaseTracksTheExactVersionAndNote() {
        JSONObject command = JSONObject.of("planId", "ABCDEFGHIJKLMNOPQRSTUV", "fingerprint", fingerprint,
                "idempotencyKey", "lost-release", "expectedRevision", "9007199254740993", "expectedGeneration", "7");
        JSONObject tracking = JSONObject.of("kind", "release", "command", command);
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveUnaccepted(app.getApplicationId(), tracking, user));
        command.put("versionLabel", "1.0"); command.put("note", "first version");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveUnaccepted(app.getApplicationId(), JSONObject.of("kind", "snapshot", "command", command), user));
        JSONObject resolved = manager.resolveUnaccepted(app.getApplicationId(), tracking, user);
        Assertions.assertEquals("NOT_ACCEPTED", resolved.getString("resolution"));
        Assertions.assertEquals(tracking, resolved.getJSONObject("operation").getJSONObject("tracking"));
        command.put("versionLabel", "2.0");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveUnaccepted(app.getApplicationId(), tracking, user));
    }

    @Test
    void missingRequestIsDurablyFencedAndAnAcceptedRequestIsNeverCalledNotAccepted() {
        JSONObject tracking = JSONObject.of("kind", "import", "command", JSONObject.of("planId", "ABCDEFGHIJKLMNOPQRSTUV",
                "fingerprint", fingerprint, "idempotencyKey", "lost-response", "expectedRevision", "9007199254740993", "expectedGeneration", "7"));
        JSONObject resolved = manager.resolveUnaccepted(app.getApplicationId(), tracking, user);
        Assertions.assertEquals("NOT_ACCEPTED", resolved.getString("resolution"));
        Assertions.assertEquals("ABANDONED", resolved.getJSONObject("operation").getString("state"));
        Assertions.assertEquals(resolved, manager.resolveUnaccepted(app.getApplicationId(), tracking, user));
        Assertions.assertThrows(ObjectException.class, () -> begin(ApplicationVersionOperation.Type.IMPORT, "lost-response"));
        Assertions.assertEquals(1, stored.size());
        begin(ApplicationVersionOperation.Type.IMPORT, "accepted-response");
        tracking.getJSONObject("command").put("idempotencyKey", "accepted-response");
        JSONObject existing = manager.resolveUnaccepted(app.getApplicationId(), tracking, user);
        Assertions.assertEquals("EXISTING", existing.getString("resolution"));
        Assertions.assertEquals("RUNNING", existing.getJSONObject("operation").getString("state"));
        Assertions.assertEquals(2, stored.size());
    }

    @Test
    void reconciliationFencesUnappliedWorkerAndCompletesOnlyAnAtomicDatabaseReceipt() {
        String unapplied = ready(ApplicationVersionOperation.Type.IMPORT, "unapplied").getOperationId();
        JSONObject command = JSONObject.of("expectedState", "RUNNING", "expectedPhase", "ARTIFACT_READY");
        JSONObject result = manager.reconcile(app.getApplicationId(), unapplied, command, user);
        Assertions.assertEquals("FAILED", result.getString("state"));
        Assertions.assertFalse(result.getBooleanValue("dbApplied"));
        TransactionSynchronizationManager.setActualTransactionActive(true);
        Assertions.assertEquals("FAILED", manager.getForUpdate(app.getApplicationId(), unapplied, user).getOperationState());
        JSONObject receipt = JSONObject.of("changed", true, "appliedRevision", "9007199254740994", "appliedGeneration", "8");
        Assertions.assertThrows(ObjectException.class, () -> manager.recordDbApplied(app.getApplicationId(), unapplied,
                ApplicationVersionOperation.Phase.ARTIFACT_READY, new JSONObject(), receipt, user));
        String applied = ready(ApplicationVersionOperation.Type.IMPORT, "applied").getOperationId();
        manager.recordDbApplied(app.getApplicationId(), applied, ApplicationVersionOperation.Phase.ARTIFACT_READY, new JSONObject(), receipt, user);
        byte[] originalReceipt = net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(stored.get(applied).getResultJson());
        result = manager.reconcile(app.getApplicationId(), applied, JSONObject.of("expectedState", "RUNNING", "expectedPhase", "DB_APPLIED"), user);
        Assertions.assertEquals("SUCCEEDED", result.getString("state")); Assertions.assertTrue(result.getBooleanValue("dbApplied"));
        Assertions.assertArrayEquals(originalReceipt, net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(stored.get(applied).getResultJson()));
        Assertions.assertEquals(9007199254740993L, app.getProjectRevision());
    }

    @Test
    void takeoverRetainsCreatorRequiresManagerAndFencesOldOperator() {
        String id = ready(ApplicationVersionOperation.Type.IMPORT, "takeover").getOperationId();
        UserInfo reviewer = new UserInfo(); reviewer.setUserCode("reviewer");
        JSONObject command = JSONObject.of("expectedState", "RUNNING", "expectedPhase", "ARTIFACT_READY", "reason", "Original operator unavailable");
        Assertions.assertThrows(ObjectException.class, () -> manager.takeOver(app.getApplicationId(), id, command, reviewer));
        security.when(() -> SecurityMetadata.isTenantAdmin(app.getTopUnit(), reviewer.getUserCode())).thenReturn(true);
        manager.takeOver(app.getApplicationId(), id, command, reviewer);
        Assertions.assertEquals(user.getUserCode(), stored.get(id).getCreator());
        Assertions.assertEquals(reviewer.getUserCode(), stored.get(id).getCheckpointJson().getString("reviewOperator"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getInternal(app.getApplicationId(), id, user));
        Assertions.assertEquals(id, manager.getInternal(app.getApplicationId(), id, reviewer).getOperationId());
        Assertions.assertThrows(ObjectException.class, () -> manager.recordPhase(app.getApplicationId(), id,
                ApplicationVersionOperation.Phase.ARTIFACT_READY, ApplicationVersionOperation.Phase.ARTIFACT_READY, new JSONObject(), null, null, null, user));
        app.setProjectIdentity("ZYXWVUTSRQPONMLKJIHGFE");
        Assertions.assertThrows(ObjectException.class, () -> manager.takeOver(app.getApplicationId(), id, command, reviewer));
    }

    @Test
    void trackingResetIsAdminOnlyIdempotentAndStopsWhenServerWorkIsUncertain() {
        var gate = Mockito.mock(net.locode.platform.application.service.ProjectWriteGateManager.class);
        ReflectionTestUtils.setField(manager, "writeGate", gate);
        JSONObject command = JSONObject.of("expectedRevision", "9007199254740993", "expectedGeneration", "7",
                "idempotencyKey", "reset-corrupt-tracking", "evidenceDigest", digest, "reason", "Local tracking bytes are corrupt");
        Assertions.assertThrows(ObjectException.class, () -> manager.resetTracking(app.getApplicationId(), command, user));
        security.when(() -> SecurityMetadata.isTenantAdmin(app.getTopUnit(), user.getUserCode())).thenReturn(true);
        Mockito.when(operations.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(java.util.List.of(new ApplicationVersionOperation()));
        Assertions.assertThrows(ObjectException.class, () -> manager.resetTracking(app.getApplicationId(), command, user));
        Mockito.verifyNoInteractions(gate);
        Mockito.when(operations.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(java.util.List.of());
        Mockito.when(gate.execute(Mockito.anyString(), Mockito.anyString(), Mockito.eq(user), Mockito.any(), Mockito.any()))
                .thenAnswer(call -> ((java.util.function.Supplier<?>) call.getArgument(4)).get());
        Mockito.when(gate.projectState(app.getApplicationId())).thenReturn(JSONObject.of("projectRevision", "9007199254740994", "generation", "8"));
        JSONObject receipt = manager.resetTracking(app.getApplicationId(), command, user);
        Assertions.assertEquals("TRACKING_RESET", receipt.getString("resolution")); Assertions.assertEquals("8", receipt.getString("generation"));
        Assertions.assertEquals(receipt, manager.resetTracking(app.getApplicationId(), command, user));
        Mockito.verify(gate, Mockito.times(1)).markChanged(app.getApplicationId());
        Assertions.assertThrows(ObjectException.class, () -> begin(ApplicationVersionOperation.Type.IMPORT, command.getString("idempotencyKey")));
    }

    @Test
    void startupOnlyMarksInterruptedRowsAndMissingSchemaFailsClosed() {
        Mockito.when(operations.markInterruptedRunning(Mockito.any(), Mockito.anyString())).thenReturn(2);
        Assertions.assertEquals(2, manager.recoverInterruptedOperations()); Mockito.verify(operations).assertSchemaAvailable();
        Mockito.verify(operations).markInterruptedRunning(Mockito.any(), Mockito.anyString()); Mockito.verifyNoInteractions(applications);
        Mockito.doThrow(new IllegalStateException("Synthetic missing table")).when(operations).assertSchemaAvailable();
        Assertions.assertThrows(ObjectException.class, () -> manager.recoverInterruptedOperations());
    }
}
