package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ResourceIdentityManagerTest {
    private ResourceIdentityManager manager(String nodes) {
        var manager = new ResourceIdentityManager();
        var documents = mock(ApplicationDocumentManager.class);
        ReflectionTestUtils.setField(manager, "documentManager", documents);
        when(documents.getDocumentJson("app", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null))
            .thenReturn(JSONObject.parseObject("{\"fileTree\":{\"nodes\":" + nodes + "}}"));
        return manager;
    }
    private static final String PAGE = "{\"id\":\"node-a\",\"remoteId\":\"page-a\",\"type\":\"file\",\"docType\":\"page\"}";

    @Test void translatesOnlyInsideTheRequestedApplication() {
        var manager = manager("[" + PAGE + "]");
        assertEquals("page-a", manager.resolve("app", "node", "page", "node-a"));
        assertEquals("page-a", manager.resolve("app", null, "page", "node-a"));
        assertEquals("page-a", manager.resolve("app", null, "page", "page-a"));
        assertThrows(ObjectException.class, () -> manager.resolve("other", "node", "page", "node-a"));
        assertThrows(ObjectException.class, () -> manager.resolve(null, "node", "page", "node-a"));
        assertEquals("old-page", manager.resolve(null, null, "page", "old-page"));
    }
    @Test void rejectsAmbiguityAndWrongTypes() {
        var manager = manager("[" + PAGE + "," + PAGE.replace("node-a", "page-a").replace("\"remoteId\":\"page-a\"", "\"remoteId\":\"page-b\"") + "]");
        assertThrows(ObjectException.class, () -> manager.resolve("app", null, "page", "page-a"));
        assertThrows(ObjectException.class, () -> manager.resolve("app", "node", "api", "node-a"));
        assertThrows(ObjectException.class, () -> manager.resolve("app", "guess", "page", "node-a"));
        assertEquals("page-a", manager.resolve("app", "resource", "page", "page-a"));
    }
    @Test void validatesOwnershipEvenForExplicitResourceReferences() {
        var request = new MockHttpServletRequest();
        request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "app");
        assertThrows(ObjectException.class, () -> ResourceIdentityManager.assertApplication(request, "other"));
        assertDoesNotThrow(() -> ResourceIdentityManager.assertApplication(request, "app"));
    }
    @Test void currentGeneratedAndImportedGatewayIdentitiesResolveWithinTheSameScope() {
        var manager = manager("[{\"id\":\"imported-file\",\"remoteId\":\"native-api\",\"type\":\"file\",\"docType\":\"api\"}]");
        assertEquals("native-api", manager.resolve("app", "legacy", "api", "imported-file"));
        assertEquals("native-api", manager.resolve("app", "legacy", "api", "native-api"));
        assertThrows(ObjectException.class, () -> manager.resolve("app", "legacy", "page", "imported-file"));
        var request = new MockHttpServletRequest();
        request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "app");
        assertThrows(ObjectException.class, () -> ResourceIdentityManager.assertApplication(request, "other"));
    }
}
