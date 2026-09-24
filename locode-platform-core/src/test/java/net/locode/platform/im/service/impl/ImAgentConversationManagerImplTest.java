package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.im.dao.ImAgentConversationDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.mockito.MockedStatic;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.Map;

class ImAgentConversationManagerImplTest {
    private final ImAgentConversationDao dao = Mockito.mock(ImAgentConversationDao.class);
    private final ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
    private final ImAgentConversationManagerImpl manager = new ImAgentConversationManagerImpl();
    private final Map<String, JSONObject> records = new HashMap<>();
    private final JSONArray parts = new JSONArray();

    ImAgentConversationManagerImplTest() {
        ReflectionTestUtils.setField(manager, "conversationDao", dao);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", apps);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        Mockito.when(apps.getObjectById("app")).thenReturn(app);
        Mockito.when(dao.metadata(Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> records.get(call.getArgument(0) + ":" + call.getArgument(1)));
        Mockito.when(dao.list(Mockito.anyString(), Mockito.anyString())).thenReturn(new JSONArray());
        Mockito.when(dao.parts("session", "A")).thenReturn(parts);
        Mockito.doAnswer(call -> { records.put(call.getArgument(0) + ":" + call.getArgument(2),
            JSONObject.of("content", call.getArgument(4))); return null; })
            .when(dao).insert(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.isNull());
        Mockito.doAnswer(call -> { parts.clear(); return null; }).when(dao).clearParts("session", "A");
        Mockito.doAnswer(call -> { parts.add(JSONObject.of("content", call.getArgument(4), "extraParams",
            JSONObject.of("revision", call.getArgument(2), "index", call.getArgument(3)).toJSONString())); return null; })
            .when(dao).insertPart(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyInt(), Mockito.anyString());
    }

    private JSONObject state(String content) {
        return JSONObject.of("session", JSONObject.of("id", "session", "userId", "spoofed", "title", "test"),
            "messages", JSONArray.of(JSONObject.of("id", "m", "role", "user", "content", content)));
    }

    @Test void newConversationDoesNotCountOrLimitHistoricalSessions() {
        JSONArray history = new JSONArray();
        for (int index = 0; index < 105; index++) history.add(JSONObject.of("msgId", "old" + index));
        Mockito.when(dao.list(Mockito.anyString(), Mockito.anyString())).thenReturn(history);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject saved = manager.save("session", "app", null, state("new"), "A");
            Assertions.assertNotNull(saved.getString("revision"));
            Assertions.assertEquals("new", manager.get("session", "A").getJSONObject("state")
                .getJSONArray("messages").getJSONObject(0).getString("content"));
            Mockito.verify(dao, Mockito.never()).list(Mockito.anyString(), Mockito.anyString());
        }
    }

