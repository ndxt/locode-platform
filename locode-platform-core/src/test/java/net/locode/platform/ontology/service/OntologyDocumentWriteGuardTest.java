package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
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
        String content = "{\"version\":{\"baseVersion\":3,\"number\":99,\"state\":\"published\"},\"x-publish-review\":{}}";
        JSONObject saved = JSONObject.parseObject(guard.beforeWrite(document, content, "u"));
        JSONObject forged = JSONObject.parseObject(content);
        forged.put("x-design-review", JSONObject.of("status", "approved", "approvedBy", "someone-else"));
        Assertions.assertFalse(JSONObject.parseObject(guard.beforeWrite(document, forged.toJSONString(), "u")).containsKey("x-design-review"));
        Assertions.assertEquals(4, saved.getJSONObject("version").getIntValue("number"));
        Assertions.assertEquals("draft", saved.getJSONObject("version").getString("state"));
        Assertions.assertFalse(saved.containsKey("x-publish-review"));
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, "{\"version\":{\"baseVersion\":2}}", "u"));
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, content, "forged"));
        Mockito.doThrow(OntologyAccess.denied()).when(access).requireModule("a", "m", true);
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeWrite(document, content, "u"));
        Assertions.assertThrows(RuntimeException.class, () -> guard.beforeDelete(document));
    }
}
