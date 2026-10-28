package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.po.ApplicationDocument;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class OntologyDocumentWriteGuardTest {
    @Test
    void genericWritesCannotForgeRevisionStateOrPrincipal() {
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        Mockito.when(access.currentUser()).thenReturn("u");
        OntologyDocumentWriteGuard guard = new OntologyDocumentWriteGuard();
        ReflectionTestUtils.setField(guard, "access", access);
        ReflectionTestUtils.setField(guard, "documents", Mockito.mock(OntologyDocumentStore.class));
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId("a");
        document.setModuleId("m");
        document.setDocName("group");
        document.setDocContent("{\"version\":{\"number\":3}}");
        String content = "{\"version\":{\"baseVersion\":3,\"number\":99,\"state\":\"published\"}}";
        JSONObject saved = JSONObject.parseObject(guard.beforeWrite(document, content, "u"));
        JSONObject forged = JSONObject.parseObject(content);
        forged.put("x-design-review", JSONObject.of("status", "approved", "approvedBy", "someone-else"));
        Assertions.assertEquals(forged.getJSONObject("x-design-review"), JSONObject.parseObject(
                guard.beforeWrite(document, forged.toJSONString(), "u")).getJSONObject("x-design-review"));
        Assertions.assertEquals(4, saved.getJSONObject("version").getIntValue("number"));
        Assertions.assertEquals("draft", saved.getJSONObject("version").getString("state"));
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, "{\"version\":{\"baseVersion\":2}}", "u"));
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, content, "forged"));
        Mockito.doThrow(OntologyAccess.denied()).when(access).requireModule("a", "m", true);
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, content, "u"));
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeDelete(document));
    }
    @Test
    void incompleteSemanticDraftIsPreservedWithoutBackendDocumentRules() {
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        Mockito.when(access.currentUser()).thenReturn("u");
        OntologyDocumentWriteGuard guard = new OntologyDocumentWriteGuard();
        ReflectionTestUtils.setField(guard, "access", access);
        ReflectionTestUtils.setField(guard, "documents", Mockito.mock(OntologyDocumentStore.class));
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId("a");
        document.setModuleId("m");
        document.setDocContent("{\"version\":{\"number\":1}}");
        JSONObject draft = JSONObject.parseObject("""
                {"displayName":"订单模型","unknown":null,"history":[{"note":"unfinished"}],
                 "scope":{"applicationId":"other","moduleId":"other"},
                 "version":{"number":1,"baseVersion":1,"state":"draft"},"objects":[],
                 "actions":[{"id":"submit","target":"order"}],"policies":[{"id":"owner","object":"order"}]}
                """);
        JSONObject saved = JSONObject.parseObject(guard.beforeWrite(document,
                draft.toJSONString(JSONWriter.Feature.WriteMapNullValue), "u"));
        Assertions.assertEquals("submit", saved.getJSONArray("actions").getJSONObject(0).getString("id"));
        Assertions.assertFalse(saved.getJSONArray("actions").getJSONObject(0).containsKey("security"));
        Assertions.assertFalse(saved.getJSONArray("policies").getJSONObject(0).containsKey("operations"));
        Assertions.assertTrue(saved.containsKey("unknown"));
        Assertions.assertNull(saved.get("unknown"));
        Assertions.assertEquals(draft.getJSONArray("history"), saved.getJSONArray("history"));
        Assertions.assertEquals(draft.getJSONObject("scope"), saved.getJSONObject("scope"));
        Assertions.assertEquals("m", document.getModuleId());
        Mockito.verify(access).requireModule("a", "m", true);
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, "{", "u"));
    }

    @Test
    void bodyScopeCannotSupplyTheNativeModuleIdentity() {
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        Mockito.doThrow(OntologyAccess.denied()).when(access).requireModule("a", null, true);
        OntologyDocumentWriteGuard guard = new OntologyDocumentWriteGuard();
        ReflectionTestUtils.setField(guard, "access", access);
        ReflectionTestUtils.setField(guard, "documents", Mockito.mock(OntologyDocumentStore.class));
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId("a");
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document,
                "{\"scope\":{\"moduleId\":\"forged\"}}", "u"));
        Assertions.assertNull(document.getModuleId());
    }

}
