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

class OntologySecurityTest {
    @Test void unfinishedOrAmbiguousPolicyMetadataCannotGrantDefinitionDiscovery() {
        JSONObject definition = JSONObject.parseObject("""
                {"objects":[null,42,{"id":"open","properties":[null,{"id":"id"}]},
                  {"id":"restricted","policyRefs":"unfinished"},
                  {"id":"duplicate","policyRefs":["p"]},
                  {"id":"badRoles","policyRefs":["bad"]}],
                 "policies":[false,{"id":"p","object":"duplicate","operations":["discover"],"roles":["reader"]},
                  {"id":"p","object":"duplicate","operations":["discover"],"roles":[]},
                  {"id":"bad","object":"badRoles","operations":["discover"],"roles":"unfinished"}],
                 "actions":[false,{"id":"malformed","target":"open","security":[]},
                  {"id":"valid","target":"open"}],"links":42,"lifecycles":"unfinished"}
                """);
        String original = definition.toJSONString();
        JSONObject filtered = new OntologyContextPolicy().filter(definition, Set.of("reader"));
        assertEquals(1, filtered.getJSONArray("objects").size());
        assertEquals("open", filtered.getJSONArray("objects").getJSONObject(0).getString("id"));
        assertEquals(1, filtered.getJSONArray("actions").size());
        assertEquals("valid", filtered.getJSONArray("actions").getJSONObject(0).getString("id"));
        assertEquals(original, definition.toJSONString());
    }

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

    @Test void controllerReadsEnforceRealApplicationAndTenantAuthorization() {
        var applications = mock(net.locode.platform.application.service.ApplicationManager.class);
        var modules = mock(net.locode.platform.application.service.ModuleManager.class);
        var app = new net.locode.platform.application.po.ApplicationInfo();
        app.setApplicationId("a"); app.setTopUnit("t");
        var module = new net.locode.platform.application.po.ModuleInfo();
        module.setApplicationId("a");
        when(applications.getApplicationInfoById("a")).thenReturn(app);
        when(modules.getModuleById("m")).thenReturn(module);
        OntologyAccess access = new OntologyAccess();
        ReflectionTestUtils.setField(access, "applicationManager", applications);
        ReflectionTestUtils.setField(access, "moduleManager", modules);
        OntologyDefine definition = new OntologyDefine();
        definition.setApplicationId("a"); definition.setModuleId("m"); definition.setTopUnit("t");
        definition.setVersion(1);
        definition.setDefinitionJson("""
                {"scope":{"applicationId":"a","moduleId":"m","topUnit":"t"},
                 "objects":[{"id":"order","properties":[]}]}
                """);
        OntologyDefineDao definitions = mock(OntologyDefineDao.class);
        when(definitions.getLatestPublished("id")).thenReturn(definition);
        when(definitions.listVersions("id")).thenReturn(java.util.List.of(definition));
        var manager = new net.locode.platform.ontology.service.impl.OntologyManagerImpl();
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "access", access);
        OntologyContextPolicy policy = new OntologyContextPolicy();
        ReflectionTestUtils.setField(policy, "access", access);
        OntologyContextService context = new OntologyContextService();
        ReflectionTestUtils.setField(context, "ontologyManager", manager);
        ReflectionTestUtils.setField(context, "contextPolicy", policy);
        var controller = new net.locode.platform.ontology.controller.OntologyDefineController();
        ReflectionTestUtils.setField(controller, "ontologyManager", manager);
        ReflectionTestUtils.setField(controller, "ontologyContextService", context);
        var request = new org.springframework.mock.web.MockHttpServletRequest();
        var user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("u");
        request.getSession().setAttribute("userInfo", user);
        org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(
                new org.springframework.web.context.request.ServletRequestAttributes(request));
        try (var security = mockStatic(net.locode.platform.framework.certification.SecurityMetadata.class)) {
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserAppsByTopUnit("t", "u"))
                    .thenReturn(Set.of("another"));
            assertThrows(RuntimeException.class, () -> controller.contextFull("id", "order", request));
            assertThrows(RuntimeException.class, () -> controller.getLatestPublished("id", request));
            assertThrows(RuntimeException.class, () -> controller.listVersions("id", request));
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserAppsByTopUnit("t", "u"))
                    .thenReturn(Set.of("a"));
            assertNotNull(controller.contextFull("id", "order", request));
            assertSame(definition, controller.getLatestPublished("id", request));
            assertEquals(1, controller.listVersions("id", request).size());
            definition.setTopUnit("other");
            assertThrows(RuntimeException.class, () -> controller.contextFull("id", "order", request));
            assertThrows(RuntimeException.class, () -> controller.getLatestPublished("id", request));
            assertThrows(RuntimeException.class, () -> controller.listVersions("id", request));
        } finally { org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes(); }
        assertThrows(RuntimeException.class, () -> controller.contextFull("id", "order", request));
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
        assertEquals(2, definition.getJSONArray("objects").size(), "source definition must not be mutated");
    }

    @Test void contextControllerReadsOnceAndRefiltersRequestOwnedDefinitions() {
        JSONObject raw = JSONObject.parseObject("""
                {"scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "objects":[{"id":"order","policyRefs":["p"],"properties":[
                   {"id":"id","type":"string"},{"id":"secret","type":"string","sensitive":"hide"}]}],
                 "policies":[{"id":"p","object":"order","operations":["discover"],"roles":["reader"]}]}
                """);
        OntologyDefine published = new OntologyDefine();
        published.setVersion(1);
        published.setDefinitionJson(raw.toJSONString());
        OntologyDefineDao definitions = mock(OntologyDefineDao.class);
        when(definitions.getLatestPublished("id")).thenReturn(published);
        OntologyAccess access = mock(OntologyAccess.class);
        var app = new net.locode.platform.application.po.ApplicationInfo();
        when(access.requireModule("a", "m")).thenReturn(app);
        when(access.currentUser()).thenReturn("u");
        var manager = new net.locode.platform.ontology.service.impl.OntologyManagerImpl();
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "access", access);
        OntologyContextPolicy policy = new OntologyContextPolicy();
        ReflectionTestUtils.setField(policy, "access", access);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        ReflectionTestUtils.setField(service, "contextPolicy", policy);
        var controller = new net.locode.platform.ontology.controller.OntologyDefineController();
        ReflectionTestUtils.setField(controller, "ontologyContextService", service);
        try (var security = mockStatic(net.locode.platform.framework.certification.SecurityMetadata.class)) {
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserRolesByTopUnit("t", "u"))
                    .thenReturn(java.util.List.of("reader"));
            JSONObject first = controller.contextFull("id", "order", null);
            verify(definitions).getLatestPublished("id");
            verify(access).requireDefinition(published);
            verify(access).requireScope(any(JSONObject.class), same(app), eq("m"));
            assertEquals(1, first.getJSONObject("object").getJSONArray("properties").size());
            first.getJSONObject("object").getJSONArray("properties").clear();
            assertEquals(1, controller.contextFull("id", "order", null)
                    .getJSONObject("object").getJSONArray("properties").size());
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserRolesByTopUnit("t", "u"))
                    .thenReturn(java.util.List.of());
            assertNull(controller.contextFull("id", "order", null));
            doThrow(OntologyAccess.denied()).when(access).requireDefinition(published);
            assertThrows(RuntimeException.class, () -> controller.contextFull("id", "order", null));
        }
    }

    @Test void eachRequestIsFilteredAndLongOutputIsBounded() {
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
