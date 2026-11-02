package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.ProjectImportApplyManager;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportPlanManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 原始ZIP持久化及提交后恢复路径为真实实现，领域原子性由ApplyH2独立验证。 */
class ProjectImportManagerTest {
    @TempDir Path directory;
    private ProjectImportManagerImpl manager;
    private ProjectVersionArtifactManagerImpl artifacts;
    private ProjectImportPlanManager plans;
    private ProjectImportApplyManager apply;
    private ApplicationVersionOperationManager operations;
    private FrozenPlan plan;
    private UserInfo user;
    private boolean receiptFailure;
    private final Map<String, ApplicationVersionOperation> journal = new LinkedHashMap<>();

    @BeforeEach
    void setup() throws Exception {
        ProjectArchivePackage archive = ProjectArchiveIO.readDirectory(Path.of(getClass().getClassLoader().getResource("project-version-v2/full-package").toURI()));
        plan = new FrozenPlan(null, "ZYXWVUTSRQPONMLKJIHGFE", 7L, 2L, archive, List.of(), new ProjectImportBindingIndex(List.of()), List.of(), null, null, List.of());
        user = new UserInfo(); user.setUserCode("developer");
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
        config.setRepoDir(directory.toString()); properties.setApp(config); artifacts = new ProjectVersionArtifactManagerImpl(properties);
        plans = Mockito.mock(ProjectImportPlanManager.class); apply = Mockito.mock(ProjectImportApplyManager.class); operations = Mockito.mock(ApplicationVersionOperationManager.class);
        manager = new ProjectImportManagerImpl(); ReflectionTestUtils.setField(manager, "plans", plans); ReflectionTestUtils.setField(manager, "applyManager", apply);
        ReflectionTestUtils.setField(manager, "operations", operations); ReflectionTestUtils.setField(manager, "artifacts", artifacts);
        Mockito.when(plans.getFrozenPlan(Mockito.eq("B"), Mockito.anyString(), Mockito.eq(plan.digest()), Mockito.same(user))).thenReturn(plan);
        Mockito.when(operations.getInternalByIdempotency(Mockito.eq("B"), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> journal.get(call.getArgument(1)));
        Mockito.when(operations.begin(Mockito.eq("B"), Mockito.eq(ApplicationVersionOperation.Type.IMPORT), Mockito.anyString(), Mockito.anyString(), Mockito.eq("7"), Mockito.eq("2"), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            ApplicationVersionOperation op = new ApplicationVersionOperation(); op.setOperationId("0000000000000000000001"); op.setProjectIdentity(plan.expectedProjectIdentity());
            op.setExpectedRevision(7L); op.setExpectedGeneration(2L); op.setOperationType("IMPORT"); op.setOperationState("RUNNING"); op.setOperationPhase("PREPARED");
            op.setRequestFingerprint(call.getArgument(3)); op.setIdempotencyKey(call.getArgument(2)); op.setFrozenInputJson(call.getArgument(6)); op.setCheckpointJson(new JSONObject());
            journal.put(op.getIdempotencyKey(), op); return new OperationBeginResult(op, true);
        });
        Mockito.when(operations.getInternal(Mockito.eq("B"), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> operation());
        Mockito.when(operations.getOperation(Mockito.eq("B"), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> JSONObject.of("state", operation().getOperationState(), "phase", operation().getOperationPhase(), "result", operation().getResultJson()));
        Mockito.when(operations.recordPhase(Mockito.eq("B"), Mockito.anyString(), Mockito.eq(ApplicationVersionOperation.Phase.PREPARED), Mockito.eq(ApplicationVersionOperation.Phase.ARTIFACT_READY), Mockito.any(), Mockito.anyString(), Mockito.isNull(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> {
            ApplicationVersionOperation op = operation(); op.setOperationPhase("ARTIFACT_READY"); op.setArtifactKey(call.getArgument(5)); op.setContentDigest(call.getArgument(7)); return op;
        });
        Mockito.when(apply.apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            FrozenPlan durable = call.getArgument(1); Assertions.assertEquals(plan.digest(), durable.digest()); Assertions.assertEquals(operation().getOperationId(), durable.operationId());
            Assertions.assertArrayEquals(plan.archive().files().get(".locode/workspace.json"), durable.archive().files().get(".locode/workspace.json"));
            operation().setOperationPhase("DB_APPLIED"); operation().getCheckpointJson().put("dbApplied", true);
            JSONObject result = JSONObject.of("appliedRevision", "8", "appliedGeneration", "3", "generation", "3", "counts", JSONObject.of("CREATE", 1));
            operation().setResultJson(result); return result;
        });
        Mockito.when(operations.markSucceeded(Mockito.eq("B"), Mockito.anyString(), Mockito.eq(ApplicationVersionOperation.Phase.DB_APPLIED), Mockito.any(), Mockito.same(user))).thenAnswer(call -> {
            if (receiptFailure) throw new IllegalStateException("simulated final receipt failure");
            operation().setOperationState("SUCCEEDED"); operation().setOperationPhase("COMPLETED"); return operation();
        });
        Mockito.when(operations.markFailed(Mockito.eq("B"), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> { operation().setOperationState("FAILED"); return operation(); });
        Mockito.when(operations.markNeedsReview(Mockito.eq("B"), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenAnswer(call -> { operation().setOperationState("NEEDS_REVIEW"); return operation(); });
        Mockito.when(operations.retry(Mockito.eq("B"), Mockito.anyString(), Mockito.any(), Mockito.same(user))).thenAnswer(call -> { operation().setOperationState("RUNNING"); return operation(); });
    }

    @Test
    void executePersistsOriginalArchiveAndDuplicateKeySurvivesPlanExpiryWithoutSecondApply() throws Exception {
        JSONObject command = command(); Assertions.assertEquals("SUCCEEDED", manager.execute("B", command, user).getString("state"));
        Mockito.when(plans.getFrozenPlan(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenThrow(new ObjectException(400, "expired"));
        Assertions.assertEquals("SUCCEEDED", manager.execute("B", command, user).getString("state"));
        Mockito.verify(apply, Mockito.times(1)).apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user));
        Mockito.verify(plans, Mockito.times(1)).getFrozenPlan(Mockito.eq("B"), Mockito.anyString(), Mockito.anyString(), Mockito.same(user));
    }

    @Test
    void retryCommittedImportOnlyCompletesReceiptAfterPlanAndArtifactAreUnavailable() throws Exception {
        receiptFailure = true; JSONObject result = manager.execute("B", command(), user);
        Assertions.assertEquals("DB_APPLIED", result.getString("phase")); Assertions.assertEquals("NEEDS_REVIEW", result.getString("state"));
        try (var paths = Files.walk(directory)) { for (Path path : paths.filter(value -> value.toString().endsWith(".zip")).toList()) Files.delete(path); }
        receiptFailure = false; Assertions.assertEquals("SUCCEEDED", manager.retry("B", operation().getOperationId(), user).getString("state"));
        Mockito.verify(apply, Mockito.times(1)).apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user));
        Mockito.verify(plans, Mockito.times(1)).getFrozenPlan(Mockito.eq("B"), Mockito.anyString(), Mockito.anyString(), Mockito.same(user));
    }

    @Test
    void rolledBackApplyRetriesOriginalFrozenPackageWithoutGeneratingAnotherPlan() throws Exception {
        Mockito.when(apply.apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user))).thenThrow(new IllegalStateException("rolled back"));
        Assertions.assertEquals("FAILED", manager.execute("B", command(), user).getString("state"));
        Assertions.assertEquals("ARTIFACT_READY", operation().getOperationPhase());
        Mockito.doAnswer(call -> {
            FrozenPlan durable = call.getArgument(1); Assertions.assertEquals(plan.digest(), durable.digest());
            operation().setOperationPhase("DB_APPLIED"); operation().getCheckpointJson().put("dbApplied", true); operation().setResultJson(JSONObject.of("appliedRevision", "8", "generation", "3")); return operation().getResultJson();
        }).when(apply).apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user));
        Assertions.assertEquals("SUCCEEDED", manager.retry("B", operation().getOperationId(), user).getString("state"));
        Mockito.verify(plans, Mockito.times(1)).getFrozenPlan(Mockito.eq("B"), Mockito.anyString(), Mockito.anyString(), Mockito.same(user));
    }

    @Test
    void corruptedDurablePackageDoesNotReactivateFailedOperation() throws Exception {
        Mockito.when(apply.apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user))).thenThrow(new IllegalStateException("rolled back"));
        manager.execute("B", command(), user);
        try (var paths = Files.walk(directory)) { Files.write(paths.filter(value -> value.toString().endsWith(".zip")).findFirst().orElseThrow(), new byte[] {1, 2, 3}); }
        Assertions.assertThrows(Exception.class, () -> manager.retry("B", operation().getOperationId(), user));
        Assertions.assertEquals("FAILED", operation().getOperationState()); Mockito.verify(operations, Mockito.never()).retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any());
    }

    @Test
    void sameKeyChangedCommandAndNumericGenerationAreRejectedBeforeWrites() throws Exception {
        JSONObject original = command(); manager.execute("B", original, user); JSONObject altered = command(); altered.put("expectedRevision", "8");
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("B", altered, user));
        JSONObject numeric = command(); numeric.put("expectedGeneration", 2); Assertions.assertThrows(ObjectException.class, () -> manager.execute("B", numeric, user));
        Mockito.verify(apply, Mockito.times(1)).apply(Mockito.eq("B"), Mockito.any(), Mockito.same(user));
    }

    @Test
    void runningAndPreparedOperationsRequireReviewRatherThanResampling() throws Exception {
        receiptFailure = true; manager.execute("B", command(), user); operation().setOperationPhase("PREPARED");
        Assertions.assertThrows(ObjectException.class, () -> manager.retry("B", operation().getOperationId(), user));
        operation().setOperationPhase("ARTIFACT_READY"); operation().setOperationState("RUNNING");
        Assertions.assertThrows(ObjectException.class, () -> manager.retry("B", operation().getOperationId(), user));
        Mockito.verify(operations, Mockito.never()).retry(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any());
    }

    private JSONObject command() { return JSONObject.of("planId", "0000000000000000000009", "fingerprint", plan.digest(), "idempotencyKey", "import-module", "expectedRevision", "7", "expectedGeneration", "2"); }
    private ApplicationVersionOperation operation() { return journal.values().iterator().next(); }
}
