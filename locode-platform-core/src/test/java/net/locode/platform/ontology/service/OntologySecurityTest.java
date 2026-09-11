package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class OntologySecurityTest {
    @Test void applicationReadScopeAndDeclaredScopeAreChecked() {
        var applications = mock(net.locode.platform.application.service.ApplicationManager.class);
        var modules = mock(net.locode.platform.application.service.ModuleManager.class);
        var app = new net.locode.platform.application.po.ApplicationInfo(); app.setApplicationId("a"); app.setTopUnit("t");
        var module = new net.locode.platform.application.po.ModuleInfo(); module.setApplicationId("a");
        when(applications.getApplicationInfoById("a")).thenReturn(app);
        when(modules.getModuleById("m")).thenReturn(module);
        OntologyAccess access = new OntologyAccess();
        ReflectionTestUtils.setField(access, "applicationManager", applications);
        ReflectionTestUtils.setField(access, "moduleManager", modules);
        var request = new org.springframework.mock.web.MockHttpServletRequest();
        var user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("u");
        request.getSession().setAttribute("userInfo", user);
        org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
                new org.springframework.web.context.request.ServletRequestAttributes(request));
        try (var security = mockStatic(net.locode.platform.framework.certification.SecurityMetadata.class)) {
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserAppsByTopUnit("t", "u"))
                    .thenReturn(Set.of("a"));
            assertSame(app, access.requireModule("a", "m"));
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserAppsByTopUnit("t", "u"))
                    .thenReturn(Set.of("another"));
            assertThrows(RuntimeException.class, () -> access.requireModule("a", "m"));
            assertThrows(RuntimeException.class, () -> access.requireModule("missing", "m"));
            JSONObject forged = new JSONObject().fluentPut("scope", new JSONObject().fluentPut("topUnit", "other")
                    .fluentPut("applicationId", "a").fluentPut("moduleId", "m"));
            assertThrows(RuntimeException.class, () -> access.requireScope(forged, app, "m"));
        } finally { org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes(); }
    }

    @Test void directServiceImpactCannotBypassAuthorization() {
        OntologyImpactService service = new OntologyImpactService();
        OntologyDefineDao definitions = mock(OntologyDefineDao.class);
        OntologyDependencyDao dependencies = mock(OntologyDependencyDao.class);
        OntologyAccess access = mock(OntologyAccess.class);
        OntologyDefine define = new OntologyDefine(); define.setVersion(1);
        when(definitions.getLatestPublished("other")).thenReturn(define);
        doThrow(OntologyAccess.denied()).when(access).requireDefinition(define);
        ReflectionTestUtils.setField(service, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(service, "dependencyDao", dependencies);
        ReflectionTestUtils.setField(service, "access", access);
        assertThrows(RuntimeException.class, () -> service.analyzeElement("other", "object", "order"));
        verifyNoInteractions(dependencies);
        assertThrows(RuntimeException.class, () -> new OntologyAccess().currentUser());
    }

    @Test void policyFilteringRemovesDeniedObjectsHiddenPropertiesAndDanglingLinks() {
        JSONObject definition = JSONObject.parseObject("""
                {"objects":[{"id":"order","policyRefs":["p"],"properties":[
                    {"id":"id","type":"string","source":{"kind":"column","tableId":"orders","column":"ID","version":"v1"}},
                    {"id":"secret","type":"string","sensitive":"hide","source":{"kind":"column","tableId":"orders","column":"SECRET","version":"v1"}}]},
                    {"id":"private","policyRefs":["unknown"]}],
                 "policies":[{"id":"p","object":"order","operations":["discover"],"roles":["reader"]}],
                 "links":[{"id":"leak","from":"order","to":"private"}],
                 "actions":[{"id":"write","target":"order","discoverable":false}]}
                """);
        OntologyContextPolicy policy = new OntologyContextPolicy();
        JSONObject allowed = policy.filter(definition, Set.of("reader"));
        assertEquals(1, allowed.getJSONArray("objects").size());
        assertEquals(1, allowed.getJSONArray("objects").getJSONObject(0).getJSONArray("properties").size());
        assertEquals("ID", allowed.getJSONArray("objects").getJSONObject(0).getJSONArray("properties")
                .getJSONObject(0).getJSONObject("source").getString("column"));
        assertTrue(!allowed.toJSONString().contains("SECRET"));
        assertTrue(allowed.getJSONArray("links").isEmpty());
        assertTrue(allowed.getJSONArray("actions").isEmpty());
        assertTrue(policy.filter(definition, Set.of()).getJSONArray("objects").isEmpty());
        assertEquals(2, definition.getJSONArray("objects").size(), "raw cache must not be mutated");
    }

    @Test void cachedDefinitionIsRefilteredAndLongOutputIsBounded() {
        OntologyManager manager = mock(OntologyManager.class);
        OntologyContextPolicy policy = mock(OntologyContextPolicy.class);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        ReflectionTestUtils.setField(service, "contextPolicy", policy);
        JSONObject object = new JSONObject().fluentPut("id", "order").fluentPut("displayName", "x".repeat(40000));
        JSONObject raw = new JSONObject().fluentPut("objects", new JSONArray().fluentAdd(object));
        OntologyDefine define = new OntologyDefine(); define.setVersion(1); define.setDefinitionJson(raw.toJSONString());
        when(manager.getLatestPublished("id")).thenReturn(define);
        when(policy.filter(any())).thenAnswer(call -> JSONObject.parseObject(raw.toJSONString()));
        JSONObject result = service.full("id", "order");
        assertTrue(result.getBooleanValue("truncated"));
        assertTrue(result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 32768);
        when(policy.filter(any())).thenReturn(new JSONObject().fluentPut("objects", new JSONArray()));
        assertNull(service.full("id", "order"));
        verify(policy, times(2)).filter(any());
    }
}
