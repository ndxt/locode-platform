package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.service.impl.ApplicationManagerImpl;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.controller.PageController;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.function.Supplier;

class PageDraftAuthorizationTest {
    private PageController controller;
    private PageDefineManager pages;
    private ProjectWriteTargetResolver targets;
    private WorkspaceSyncManager workspace;
    private PageDraft draft;
    private UserInfo user;
    private MockHttpServletRequest request;

    @BeforeEach
    void setup() {
        controller = new PageController();
        pages = Mockito.mock(PageDefineManager.class);
        targets = Mockito.mock(ProjectWriteTargetResolver.class);
        workspace = Mockito.mock(WorkspaceSyncManager.class);
        ApplicationInfoDao applicationDao = Mockito.mock(ApplicationInfoDao.class);
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app"); application.setTopUnit("actual-tenant");
        Mockito.when(applicationDao.getObjectExcludeLazyById("app")).thenReturn(application);
        ApplicationManagerImpl applications = new ApplicationManagerImpl();
        ReflectionTestUtils.setField(applications, "applicationInfoDao", applicationDao);
        ProjectWriteGateManager gate = Mockito.mock(ProjectWriteGateManager.class);
        Mockito.doAnswer(call -> ((Supplier<?>) call.getArgument(4)).get()).when(gate)
            .execute(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any());
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        ReflectionTestUtils.setField(controller, "pageDefineManager", pages);
        ReflectionTestUtils.setField(controller, "projectWriteTargetResolver", targets);
        ReflectionTestUtils.setField(controller, "projectWriteGateManager", gate);
        ReflectionTestUtils.setField(controller, "workspaceSyncManager", workspace);
        request = new MockHttpServletRequest();
        request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, "0");
        Mockito.when(targets.resourceApplication("page", "p1", request)).thenReturn("app");
        user = new UserInfo(); user.setUserCode("developer");
        draft = new PageDraft(); draft.setPageId("p1"); draft.setApplicationId("app");
        Mockito.when(pages.getPageDraft("p1")).thenReturn(draft);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"untrusted-tenant"})
    void readsAndPublishesUsingTheApplicationTenant(String draftTenant) {
        draft.setTopUnit(draftTenant);
        PageDefine published = new PageDefine(); published.setTopUnit("actual-tenant");
        Mockito.when(pages.publishPageDraft("p1", "developer", "digest")).thenReturn(published);
        try (var session = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class);
             var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertSame(draft, controller.getPageDraft("p1", request));
            Assertions.assertSame(published, controller.publishPageDraft("p1", JSONObject.of("expectedDraftDigest", "digest"), request));
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("actual-tenant", "app", "developer"), Mockito.times(2));
            security.verifyNoMoreInteractions();
        }
    }

    @Test
    void applicationAuthorizationStillRejectsEveryDraftOperation() {
        draft.setTopUnit(null);
        try (var session = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("actual-tenant", "app", "developer"))
                .thenThrow(new ObjectException(403, "forbidden"));
            for (Runnable action : List.<Runnable>of(
                    () -> controller.getPageDraft("p1", request),
                    () -> controller.publishPageDraft("p1", null, request),
                    () -> controller.movePageToRecycleBin("p1", request),
                    () -> controller.recoverPageFromRecycleBin("p1", request),
                    () -> controller.deletePageFromRecycleBin(JSONArray.of("p1"), request))) {
                Assertions.assertEquals(403, Assertions.assertThrows(ObjectException.class, action::run).getExceptionCode());
            }
        }
        Mockito.verify(pages, Mockito.never()).publishPageDraft(Mockito.anyString(), Mockito.anyString(), Mockito.nullable(String.class));
        Mockito.verifyNoInteractions(workspace);
    }

    @Test
    void bulkPurgeValidatesEveryOwnerBeforeDeletingAnyPage() {
        Mockito.doThrow(new ObjectException(403, "foreign application")).when(targets)
            .assertResourceScope("app", "page", "foreign-page", request);
        try (var session = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class,
                () -> controller.deletePageFromRecycleBin(JSONArray.of("p1", "foreign-page"), request));
        }
        Mockito.verifyNoInteractions(workspace);
    }
}
