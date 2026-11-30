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
import org.mockito.MockedStatic;
import org.mockito.Mockito;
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
            "messages", JSONArray.of(JSONObject.of("id", "m", "role", "user", "content", content,
                "capabilityReferences", JSONObject.of("apis", JSONArray.of(JSONObject.of("optApiId", "query", "definitionDigest", "b".repeat(64)))))));
    }

    /** Seed a prior-format snapshot through its documented storage representation. */
    private String seedLegacy(JSONObject snapshot) {
        String revision = "previous";
        var chunks = ImAgentConversationManagerImpl.split(snapshot.toJSONString());
        records.put("session:A", JSONObject.of("content", JSONObject.of("applicationId", "app", "topUnit", "tenant",
            "revision", revision, "parts", chunks.size()).toJSONString()));
        for (int index = 0; index < chunks.size(); index++)
            dao.insertPart("session", "A", revision, index, chunks.get(index));
        return revision;
    }

    @Test void newConversationDoesNotCountOrLimitHistoricalSessions() {
        JSONArray history = new JSONArray();
        for (int index = 0; index < 105; index++) history.add(JSONObject.of("msgId", "old" + index));
        Mockito.when(dao.list(Mockito.anyString(), Mockito.anyString())).thenReturn(history);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject saved = manager.save("session", "app", null, state(""), "A");
            Assertions.assertNotNull(saved.getString("revision"));
            Assertions.assertEquals("", manager.get("session", "A").getJSONObject("state")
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
            JSONObject snapshot = state("");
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
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", null, snapshot, "A"));
            String revision = seedLegacy(snapshot);
            Assertions.assertEquals(analysis, manager.get("session", "A").getJSONObject("state")
                .getJSONArray("messages").getJSONObject(0).getJSONArray("analyses").getJSONObject(0));
            analysis.getJSONObject("chart").put("formatter", "run()");
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", revision, snapshot, "A"));
            analysis.getJSONObject("chart").remove("formatter");
            for (int i = 0; i < 200; i++) analysis.getJSONArray("rows").add(new JSONObject());
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", revision, snapshot, "A"));
        }
    }

    @Test void pageQueryHistoryKeepsOnlyScopedBindingsAndBoundedStatus() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject snapshot = state("");
            JSONObject message = snapshot.getJSONArray("messages").getJSONObject(0);
            message.put("role", "assistant");
            JSONObject receipt = JSONObject.of("status", "success", "completedAt", "2026-11-20T10:11:12.123Z",
                "sourceApiId", "query");
            JSONObject gateway = JSONObject.of("gatewayFileId", "query", "definitionDigest", "b".repeat(64),
                "bindings", JSONObject.of("q", "filter"));
            JSONObject action = JSONObject.of("actionId", "refresh", "mode", "current", "bindingId", "tab-1",
                "values", JSONObject.of("filter", "sample"), "gateways", JSONArray.of(gateway), "receipt", receipt);
            JSONObject target = JSONObject.of("source", "page", "id", "page", "pageId", "page", "applicationId", "app",
                "definitionDigest", "c".repeat(64), "navigationId", "a".repeat(32), "pageAction", action);
            message.put("navigation", JSONArray.of(target));
            String revision = manager.save("session", "app", null, snapshot, "A").getString("revision");
            Assertions.assertEquals(target, manager.get("session", "A").getJSONObject("state").getJSONArray("messages")
                .getJSONObject(0).getJSONArray("navigation").get(0));
            Runnable save = () -> manager.save("session", "app", revision, snapshot, "A");
            receipt.put("value", 30);
            Assertions.assertThrows(ObjectException.class, save::run);
            receipt.remove("value");
            receipt.put("sourceApiId", "other");
            Assertions.assertThrows(ObjectException.class, save::run);
            receipt.put("sourceApiId", "query");
            action.getJSONObject("values").put("filter", JSONObject.of("unexpected", "object"));
            Assertions.assertThrows(ObjectException.class, save::run);
            action.getJSONObject("values").put("filter", null);
            target.put("applicationId", "other-app");
            Assertions.assertThrows(ObjectException.class, save::run);
            target.put("applicationId", "app");
            message.getJSONArray("navigation").add(target);
            Assertions.assertThrows(ObjectException.class, save::run);
            message.getJSONArray("navigation").remove(1);
            gateway.put("path", "/unbound");
            Assertions.assertThrows(ObjectException.class, save::run);
            gateway.remove("path");
            message.put("role", "user");
            Assertions.assertThrows(ObjectException.class, save::run);
        }
    }

    @Test void asyncReceiptModePersistsButMustBeBoolean() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject snapshot = state("");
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
            JSONObject snapshot = state("");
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
            JSONObject legacy = state(content);
            String existing = seedLegacy(legacy);
            Mockito.when(dao.replaceMetadata(Mockito.eq("session"), Mockito.eq("A"), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
                records.get("session:A").put("content", call.getArgument(3)); return 1;
            });
            JSONObject saved = manager.save("session", "app", existing, legacy, "A");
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
            String revision = seedLegacy(state("old"));
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", "stale", state("new"), "A"));
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", revision, state("old"), "A"));
            Assertions.assertEquals("old", manager.get("session", "A").getJSONObject("state").getJSONArray("messages").getJSONObject(0).getString("content"));
        }
    }

    @Test void missingChunkFailsInsteadOfReturningPartialHistory() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            seedLegacy(state("x".repeat(2000)));
            parts.remove(0);
            Assertions.assertThrows(ObjectException.class, () -> manager.get("session", "A"));
        }
    }

    @Test void newReceiptMatchesCommittedClaimAndSurvivesClosingTheForm() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Mockito.when(dao.replaceMetadata(Mockito.eq("session"), Mockito.eq("A"), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
                records.get("session:A").put("content", call.getArgument(3)); return 1;
            });
            JSONObject snapshot = state("");
            JSONObject form = JSONObject.of("formId", "a".repeat(32), "revision", "b".repeat(32),
                "optApiId", "write", "definitionDigest", "c".repeat(64), "createdAt", "2026-11-22",
                "expiresAt", "2026-11-23", "values", new JSONObject(), "execution", JSONObject.of("status", "submitting"));
            snapshot.getJSONObject("session").put("formDraft", form);
            String claim = manager.save("session", "app", null, snapshot, "A").getString("revision");
            JSONObject execution = JSONObject.of("status", "received", "result", JSONObject.of("code", 0, "data", "record-01"));
            form.put("execution", execution);
            JSONObject receipt = new JSONObject(execution);
            receipt.put("formId", form.get("formId"));
            snapshot.getJSONArray("messages").add(JSONObject.of("id", "receipt", "role", "assistant", "content", "",
                "formReceipt", receipt, "capabilityReferences", JSONObject.of("forms",
                    JSONArray.of(JSONObject.of("optApiId", "write", "definitionDigest", "c".repeat(64))))));
            String completed = manager.save("session", "app", claim, snapshot, "A").getString("revision");
            snapshot.getJSONObject("session").remove("formDraft");
            manager.save("session", "app", completed, snapshot, "A");
            Assertions.assertEquals(receipt, manager.get("session", "A").getJSONObject("state")
                .getJSONArray("messages").getJSONObject(1).get("formReceipt"));
        }
    }

    @Test void directWritesRejectNewPlaintextAlteredLegacyAndDetachedReceipts() {
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plain = state("ordinary question");
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", null, plain, "A"));
            JSONObject receiptState = state("");
            JSONObject message = receiptState.getJSONArray("messages").getJSONObject(0);
            message.put("role", "assistant");
            message.put("formReceipt", JSONObject.of("formId", "b".repeat(32), "status", "received",
                "result", JSONObject.of("message", "unverified text")));
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", null, receiptState, "A"));
            String revision = seedLegacy(plain);
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", revision, state("replacement"), "A"));
            Assertions.assertThrows(ObjectException.class, () -> manager.save("session", "app", revision, state(""), "A"));
            Assertions.assertEquals("ordinary question", manager.get("session", "A").getJSONObject("state")
                .getJSONArray("messages").getJSONObject(0).getString("content"));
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
