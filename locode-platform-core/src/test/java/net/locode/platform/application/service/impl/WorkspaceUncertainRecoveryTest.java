package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.Advised;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;

/** Actual isolated H2 gate/workspace transactions and races; never connects to a server. */
class WorkspaceUncertainRecoveryTest {
    private static final String PLAN_ID = "0123456789abcdef0123456789abcdef";
    private ProjectWriteGateManagerH2Test.Environment env;
    private WorkspaceSyncManagerImpl implementation;
    private OptApiInfoManager apis;

    @BeforeEach
    void setup() throws Exception {
        env = new ProjectWriteGateManagerH2Test.Environment();
        env.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
        implementation = (WorkspaceSyncManagerImpl) ((Advised) env.workspace).getTargetSource().getTarget();
        apis = Mockito.mock(OptApiInfoManager.class);
        ReflectionTestUtils.setField(implementation, "optApiInfoManager", apis);
        Mockito.when(apis.getOptApiDraft(anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            if (env.jdbc.queryForObject("select count(*) from TEST_DESIGN where OBJECT_ID=?", Integer.class, id) == 0) return null;
            OptApiDraft draft = new OptApiDraft(); draft.setOptApiId(id); draft.setApplicationId("app"); return draft;
        });
        Mockito.doAnswer(call -> {
            OptApiDraft draft = call.getArgument(0);
            env.jdbc.update("insert into TEST_DESIGN values (?,?)", draft.getOptApiId(), "isolated draft");
            return null;
        }).when(apis).createOptApiDraft(any());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.workspace.commit("app", anchor(), env.user);
        }
    }

    private WorkspaceSyncCommitCommand anchor() {
        var c = request(); c.setOperationId("anchor"); c.setTransactionId("anchor-tx"); c.setBaseRevision("0");
        var o = new WorkspaceSyncOperation(); o.setKind("metadata"); o.setNodeId("folder");
        o.setNode(JSONObject.of("id", "folder", "type", "directory", "name", "Folder", "createdAt", 1, "updatedAt", 1));
        c.setOperations(List.of(o)); return c;
    }

    private WorkspaceSyncCommitCommand request() {
        var c = new WorkspaceSyncCommitCommand(); c.setOperationId("unknown-op"); c.setTransactionId("original-tx");
        c.setClientId("test-client"); c.setExpectedGeneration("7"); c.setBaseRevision("1");
        var o = new WorkspaceSyncOperation(); o.setKind("upsert"); o.setNodeId("new-api"); o.setRemoteId("new-api");
        o.setDocType("api"); o.setPublish(false);
        o.setNode(JSONObject.of("id", "new-api", "remoteId", "new-api", "type", "file", "docType", "api",
            "name", "New API", "createdAt", 1, "updatedAt", 1));
        o.setDraft(JSONObject.of("optApiId", "new-api", "optName", "New API", "taskType", "G"));
        c.setOperations(List.of(o)); return c;
    }

    private JSONObject resolve(WorkspaceSyncCommitCommand request) {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            return env.workspace.resolveUncertainOperation("app", request.getOperationId(), JSON.toJSONString(request), env.user);
        }
    }

    private JSONObject stored() {
        return JSON.parseObject(env.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where APPLICATION_ID='app' and DOC_TYPE='workspace'", String.class));
    }

    private WorkspaceSyncCommitCommand planRequest() {
        var command = request();
        command.setOperationId("unknown-plan");
        command.setTransactionId("original-plan-tx");
        command.setBaseRevision("2");
        var operation = new WorkspaceSyncOperation();
        operation.setKind("upsert"); operation.setNodeId(PLAN_ID); operation.setRemoteId(PLAN_ID);
        operation.setDocType("plan"); operation.setPublish(false);
        operation.setExpectedNodeRevision("2"); operation.setExpectedContentRevision("2");
        operation.setNode(JSONObject.of("id", PLAN_ID, "remoteId", PLAN_ID, "type", "file", "docType", "requirement",
                "docType", "plan", "name", "Plan", "parentId", "folder", "createdAt", 1, "updatedAt", 1));
        operation.setDraft(JSONObject.of("docId", PLAN_ID, "applicationId", "app", "docType", "plan",
                "docName", "Plan", "docContent", "# proposed progress", "deleted", false));
        command.setOperations(List.of(operation));
        return command;
    }

    private void seedPlan() {
        var create = planRequest(); create.setOperationId("create-plan"); create.setTransactionId("create-plan-tx");
        create.setBaseRevision("1");
        create.getOperations().get(0).setExpectedNodeRevision(null);
        create.getOperations().get(0).setExpectedContentRevision(null);
        create.getOperations().get(0).getDraft().put("docContent", "# retained plan");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.workspace.commit("app", create, env.user);
        }
    }

    private String planBody() {
        return env.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, PLAN_ID);
    }

    private void unrelatedCommit() {
        var other = anchor(); other.setOperationId("unrelated"); other.setTransactionId("unrelated-tx");
        other.setBaseRevision("2");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.workspace.commit("app", other, env.user);
        }
    }

    private void edit(Consumer<JSONObject> mutate) {
        JSONObject state = stored(); mutate.accept(state);
        env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where APPLICATION_ID='app' and DOC_TYPE='workspace'", state.toJSONString());
    }

    @Test
    void provenAbsencePersistsDigestFenceAndDoesNotCreateTheApi() throws Exception {
        var request = request(); long revision = env.applications.getObjectById("app").getProjectRevision();
        JSONObject result = resolve(request);
        assertEquals("not-committed", result.getString("status"));
        JSONObject proof = result.getJSONObject("result");
        assertTrue(proof.getBooleanValue("fenced")); assertEquals("1", proof.getString("proofRevision"));
        assertEquals("7", proof.getString("generation")); assertEquals("original-tx", proof.getString("transactionId"));
        assertEquals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(JSON.toJSONString(request).getBytes(StandardCharsets.UTF_8))), proof.getString("requestDigest"));
        assertEquals(0, env.designCount()); assertEquals(1, stored().getJSONObject("workspaceSync").getJSONArray("resolvedOperations").size());
        assertEquals(revision + 1, env.applications.getObjectById("app").getProjectRevision());
        assertEquals(proof, env.workspace.getOperationReceipt("app", "unknown-op").getJSONObject("result"));
        assertEquals(proof, resolve(request).getJSONObject("result"));
        assertEquals(revision + 1, env.applications.getObjectById("app").getProjectRevision());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException error = assertThrows(ObjectException.class, () -> env.workspace.commit("app", request, env.user));
            assertEquals("WORKSPACE_OPERATION_FENCED", ((JSONObject) error.getObjectData()).getString("code"));
        }
        Mockito.verify(apis, Mockito.never()).createOptApiDraft(any());
    }

    @Test
    void noReceiptAloneNeverProvesFailure() {
        edit(w -> w.getJSONObject("workspaceSync").put("recentOperations", new JSONArray()));
        assertEquals("unknown", resolve(request()).getString("status")); assertNull(stored().getJSONObject("workspaceSync").get("resolvedOperations"));
    }

    @Test
    void missingWorkspaceNeverCreatesAProofDocument() {
        env.jdbc.update("delete from F_APPLICATION_DOCUMENT where DOC_TYPE='workspace'");
        assertEquals("WORKSPACE_MISSING", resolve(request()).getString("reason"));
        assertEquals(0, env.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT", Integer.class));
    }

    @Test
    void prunedHistoryUnknownEvenWhenTargetAndReceiptAbsent() {
        edit(w -> w.getJSONObject("workspaceSync").put("minRetainedRevision", "2"));
        assertEquals("HISTORY_PRUNED", resolve(request()).getString("reason"));
    }

    @Test
    void staleOrFutureServerReceiptWindowCannotProveAbsence() {
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").getJSONObject(0).put("timestamp", System.currentTimeMillis() - 8L*86400000));
        assertEquals("RECEIPT_WINDOW_UNPROVEN", resolve(request()).getString("reason"));
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").getJSONObject(0).put("timestamp", System.currentTimeMillis()+86400000));
        assertEquals("RECEIPT_WINDOW_UNPROVEN", resolve(request()).getString("reason"));
    }

    @Test
    void missingGenerationInAnchorUnknown() {
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").getJSONObject(0).getJSONObject("result").remove("generation"));
        assertEquals("RECEIPT_WINDOW_UNPROVEN", resolve(request()).getString("reason"));
    }

    @Test
    void anchorApplicationRevisionIdentityAndFingerprintMustAllMatch() {
        JSONObject original=stored();
        for(String field:List.of("applicationId","revision","operationId","transactionId")) {
            env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'",original.toJSONString());
            edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").getJSONObject(0).getJSONObject("result").put(field,""));
            assertEquals("RECEIPT_WINDOW_UNPROVEN",resolve(request()).getString("reason"),field);
        }
        env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'",original.toJSONString());
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").getJSONObject(0).put("fingerprint","missing"));
        assertEquals("RECEIPT_WINDOW_UNPROVEN",resolve(request()).getString("reason"));
    }

    @Test
    void corruptOrDuplicateStoredResolutionIsNotTrustedButStillFencesWrites() {
        resolve(request());JSONObject original=stored();
        for(String field:List.of("status","fenced","applicationId","transactionId","clientId","generation","baseRevision","proofRevision","nodeId","remoteId","docType","requestDigest","fingerprint","resolvedAt","resolvedBy")) {
            env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'",original.toJSONString());
            edit(w -> w.getJSONObject("workspaceSync").getJSONArray("resolvedOperations").getJSONObject(0).put(field,""));
            assertEquals("unknown",env.workspace.getOperationReceipt("app","unknown-op").getString("status"),field);
            assertEquals("unknown",resolve(request()).getString("status"),field);
            try(var security=Mockito.mockStatic(SecurityMetadata.class)){assertThrows(ObjectException.class,()->env.workspace.commit("app",request(),env.user));}
        }
        env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'",original.toJSONString());
        edit(w -> {var rows=w.getJSONObject("workspaceSync").getJSONArray("resolvedOperations");rows.add(rows.getJSONObject(0));});
        assertEquals("unknown",env.workspace.getOperationReceipt("app","unknown-op").getString("status"));
    }

    @Test
    void reconciliationCannotReplaceTheFencedOutcome() {
        resolve(request());JSONObject original=stored();
        try(var security=Mockito.mockStatic(SecurityMetadata.class)) {
            var input=JSONObject.of("operationId","unknown-op","clientId","other","expectedGeneration","7","baseRevision","1","items",JSONArray.of(JSONObject.of("remoteId","anything")));
            ObjectException error=assertThrows(ObjectException.class,()->env.workspace.reconcile("app",input,env.user));
            assertEquals("WORKSPACE_OPERATION_FENCED",((JSONObject)error.getObjectData()).getString("code"));
        }
        assertEquals(original,stored());
    }

    @Test
    void historyGapAndDuplicateRevisionRejected() {
        edit(w -> w.getJSONObject("workspaceSync").put("revision", "2"));
        assertEquals("HISTORY_GAP", resolve(request()).getString("reason"));
        edit(w -> {var s=w.getJSONObject("workspaceSync");var c=JSONObject.of("revision","2","operationId","other","transactionId","other-tx");s.getJSONArray("changes").add(c);s.getJSONArray("changes").add(c);});
        assertEquals("HISTORY_AMBIGUOUS", resolve(request()).getString("reason"));
    }

    @Test
    void originalOperationOrTransactionInHistoryCannotBeDeclaredUncommitted() {
        edit(w -> {var s=w.getJSONObject("workspaceSync");s.put("revision","2");s.getJSONArray("changes").add(JSONObject.of("revision","2","operationId","unknown-op","transactionId","x"));});
        assertEquals("ORIGINAL_WRITE_IN_HISTORY", resolve(request()).getString("reason"));
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("changes").getJSONObject(1).put("operationId", "other"));
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("changes").getJSONObject(1).put("transactionId", "original-tx"));
        assertEquals("ORIGINAL_WRITE_IN_HISTORY", resolve(request()).getString("reason"));
    }

    @Test
    void eachTailRevisionRequiresItsMatchingRetainedReceipt() {
        try (var security=Mockito.mockStatic(SecurityMetadata.class)) {
            var other=anchor();other.setBaseRevision("1");other.setOperationId("other");other.setTransactionId("other-tx");env.workspace.commit("app",other,env.user);
        }
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").remove(1));
        assertEquals("RECEIPT_WINDOW_UNPROVEN", resolve(request()).getString("reason"));
    }

    @Test
    void targetAnyDraftPublishedOrTombstonePreventsNegativeResolution() {
        env.jdbc.update("insert into TEST_DESIGN values ('new-api','preexisting')");
        assertEquals("TARGET_PRESENT", resolve(request()).getString("reason"));
        env.jdbc.update("delete from TEST_DESIGN");
        Mockito.when(apis.getOptApiInfo("new-api")).thenReturn(new OptApiInfo());
        assertEquals("TARGET_PRESENT", resolve(request()).getString("reason"));
        Mockito.when(apis.getOptApiInfo("new-api")).thenReturn(null);
        edit(w -> w.getJSONObject("fileTree").getJSONArray("tombstones").add(JSONObject.of("id","new-api","remoteId","new-api")));
        assertEquals("TARGET_PRESENT", resolve(request()).getString("reason"));
    }

    @Test
    void publishUpdateMultiOperationAndOtherTypesStayUnknown() {
        var c=request();c.getOperations().get(0).setPublish(true);assertEquals("SCOPE_UNSUPPORTED",resolve(c).getString("reason"));
        c=request();c.getOperations().get(0).setExpectedContentRevision("1");assertEquals("SCOPE_UNSUPPORTED",resolve(c).getString("reason"));
        c=request();c.setOperations(List.of(c.getOperations().get(0),c.getOperations().get(0)));assertEquals("SCOPE_UNSUPPORTED",resolve(c).getString("reason"));
        c=request();c.getOperations().get(0).setDocType("page");c.getOperations().get(0).getNode().put("docType","page");assertEquals("SCOPE_UNSUPPORTED",resolve(c).getString("reason"));
    }

    @Test
    void changedFrozenPayloadOrBytesCannotAdoptOriginalFence() {
        var c=request();resolve(c);c.getOperations().get(0).getDraft().put("optName","changed");
        assertEquals("REQUEST_MISMATCH",resolve(c).getString("reason"));
        try (var security=Mockito.mockStatic(SecurityMetadata.class)) {
            assertEquals("REQUEST_MISMATCH",env.workspace.resolveUncertainOperation("app","unknown-op",JSON.toJSONString(request())+" ",env.user).getString("reason"));
            assertThrows(ObjectException.class,()->env.workspace.resolveUncertainOperation("app","different",JSON.toJSONString(request()),env.user));
        }
    }

    @Test
    void generationOrPermissionFailureDoesNotModifyAnyMetadata() {
        var c=request();c.setExpectedGeneration("8");assertThrows(ObjectException.class,()->resolve(c));
        String before=stored().toJSONString();
        try (var security=Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(()->SecurityMetadata.assertAdminOrDeveloper("tenant","app","author")).thenThrow(new ObjectException(611,"denied"));
            assertThrows(ObjectException.class,()->env.workspace.resolveUncertainOperation("app","unknown-op",JSON.toJSONString(request()),env.user));
        }
        assertEquals(before,stored().toJSONString());
    }

    @Test
    void committedOriginalReturnsItsReceiptAndNeverWritesAgain() {
        String raw=JSON.toJSONString(request());
        try(var security=Mockito.mockStatic(SecurityMetadata.class)){env.workspace.commit("app",WorkspaceSyncCommitCommand.fromJson(JSON.parseObject(raw)),env.user);}
        JSONObject result=resolve(WorkspaceSyncCommitCommand.fromJson(JSON.parseObject(raw)));
        assertEquals("committed",result.getString("status"));assertNotNull(result.getString("requestDigest"));assertEquals(1,env.designCount());
        Mockito.verify(apis,Mockito.times(1)).createOptApiDraft(any());
    }

    @Test
    void negativeFenceSurvivesOrdinaryReceiptEviction() {
        resolve(request());edit(w -> w.getJSONObject("workspaceSync").put("recentOperations",new JSONArray()));
        assertEquals("not-committed",env.workspace.getOperationReceipt("app","unknown-op").getString("status"));
        try(var security=Mockito.mockStatic(SecurityMetadata.class)){assertThrows(ObjectException.class,()->env.workspace.commit("app",request(),env.user));}
    }

    @Test
    void manuallyUpdatedPlanCanCloseOnlyItsOldOperationWithoutChangingCurrentContent() {
        seedPlan();
        var manual = planRequest(); manual.setOperationId("manual-save"); manual.setTransactionId("manual-save-tx");
        manual.getOperations().get(0).getDraft().put("docContent", "# current human edit");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) { env.workspace.commit("app", manual, env.user); }
        JSONObject manifest = stored().getJSONObject("fileTree");
        long revision = env.applications.getObjectById("app").getProjectRevision();
        JSONObject proof = resolve(planRequest()).getJSONObject("result");
        assertEquals("not-committed", proof.getString("status"));
        assertEquals("plan", proof.getString("docType"));
        assertFalse(proof.containsKey("expectedNodeRevision")); assertFalse(proof.containsKey("expectedContentRevision"));
        assertEquals("# current human edit", planBody()); assertEquals(manifest, stored().getJSONObject("fileTree"));
        assertEquals("3", stored().getJSONObject("workspaceSync").getString("revision"));
        assertEquals(revision + 1, env.applications.getObjectById("app").getProjectRevision());
        assertEquals(proof, env.workspace.getOperationReceipt("app", "unknown-plan").getJSONObject("result"));
        assertEquals(proof, resolve(planRequest()).getJSONObject("result"));
        assertEquals(revision + 1, env.applications.getObjectById("app").getProjectRevision());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException error = assertThrows(ObjectException.class, () -> env.workspace.commit("app", planRequest(), env.user));
            assertEquals("WORKSPACE_OPERATION_FENCED", ((JSONObject) error.getObjectData()).getString("code"));
        }
        edit(w -> w.getJSONObject("workspaceSync").put("recentOperations", new JSONArray()));
        assertEquals("not-committed", env.workspace.getOperationReceipt("app", "unknown-plan").getString("status"));
    }

    @Test
    void planRecoveryOnlyAcceptsOneUnpublishedFrozenPlanWithMatchingApplicationAndIds() throws Exception {
        List<Consumer<WorkspaceSyncCommitCommand>> changes = List.of(
                c -> { c.getOperations().get(0).setKind("delete"); c.getOperations().get(0).setNode(null); },
                c -> { c.getOperations().get(0).setExpectedNodeRevision(null); c.getOperations().get(0).setExpectedContentRevision(null); },
                c -> { c.getOperations().get(0).setDocType("requirement"); c.getOperations().get(0).getNode().put("docType", "requirement"); },
                c -> c.getOperations().get(0).getDraft().put("docType", "requirement"),
                c -> c.getOperations().get(0).getDraft().put("applicationId", "other"),
                c -> c.getOperations().get(0).getDraft().put("docId", "different"),
                c -> c.setOperations(List.of(c.getOperations().get(0), c.getOperations().get(0))));
        for (var change : changes) {
            setup(); seedPlan(); var command = planRequest(); change.accept(command);
            JSONObject before = stored();
            assertEquals("SCOPE_UNSUPPORTED", resolve(command).getString("reason"));
            assertEquals(before, stored()); assertEquals("# retained plan", planBody());
        }
        setup(); seedPlan(); var publishing = planRequest(); publishing.getOperations().get(0).setPublish(true);
        JSONObject before = stored();
        assertThrows(ObjectException.class, () -> resolve(publishing)); assertEquals(before, stored());
    }

    @Test
    void planRecoveryDoesNotUseContinuousChangesWithoutEveryRetainedReceipt() throws Exception {
        for (int missing : List.of(1, 2)) {
            setup(); seedPlan(); unrelatedCommit();
            edit(w -> w.getJSONObject("workspaceSync").getJSONArray("recentOperations").remove(missing));
            assertFalse(env.workspace.getChanges("app", "2").getBooleanValue("resetRequired"));
            assertEquals("RECEIPT_WINDOW_UNPROVEN", resolve(planRequest()).getString("reason"));
            assertNull(stored().getJSONObject("workspaceSync").get("resolvedOperations"));
        }
    }

    @Test
    void committedPlanReceiptTakesPriorityOverNowAdvancedTargetVersions() {
        seedPlan(); var command = planRequest();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) { env.workspace.commit("app", command, env.user); }
        JSONObject before = stored();
        assertEquals("committed", resolve(command).getString("status"));
        assertEquals(before, stored()); assertEquals("# proposed progress", planBody());
        command.getOperations().get(0).getDraft().put("docContent", "# changed frozen request");
        assertEquals("REQUEST_MISMATCH", resolve(command).getString("reason"));
    }

    @Test
    void planFenceRequiresPlanProofAndTheSameOriginalRequestBytes() {
        seedPlan(); resolve(planRequest());
        JSONObject original = stored();
        edit(w -> w.getJSONObject("workspaceSync").getJSONArray("resolvedOperations").getJSONObject(0).put("docType", "requirement"));
        assertEquals("unknown", env.workspace.getOperationReceipt("app", "unknown-plan").getString("status"));
        assertEquals("REQUEST_MISMATCH", resolve(planRequest()).getString("reason"));
        env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'", original.toJSONString());
        var command = planRequest(); command.getOperations().get(0).getDraft().put("docContent", "different");
        assertEquals("REQUEST_MISMATCH", resolve(command).getString("reason"));
    }

    @Test
    void planFenceWriteFailureRollsBackOnlyTheAttemptedFenceAndCounter() {
        seedPlan(); JSONObject before = stored();
        var documents = (ApplicationDocumentManager) ReflectionTestUtils.getField(implementation, "applicationDocumentManager");
        var failing = Mockito.mock(ApplicationDocumentManager.class, org.mockito.AdditionalAnswers.delegatesTo(documents));
        ReflectionTestUtils.setField(implementation, "applicationDocumentManager", failing);
        Mockito.doAnswer(call -> {
            documents.updateLockedDocument(call.getArgument(0), call.getArgument(1), call.getArgument(2), call.getArgument(3));
            throw new IllegalStateException("synthetic fence response failure");
        }).when(failing).updateLockedDocument(any(), anyString(), anyString(), any());
        long revision = env.applications.getObjectById("app").getProjectRevision();
        assertThrows(IllegalStateException.class, () -> resolve(planRequest()));
        assertEquals(before, stored()); assertEquals("# retained plan", planBody());
        assertEquals(revision, env.applications.getObjectById("app").getProjectRevision());
    }

    @Test void planResolverWaitsForOriginalCommit() throws Exception { planRace(false); }
    @Test void planResolverWaitsForOriginalRollbackAndFencesLateCommit() throws Exception { planRace(true); }

    private void planRace(boolean rollback) throws Exception {
        seedPlan();
        var documents = (ApplicationDocumentManager) ReflectionTestUtils.getField(implementation, "applicationDocumentManager");
        var blocking = Mockito.mock(ApplicationDocumentManager.class, org.mockito.AdditionalAnswers.delegatesTo(documents));
        ReflectionTestUtils.setField(implementation, "applicationDocumentManager", blocking);
        CountDownLatch entered = new CountDownLatch(1), release = new CountDownLatch(1);
        Mockito.doAnswer(call -> {
            ApplicationDocument result = documents.saveWorkspaceDocument(call.getArgument(0), call.getArgument(1));
            entered.countDown();
            if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("timeout");
            if (rollback) throw new IllegalStateException("synthetic original rollback");
            return result;
        }).when(blocking).saveWorkspaceDocument(any(), anyString());
        var pool = Executors.newFixedThreadPool(2);
        try {
            var writer = pool.submit(() -> { try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                return env.workspace.commit("app", planRequest(), env.user);
            }});
            assertTrue(entered.await(5, TimeUnit.SECONDS)); var resolver = pool.submit(() -> resolve(planRequest()));
            assertThrows(TimeoutException.class, () -> resolver.get(150, TimeUnit.MILLISECONDS)); release.countDown();
            if (rollback) assertThrows(java.util.concurrent.ExecutionException.class, () -> writer.get(5, TimeUnit.SECONDS));
            else writer.get(5, TimeUnit.SECONDS);
            assertEquals(rollback ? "not-committed" : "committed", resolver.get(5, TimeUnit.SECONDS).getString("status"));
            assertEquals(rollback ? "# retained plan" : "# proposed progress", planBody());
            if (rollback) { try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                assertThrows(ObjectException.class, () -> env.workspace.commit("app", planRequest(), env.user));
            }}
        } finally { release.countDown(); pool.shutdownNow(); }
    }

    @Test
    void resolutionWriteFailureRollsBackFenceAndCounters() {
        var documents=(net.locode.platform.application.service.ApplicationDocumentManager)ReflectionTestUtils.getField(implementation,"applicationDocumentManager");
        var failing=Mockito.mock(net.locode.platform.application.service.ApplicationDocumentManager.class,
            org.mockito.AdditionalAnswers.delegatesTo(documents));
        ReflectionTestUtils.setField(implementation,"applicationDocumentManager",failing);
        Mockito.doAnswer(call->{documents.updateLockedDocument(call.getArgument(0),call.getArgument(1),call.getArgument(2),call.getArgument(3));throw new IllegalStateException("synthetic post-write failure");}).when(failing).updateLockedDocument(any(),anyString(),anyString(),any());
        long revision=env.applications.getObjectById("app").getProjectRevision();
        assertThrows(IllegalStateException.class,()->resolve(request()));assertNull(stored().getJSONObject("workspaceSync").get("resolvedOperations"));
        assertEquals(revision,env.applications.getObjectById("app").getProjectRevision());assertEquals(0,env.designCount());
    }

    @Test void resolverWaitsForOriginalCommitThenObservesCommitted() throws Exception { race(false); }
    @Test void resolverWaitsForOriginalRollbackThenFencesLateRetry() throws Exception { race(true); }

    private void race(boolean rollback) throws Exception {
        CountDownLatch entered=new CountDownLatch(1),release=new CountDownLatch(1);var pool=Executors.newFixedThreadPool(2);
        Mockito.doAnswer(call->{OptApiDraft draft=call.getArgument(0);env.jdbc.update("insert into TEST_DESIGN values (?,?)",draft.getOptApiId(),"draft");entered.countDown();if(!release.await(5,TimeUnit.SECONDS))throw new IllegalStateException("timeout");if(rollback)throw new IllegalStateException("synthetic rollback");return null;}).when(apis).createOptApiDraft(any());
        try {
            var writer=pool.submit(()->{try(var security=Mockito.mockStatic(SecurityMetadata.class)){return env.workspace.commit("app",request(),env.user);}});
            assertTrue(entered.await(5,TimeUnit.SECONDS));var resolver=pool.submit(()->resolve(request()));
            assertThrows(TimeoutException.class,()->resolver.get(150,TimeUnit.MILLISECONDS));release.countDown();
            if(rollback)assertThrows(java.util.concurrent.ExecutionException.class,()->writer.get(5,TimeUnit.SECONDS));else writer.get(5,TimeUnit.SECONDS);
            assertEquals(rollback?"not-committed":"committed",resolver.get(5,TimeUnit.SECONDS).getString("status"));
            assertEquals(rollback?0:1,env.designCount());
            if(rollback){try(var security=Mockito.mockStatic(SecurityMetadata.class)){assertThrows(ObjectException.class,()->env.workspace.commit("app",request(),env.user));}}
        } finally {release.countDown();pool.shutdownNow();}
    }
}
