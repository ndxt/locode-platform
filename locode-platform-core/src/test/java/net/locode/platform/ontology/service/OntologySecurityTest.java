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
    @Test void applicationAndModuleReadScopeAreChecked() {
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
        definition.setDefinitionJson(JSONObject.parseObject("""
                {"scope":{"applicationId":"a","moduleId":"m","topUnit":"t"},
                 "objects":[{"id":"order","properties":[]}]}
                """));
        OntologyDefineDao definitions = mock(OntologyDefineDao.class);
        when(definitions.getLatestPublished("id")).thenReturn(definition);
        when(definitions.listVersions("id")).thenReturn(java.util.List.of(definition));
        var manager = new net.locode.platform.ontology.service.impl.OntologyManagerImpl();
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "access", access);
        OntologyContextService context = new OntologyContextService();
        ReflectionTestUtils.setField(context, "ontologyManager", manager);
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

    @Test void contextReadsNativeAuthorizedJsonWithoutTreatingModelPoliciesAsPermissions() {
        JSONObject raw = JSONObject.parseObject("""
                {"scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "objects":[{"id":"order","policyRefs":["p"],"properties":[
                   {"id":"id","type":"string"},{"id":"secret","type":"string","sensitive":"hide"}]}],
                 "policies":[{"id":"p","object":"order","operations":["discover"],"roles":["reader"]}]}
                """);
        OntologyDefine published = new OntologyDefine();
        published.setVersion(1);
        published.setDefinitionJson(raw);
        OntologyDefineDao definitions = mock(OntologyDefineDao.class);
        when(definitions.getLatestPublished("id")).thenReturn(published);
        OntologyAccess access = mock(OntologyAccess.class);
        var app = new net.locode.platform.application.po.ApplicationInfo();
        when(access.requireModule("a", "m")).thenReturn(app);
        when(access.currentUser()).thenReturn("u");
        var manager = new net.locode.platform.ontology.service.impl.OntologyManagerImpl();
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "access", access);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        var controller = new net.locode.platform.ontology.controller.OntologyDefineController();
        ReflectionTestUtils.setField(controller, "ontologyContextService", service);
        try (var security = mockStatic(net.locode.platform.framework.certification.SecurityMetadata.class)) {
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserRolesByTopUnit("t", "u"))
                    .thenReturn(java.util.List.of("reader"));
            JSONObject first = controller.contextFull("id", "order", null);
            verify(definitions).getLatestPublished("id");
            verify(access).requireDefinition(published);
            assertEquals(2, first.getJSONObject("object").getJSONArray("properties").size());
            first.getJSONObject("object").getJSONArray("properties").clear();
            assertEquals(2, controller.contextFull("id", "order", null)
                    .getJSONObject("object").getJSONArray("properties").size());
            security.when(() -> net.locode.platform.framework.certification.SecurityMetadata.getUserRolesByTopUnit("t", "u"))
                    .thenReturn(java.util.List.of());
            assertNotNull(controller.contextFull("id", "order", null));
            doThrow(OntologyAccess.denied()).when(access).requireDefinition(published);
            assertThrows(RuntimeException.class, () -> controller.contextFull("id", "order", null));
        }
    }

    @Test void eachRequestReadsFreshAuthorizedContentAndLongOutputIsBounded() {
        OntologyManager manager = mock(OntologyManager.class);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        JSONObject object = new JSONObject().fluentPut("id", "order").fluentPut("displayName", "x".repeat(40000));
        JSONObject raw = new JSONObject().fluentPut("objects", new JSONArray().fluentAdd(object));
        OntologyDefine define = new OntologyDefine(); define.setVersion(1); define.setDefinitionJson(raw);
        when(manager.getLatestPublished("id")).thenReturn(define);
        JSONObject result = service.full("id", "order");
        assertTrue(result.getBooleanValue("truncated"));
        assertTrue(result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 32768);
        define.setDefinitionJson(JSONObject.of("objects", new JSONArray()));
        assertNull(service.full("id", "order"));
        verify(manager, times(2)).getLatestPublished("id");
    }
}
