package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;

class ProjectGitSyncManagerTest {
    private ProjectGitSyncManagerImpl manager;
    private ApplicationVersionOperationManagerImpl journal;
    private ApplicationInfoDao applications;
    private GitRepoManager repositories;
    private ApplicationInfo app;
    private UserInfo user;
    private MockedStatic<SecurityMetadata> security;
    private final Map<String, ApplicationVersionOperation> stored = new HashMap<>();
    private JSONArray rows;

    @BeforeEach void setup() throws Exception {
        manager = new ProjectGitSyncManagerImpl(); journal = new ApplicationVersionOperationManagerImpl();
        applications = Mockito.mock(ApplicationInfoDao.class); repositories = Mockito.mock(GitRepoManager.class);
        ApplicationVersionOperationDao dao = Mockito.mock(ApplicationVersionOperationDao.class);
        app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV");
        app.setAppStatus("T"); app.setProjectRevision(3L); app.setGeneration(2L); app.setGitConfigRevision(1L);
        JSONObject config = GitConfigValidator.readStored(null, app.getProjectIdentity());
        config.put("enabled", true); config.put("repositoryUrl", "https://example.test/project.git"); app.setGitConfig(config);
        user = new UserInfo(); user.setUserCode("developer"); security = Mockito.mockStatic(SecurityMetadata.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "repositories", repositories);
        ReflectionTestUtils.setField(manager, "operations", journal); ReflectionTestUtils.setField(journal, "applicationInfoDao", applications); ReflectionTestUtils.setField(journal, "operationDao", dao);
        Mockito.when(applications.getObjectById("app")).thenReturn(app); Mockito.when(applications.getApplicationForUpdate("app")).thenReturn(app);
        Mockito.when(repositories.repositoryKey(app)).thenReturn("a".repeat(64));
        Mockito.when(repositories.withRepositoryLock(Mockito.eq(app), Mockito.any())).thenAnswer(call -> ((Callable<?>)call.getArgument(1)).call());
        rows = JSONArray.of(row("refs/heads/development", "PUSH"), row("refs/heads/release", "FETCH"));
        Mockito.when(repositories.previewSync(app)).thenAnswer(call -> JSONObject.of("rows", JSON.parseArray(rows.toJSONString(JSONWriter.Feature.WriteMapNullValue))));
        Mockito.when(repositories.synchronizeRef(Mockito.eq(app), Mockito.any())).thenAnswer(call -> call.getArgument(1));
        Mockito.when(dao.findByKey(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyBoolean())).thenAnswer(call -> stored.values().stream()
                .filter(value -> call.getArgument(2).equals(value.getIdempotencyKey())).findFirst().map(ProjectGitSyncManagerTest::copy).orElse(null));
        Mockito.when(dao.insertIntent(Mockito.any())).thenAnswer(call -> { ApplicationVersionOperation op = copy(call.getArgument(0)); stored.put(op.getOperationId(), op); return 1; });
        Mockito.when(dao.getObjectById(Mockito.anyString())).thenAnswer(call -> copy(stored.get(call.getArgument(0))));
        Mockito.when(dao.findForUpdate(Mockito.anyString())).thenAnswer(call -> copy(stored.get(call.getArgument(0))));
        Mockito.when(dao.compareAndSet(Mockito.any(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
            ApplicationVersionOperation op = call.getArgument(0), before = stored.get(op.getOperationId());
            if (!before.getOperationState().equals(call.getArgument(1)) || !before.getOperationPhase().equals(call.getArgument(2))) return 0;
            stored.put(op.getOperationId(), copy(op)); return 1;
        });
    }
    @AfterEach void cleanup() { security.close(); }
    private static ApplicationVersionOperation copy(ApplicationVersionOperation source) {
        if (source == null) return null;
        ApplicationVersionOperation target = new ApplicationVersionOperation(); org.springframework.beans.BeanUtils.copyProperties(source, target);
        target.setFrozenInputJson(clone(source.getFrozenInputJson())); target.setCheckpointJson(clone(source.getCheckpointJson())); target.setResultJson(clone(source.getResultJson())); return target;
    }
    private static JSONObject clone(JSONObject value) { return value == null ? null : JSON.parseObject(value.toJSONString(JSONWriter.Feature.WriteMapNullValue)); }
    private static JSONObject row(String ref, String action) { return JSONObject.of("ref", ref, "kind", "BRANCH", "action", action,
            "localObjectId", "b".repeat(40), "remoteObjectId", "c".repeat(40), "desiredObjectId", ("FETCH".equals(action) ? "c" : "b").repeat(40)); }
    private JSONObject command(JSONObject plan, String key) {
        JSONObject command = new JSONObject(); for (String field : List.of("planId", "fingerprint", "expectedRevision", "expectedGeneration", "configRevision")) command.put(field, plan.get(field));
        command.put("idempotencyKey", key); return command;
    }
    @Test void successfulRefsAreJournaledAndRedeliveryNeverRepeatsIo() throws Exception {
        JSONObject command = command(manager.plan("app", new JSONObject(), user), "sync-once");
        JSONObject result = manager.execute("app", command, user);
        Assertions.assertEquals("SUCCEEDED", result.getString("state")); Assertions.assertFalse(result.getBooleanValue("dbApplied"));
        Assertions.assertEquals(2, result.getJSONObject("result").getJSONObject("synchronizedRefs").size());
        Assertions.assertEquals(result, manager.execute("app", command, user));
        Mockito.verify(repositories, Mockito.times(2)).synchronizeRef(Mockito.eq(app), Mockito.any());
        Assertions.assertEquals(3L, app.getProjectRevision()); Assertions.assertEquals(2L, app.getGeneration());
    }
    @Test void conflictsRequireExplicitSkipAndSkippedRefsNeverExecute() throws Exception {
        rows.getJSONObject(1).put("action", "CONFLICT");
        JSONObject blocked = manager.plan("app", new JSONObject(), user);
        Assertions.assertFalse(blocked.getBooleanValue("canExecute"));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("app", command(blocked,"blocked"), user));
        JSONObject plan = manager.plan("app", JSONObject.of("skippedRefs", JSONArray.of("refs/heads/release")), user);
        JSONObject result = manager.execute("app", command(plan,"skip"), user);
        Assertions.assertEquals("SYNCED_WITH_SKIPS", result.getString("syncStatus"));
        Assertions.assertEquals(JSONArray.of("refs/heads/release"), result.getJSONObject("result").getJSONArray("skippedRefs"));
        Mockito.verify(repositories, Mockito.times(1)).synchronizeRef(Mockito.eq(app), Mockito.argThat(row -> row != null && "refs/heads/development".equals(row.getString("ref"))));
    }
    @Test void interruptedRefContinuesOriginalIntentWithoutRepeatingCompletedRef() throws Exception {
        Mockito.when(repositories.synchronizeRef(Mockito.eq(app), Mockito.argThat(row -> row != null && "refs/heads/release".equals(row.getString("ref")))))
                .thenThrow(new IOException("disconnected"));
        JSONObject result = manager.execute("app", command(manager.plan("app", new JSONObject(), user),"partial"), user);
        Assertions.assertEquals("NEEDS_REVIEW", result.getString("state")); Assertions.assertTrue(result.getBooleanValue("canAbandonManualSync"));
        Mockito.when(repositories.synchronizeRef(Mockito.eq(app), Mockito.argThat(row -> row != null && "refs/heads/release".equals(row.getString("ref")))))
                .thenAnswer(call -> call.getArgument(1));
        JSONObject retried = manager.retry("app", result.getString("operationId"), user);
        Assertions.assertEquals("SUCCEEDED", retried.getString("state"));
        Mockito.verify(repositories, Mockito.times(1)).synchronizeRef(Mockito.eq(app), Mockito.argThat(row -> row != null && "refs/heads/development".equals(row.getString("ref"))));
    }
    @Test void explicitStopPreservesPartialEvidenceAndBlocksRetries() throws Exception {
        Mockito.when(repositories.synchronizeRef(Mockito.eq(app), Mockito.argThat(row -> row != null && "refs/heads/release".equals(row.getString("ref")))))
                .thenThrow(new IOException("unknown"));
        JSONObject failed = manager.execute("app", command(manager.plan("app", new JSONObject(), user),"stop"), user);
        JSONObject stopped = journal.abandonManualGitSync("app", failed.getString("operationId"), JSONObject.of("expectedState", "NEEDS_REVIEW", "expectedPhase", "PREPARED", "confirmStopSync", true), user);
        Assertions.assertEquals("ABANDONED", stopped.getString("state"));
        Assertions.assertEquals(1, stopped.getJSONObject("checkpoint").getJSONObject("synchronizedRefs").size());
        Assertions.assertTrue(stopped.getJSONObject("checkpoint").getBooleanValue("manualSyncAbandoned"));
        Assertions.assertEquals(stopped, manager.retry("app", failed.getString("operationId"), user));
        Mockito.verify(repositories, Mockito.times(2)).synchronizeRef(Mockito.eq(app), Mockito.any());
    }
    @Test void changedConfigurationAndCrossUserPlansRejectBeforeWrites() throws Exception {
        JSONObject command = command(manager.plan("app", new JSONObject(), user),"frozen");
        app.setGitConfigRevision(2L);
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("app", command, user));
        app.setGitConfigRevision(1L); UserInfo other = new UserInfo(); other.setUserCode("other");
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("app", command, other));
        Mockito.verify(repositories, Mockito.never()).synchronizeRef(Mockito.any(), Mockito.any());
    }
    @Test void finalVerificationDoesNotClaimSuccessAfterCompletedRefDrifts() throws Exception {
        Mockito.when(repositories.verifySynchronizedRef(Mockito.eq(app), Mockito.any())).thenThrow(new IOException("ref advanced"));
        JSONObject result = manager.execute("app", command(manager.plan("app", new JSONObject(), user), "drift"), user);
        Assertions.assertEquals("NEEDS_REVIEW", result.getString("state"));
        Assertions.assertEquals(2, result.getJSONObject("checkpoint").getJSONObject("synchronizedRefs").size());
        Assertions.assertFalse(result.getJSONObject("checkpoint").getBooleanValue("remoteVerified"));
        Mockito.when(repositories.verifySynchronizedRef(Mockito.eq(app), Mockito.any())).thenAnswer(call -> call.getArgument(1));
        Assertions.assertEquals("SUCCEEDED", manager.retry("app", result.getString("operationId"), user).getString("state"));
        Mockito.verify(repositories, Mockito.times(2)).synchronizeRef(Mockito.eq(app), Mockito.any());
    }
    @Test void committedSuccessWithLostResponseIsRecoveredWithoutDowngradingOrRepeatingGit() throws Exception {
        ApplicationVersionOperationManagerImpl spy = Mockito.spy(journal);
        ReflectionTestUtils.setField(manager, "operations", spy);
        Mockito.doAnswer(call -> { call.callRealMethod(); throw new IllegalStateException("response lost after commit"); })
                .when(spy).markSucceeded(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any());
        JSONObject result = manager.execute("app", command(manager.plan("app", new JSONObject(), user), "lost-receipt"), user);
        Assertions.assertEquals("SUCCEEDED", result.getString("state"));
        Mockito.verify(spy, Mockito.never()).markNeedsReview(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        Mockito.verify(repositories, Mockito.times(2)).synchronizeRef(Mockito.eq(app), Mockito.any());
    }
    @Test void largeEvidenceIsRejectedBeforeAnyRefUpdateAndCanBeSplitWithSkips() throws Exception {
        rows.clear(); JSONArray skips = new JSONArray();
        for (int i = 0; i < 800; i++) {
            String ref = "refs/tags/V" + "x".repeat(150) + i;
            rows.add(row(ref, "PUSH")); if (i >= 20) skips.add(ref);
        }
        JSONObject oversized = manager.plan("app", new JSONObject(), user);
        Assertions.assertFalse(oversized.getBooleanValue("canExecute"));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("app", command(oversized, "large"), user));
        JSONObject smaller = manager.plan("app", JSONObject.of("skippedRefs", skips), user);
        Assertions.assertTrue(smaller.getBooleanValue("canExecute"));
        Assertions.assertEquals("SUCCEEDED", manager.execute("app", command(smaller, "small"), user).getString("state"));
        Mockito.verify(repositories, Mockito.times(20)).synchronizeRef(Mockito.eq(app), Mockito.any());
    }
    @Test void disabledRemoteAndUnknownSkipRejectWithoutSyncIo() {
        Assertions.assertThrows(ObjectException.class, () -> manager.plan("app", JSONObject.of("skippedRefs", JSONArray.of("refs/heads/unknown")), user));
        app.getGitConfig().put("enabled", false);
        Assertions.assertThrows(ObjectException.class, () -> manager.plan("app", new JSONObject(), user));
    }
}
