package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.controller.PageController;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class RecycledPagePreviewTest {
    @Test
    void publishedDefinitionReturnsThePageNameWhenTheSchemaHasNoName() {
        PageController controller = new PageController();
        PageDefineManager pages = Mockito.mock(PageDefineManager.class);
        ReflectionTestUtils.setField(controller, "pageDefineManager", pages);
        PageDefine page = new PageDefine();
        page.setPageId("published-page");
        page.setPageName("年度统计");
        Mockito.when(pages.getPageDefine("published-page")).thenReturn(page);
        Mockito.when(pages.getPcPageDefJson("published-page"))
            .thenReturn(JSONObject.of("page", JSONObject.of("body", JSONObject.of("id", "root"))));

        JSONObject result = controller.getPageDefinition("published-page", new MockHttpServletRequest());

        Assertions.assertEquals("年度统计", result.getString("pageName"));
        Assertions.assertEquals("published-page", result.getString("pageId"));
    }

    @Test
    void legacyIncidentLinkResolvesBeforeAuthorizationAndNeverFallsBackToDraft() {
        PageController controller = new PageController();
        PageDefineManager pages = Mockito.mock(PageDefineManager.class);
        ResourceIdentityManager identity = new ResourceIdentityManager();
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        ReflectionTestUtils.setField(identity, "documentManager", documents);
        ReflectionTestUtils.setField(controller, "resourceIdentityManager", identity);
        ReflectionTestUtils.setField(controller, "pageDefineManager", pages);
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        String nodeId = "2fbe35c2b8eb531b8235951e1bc65b1a";
        String pageId = "ontOilRequestPageV1";
        Mockito.when(documents.getDocumentJson("TestOnt01", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null))
            .thenReturn(JSONObject.parseObject("{\"fileTree\":{\"nodes\":[{\"id\":\"" + nodeId + "\",\"remoteId\":\"" + pageId + "\",\"type\":\"file\",\"docType\":\"page\"}]}}"));
        PageDraft draft = new PageDraft();
        draft.setPageId(pageId);
        draft.setApplicationId("TestOnt01");
        draft.setTopUnit("tenant");
        draft.setDeleted(false);
        Mockito.when(pages.getPageDraft(pageId)).thenReturn(draft);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "TestOnt01");
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        try (var session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertSame(draft, controller.getPageDraft(nodeId, request));
            Mockito.verify(applications).checkApplicationDeveloper("TestOnt01", "developer");
            ObjectException unpublished = Assertions.assertThrows(ObjectException.class, () -> controller.getPageDefinition(nodeId, request));
            Assertions.assertTrue(unpublished.getMessage().contains("尚未发布"));
            Mockito.verify(pages, Mockito.never()).getPcPageDraftDefJson(Mockito.anyString());
            Mockito.verify(pages, Mockito.never()).getPageDraft(nodeId);
            Mockito.doThrow(new ObjectException(403, "forbidden")).when(applications)
                .checkApplicationDeveloper("TestOnt01", "developer");
            Assertions.assertThrows(ObjectException.class, () -> controller.getPageDraft(nodeId, request));
        }
    }

    @Test
    void missingDraftHasADomainErrorInsteadOfNullPointer() {
        PageController controller = new PageController();
        ReflectionTestUtils.setField(controller, "pageDefineManager", Mockito.mock(PageDefineManager.class));
        MockHttpServletRequest request = new MockHttpServletRequest();
        try (var session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(new UserInfo());
            Assertions.assertThrows(ObjectException.class, () -> controller.getPageDraft("missing", request));
        }
    }

    @Test
    void evenAnAuthorizedDeveloperMustRestoreBeforePreviewing() {
        PageController controller = new PageController();
        PageDefineManager manager = Mockito.mock(PageDefineManager.class);
        ReflectionTestUtils.setField(controller, "pageDefineManager", manager);
        ReflectionTestUtils.setField(controller, "applicationManager", Mockito.mock(ApplicationManager.class));
        PageDraft draft = new PageDraft();
        draft.setDeleted(true);
        Mockito.when(manager.getPageDraft("page")).thenReturn(draft);
        MockHttpServletRequest request = new MockHttpServletRequest();
        try (var session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(new UserInfo());
            Assertions.assertThrows(ObjectException.class, () -> controller.getPageDraft("page", request));
            draft.setDeleted(false);
            Assertions.assertSame(draft, controller.getPageDraft("page", request));
        }
    }
}