    @Test void paginationValidatesBoundsAndProjectsOnlyMetadata() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject row = JSONObject.of("msgId", "s1", "sendTime", new java.util.Date(1000),
                "content", JSONObject.of("title", "title", "revision", "r").toJSONString());
            Mockito.when(dao.listPage(Mockito.anyString(), Mockito.eq("A"), Mockito.eq(21), Mockito.eq(1000L), Mockito.eq("s2")))
                .thenReturn(JSONArray.of(row));
            JSONArray page = manager.listPage("app", "A", 21, 1000L, "s2");
            Assertions.assertEquals(1000L, page.getJSONObject(0).getLongValue("cursorTime"));
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "A"));
            Mockito.verify(dao, Mockito.never()).parts(Mockito.anyString(), Mockito.anyString());
            Assertions.assertThrows(ObjectException.class, () -> manager.listPage("app", "A", 52, null, null));
            Assertions.assertThrows(ObjectException.class, () -> manager.listPage("app", "A", 20, null, "s"));
            Assertions.assertThrows(ObjectException.class, () -> manager.listPage("app", "A", 20, 1000L, "bad/id"));
        }
    }

    @Test void workSummaryIsBoundedAndListsWithoutReadingMessageParts() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject snapshot = state("private message");
            JSONObject session = snapshot.getJSONObject("session");
            session.put("policyDigest", "p");
            session.put("formDraft", JSONObject.of("formId", "a".repeat(32), "revision", "b".repeat(32),
                "optApiId", "api", "definitionDigest", "c".repeat(64), "createdAt", "2026-09-22T00:00:00Z",
                "expiresAt", "2026-09-23T00:00:00Z", "parameterStatus", "ready", "values", JSONObject.of("privateField", "secret"),
                "execution", JSONObject.of("status", "received", "asyncRun", true, "result", JSONObject.of("code", 0, "data", "secret receipt"))));
            manager.save("session", "app", null, snapshot, "A");
            JSONObject row = records.get("session:A");
            JSONObject work = JSON.parseObject(row.getString("content")).getJSONObject("work");
            Assertions.assertEquals("ready", work.getJSONObject("form").getString("parameterStatus"));
            Assertions.assertEquals(0, work.getJSONObject("form").getIntValue("resultCode"));
            Assertions.assertTrue(work.getJSONObject("form").getBooleanValue("asyncRun"));
            Assertions.assertFalse(work.toJSONString().contains("secret"));
            Assertions.assertFalse(work.toJSONString().contains("privateField"));
            Mockito.when(dao.list(Mockito.anyString(), Mockito.eq("A"))).thenReturn(JSONArray.of(row));
            Mockito.clearInvocations(dao);
            Assertions.assertEquals(work, manager.list("app", "A").getJSONObject(0).getJSONObject("work"));
            Mockito.verify(dao, Mockito.never()).parts(Mockito.anyString(), Mockito.anyString());
            session.getJSONObject("formDraft").put("parameterStatus", "completed");
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", null, snapshot, "A"));
        }
    }

    @Test void boundedAnalysisSurvivesAndRejectsExecutableChartConfiguration() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject snapshot = state("analysis");
            JSONObject message = snapshot.getJSONArray("messages").getJSONObject(0);
            message.put("role", "assistant");
            JSONObject analysis = JSONObject.of("id", "a".repeat(32),
                "chart", JSONObject.of("kind", "column", "category", "group", "value", "amount"),
                "source", JSONObject.of("optApiId", "stats"), "rows", JSONArray.of(JSONObject.of("group", "A", "amount", 3)),
                "columns", new JSONArray(), "context", new JSONArray(), "returnedRows", 1, "displayTruncated", false);
            message.put("analyses", JSONArray.of(analysis));
            JSONObject saved = manager.save("session", "app", null, snapshot, "A");
            Assertions.assertEquals(analysis, manager.get("session", "A").getJSONObject("state")
                .getJSONArray("messages").getJSONObject(0).getJSONArray("analyses").getJSONObject(0));
            analysis.getJSONObject("chart").put("formatter", "run()");
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", saved.getString("revision"), snapshot, "A"));
            analysis.getJSONObject("chart").remove("formatter");
            for (int i = 0; i < 200; i++) analysis.getJSONArray("rows").add(new JSONObject());
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", saved.getString("revision"), snapshot, "A"));
        }
    }

    @Test void asyncReceiptModePersistsButMustBeBoolean() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject snapshot = state("accepted");
            JSONObject execution = JSONObject.of("status", "received", "asyncRun", true,
                "result", JSONObject.of("code", 0, "message", "accepted"));
            snapshot.getJSONObject("session").put("formDraft", JSONObject.of(
                "formId", "a".repeat(32), "revision", "b".repeat(32), "optApiId", "api",
                "definitionDigest", "c".repeat(64), "createdAt", "2026-09-21T00:00:00Z",
                "expiresAt", "2026-09-22T00:00:00Z", "values", new JSONObject(), "execution", execution));
            manager.save("session", "app", null, snapshot, "A");
            JSONObject restored = manager.get("session", "A").getJSONObject("state")
                .getJSONObject("session").getJSONObject("formDraft").getJSONObject("execution");
            Assertions.assertTrue(restored.getBooleanValue("asyncRun"));
            execution.put("asyncRun", "true");
            Assertions.assertThrows(ObjectException.class, () -> manager.save("invalid", "app", null, snapshot, "A"));
        }
    }

    @Test void finiteFormDraftSurvivesAndCannotStoreExecutionClaims() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject snapshot = state("collecting");
            JSONObject form = JSONObject.of("formId", "a".repeat(32), "revision", "b".repeat(32),
                "optApiId", "api", "definitionDigest", "c".repeat(64), "createdAt", "2026-09-20T00:00:00Z",
                "expiresAt", "2026-09-21T00:00:00Z", "values", JSONObject.of("purpose", "保养"));
            snapshot.getJSONObject("session").put("formDraft", form);
            form.put("selections", JSONArray.of(JSONObject.of("field", "projectId", "source",
                JSONObject.of("optApiId", "query", "definitionDigest", "d".repeat(64), "values", new JSONObject()),
                "options", JSONArray.of(JSONObject.of("value", "P1", "label", "项目 [P1]")))));
            JSONObject saved = manager.save("session", "app", null, snapshot, "A");
            Assertions.assertEquals(form, manager.get("session", "A").getJSONObject("state").getJSONObject("session").getJSONObject("formDraft"));
            form.put("confirmed", true);
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", saved.getString("revision"), snapshot, "A"));
        }
    }

    @Test void longMessagesRoundTripWithServerIdentityAndOldImColumnLimits() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            String content = "申请😀".repeat(1200);
            JSONObject saved = manager.save("session", "app", null, state(content), "A");
            JSONObject restored = manager.get("session", "A");
            Assertions.assertEquals(saved.getString("revision"), restored.getString("revision"));
            JSONObject session = restored.getJSONObject("state").getJSONObject("session");
            Assertions.assertEquals("A", session.getString("userId"));
            Assertions.assertEquals("tenant", session.getString("topUnit"));
            Assertions.assertEquals(content, restored.getJSONObject("state").getJSONArray("messages").getJSONObject(0).getString("content"));
            for (Object item : parts) {
                String part = ((JSONObject) item).getString("content");
                Assertions.assertTrue(part.length() <= 900);
                Assertions.assertFalse(Character.isHighSurrogate(part.charAt(part.length() - 1)));
            }
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "A"), Mockito.atLeastOnce());
            Assertions.assertThrows(ObjectException.class, () -> manager.get("session", "B"));
        }
    }

    @Test void staleRevisionAndLostCompareAndSwapCannotOverwriteConversation() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            String revision = manager.save("session", "app", null, state("old"), "A").getString("revision");
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", "stale", state("new"), "A"));
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", revision, state("new"), "A"));
            Assertions.assertEquals("old", manager.get("session", "A").getJSONObject("state").getJSONArray("messages").getJSONObject(0).getString("content"));
        }
    }

    @Test void missingChunkFailsInsteadOfReturningPartialHistory() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.save("session", "app", null, state("x".repeat(2000)), "A");
            parts.remove(0);
            Assertions.assertThrows(ObjectException.class, () -> manager.get("session", "A"));
        }
    }

    @Test void capabilityCatalogsAndOversizeStateAreNotAcceptedAsConversation() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject state = state("text"); state.put("tools", new JSONArray());
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", null, state, "A"));
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", null, state("x".repeat(262144)), "A"));
            Mockito.verify(dao, Mockito.never()).clearParts(Mockito.anyString(), Mockito.anyString());
        }
    }
}
