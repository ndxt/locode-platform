package net.locode.platform.pm.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.IssueCommentRequest;
import net.locode.platform.pm.dto.IssueFeedbackUpdateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.WorkGroupManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DevelopTaskFeedbackControllerTest {
    @Mock private DevelopTaskManager tasks;
    @Mock private ApplicationManager applications;
    @Mock private WorkGroupManager groups;
    @Mock private HttpServletRequest request;

    private DevelopTaskController controller;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        controller = new DevelopTaskController();
        ReflectionTestUtils.setField(controller, "developTaskManager", tasks);
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        ReflectionTestUtils.setField(controller, "workGroupManager", groups);
        user = new UserInfo();
        user.setUserCode("ordinary-user");
    }

    @Test
    void tenantUserWithoutDevelopmentMembershipCanListOnlyOwnFeedback() {
        stubApplication();
        PageDesc page = new PageDesc(1, 20);
        DevelopTaskInfo own = new DevelopTaskInfo();
        when(tasks.listFeedback("tenant", "app", "ordinary-user", false, page)).thenReturn(List.of(own));
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            PageQueryResult<DevelopTaskInfo> result = controller.listFeedback("app", null, false, page, request);
            assertEquals(List.of(own), result.getObjList());
            assertSame(page, result.getPageDesc());
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "ordinary-user"));
            verify(tasks).listFeedback("tenant", "app", "ordinary-user", false, page);
            verifyNoInteractions(groups);
        }
    }

    @Test
    void allStatesStillUsesAuthenticatedReporterAndActualTenant() {
        stubApplication();
        PageDesc page = new PageDesc(1, 20);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            controller.listFeedback("app", "tenant", true, page, request);
            verify(tasks).listFeedback("tenant", "app", "ordinary-user", true, page);
            verifyNoInteractions(groups);
        }
    }

    @Test
    void tenantUserCanReadAndDeleteOwnUnassignedFeedbackThroughScopedService() {
        stubApplication();
        DevelopTaskInfo own = new DevelopTaskInfo();
        own.setApplicationId("app");
        own.setTopUnit("tenant");
        when(tasks.getFeedback("task", "tenant", "app", "ordinary-user")).thenReturn(own);
        when(tasks.deleteFeedback("task", "tenant", "app", "ordinary-user")).thenReturn(own);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> log = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            assertSame(own, controller.getFeedback("task", "app", null, request));
            controller.deleteFeedback("task", "app", null, request);
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "ordinary-user"), times(2));
            verify(tasks).deleteFeedback("task", "tenant", "app", "ordinary-user");
            verifyNoInteractions(groups);
        }
    }

    @Test
    void nonDeveloperTenantUserUpdatesOwnFeedbackThroughDedicatedWhitelistedService() {
        stubApplication();
        IssueFeedbackUpdateRequest update = JSONObject.parseObject(
            "{\"taskTitle\":\"Updated\",\"taskContent\":\"Description\",\"taskOfficer\":\"forged\",\"taskState\":\"C\"}",
            IssueFeedbackUpdateRequest.class);
        DevelopTaskInfo own = new DevelopTaskInfo();
        own.setApplicationId("app");
        own.setTopUnit("tenant");
        when(tasks.updateFeedback("task", "tenant", "app", update, user)).thenReturn(own);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> log = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            assertSame(own, controller.updateFeedback("task", "app", null, update, request));
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "ordinary-user"));
            verify(tasks).updateFeedback("task", "tenant", "app", update, user);
            verifyNoInteractions(groups);
        }
    }

    @Test
    void ownFeedbackCommentsUseActualScopeAuthenticatedAuthorAndPageContract() {
        stubApplication();
        PageDesc page = new PageDesc(1, 20);
        DevelopTaskInfo own = new DevelopTaskInfo();
        own.setApplicationId("app");
        own.setTopUnit("tenant");
        DevelopTaskLog comment = new DevelopTaskLog();
        when(tasks.listFeedbackComments("task", "tenant", "app", "ordinary-user", page))
            .thenReturn(List.of(comment));
        when(tasks.addFeedbackComment("task", "tenant", "app", "**Comment**", user)).thenReturn(comment);
        when(tasks.getFeedback("task", "tenant", "app", "ordinary-user")).thenReturn(own);
        IssueCommentRequest body = JSONObject.parseObject(
            "{\"content\":\"**Comment**\",\"userCode\":\"forged\",\"topUnit\":\"foreign\"}", IssueCommentRequest.class);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> log = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            PageQueryResult<DevelopTaskLog> result = controller.listFeedbackComments("task", "app", null, page, request);
            assertEquals(List.of(comment), result.getObjList());
            assertSame(page, result.getPageDesc());
            assertSame(comment, controller.addFeedbackComment("task", "app", null, body, request));
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "ordinary-user"), times(2));
            verify(tasks).addFeedbackComment("task", "tenant", "app", "**Comment**", user);
            verifyNoInteractions(groups);
        }
    }

    @Test
    void forgedTenantIsRejectedBeforeAnyFeedbackQuery() {
        stubApplication();
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            assertThrows(ObjectException.class,
                () -> controller.listFeedback("app", "foreign-tenant", false, new PageDesc(1, 20), request));
            assertThrows(ObjectException.class,
                () -> controller.getFeedback("task", "app", "foreign-tenant", request));
            assertThrows(ObjectException.class,
                () -> controller.deleteFeedback("task", "app", "foreign-tenant", request));
            assertThrows(ObjectException.class,
                () -> controller.updateFeedback("task", "app", "foreign-tenant", new IssueFeedbackUpdateRequest(), request));
            assertThrows(ObjectException.class,
                () -> controller.listFeedbackComments("task", "app", "foreign-tenant", new PageDesc(1, 20), request));
            assertThrows(ObjectException.class,
                () -> controller.addFeedbackComment("task", "app", "foreign-tenant", new IssueCommentRequest(), request));
            verifyNoInteractions(tasks);
        }
    }

    @Test
    void nonTenantUserCannotQueryReadOrDeleteFeedback() {
        stubApplication();
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            security.when(() -> SecurityMetadata.assertTenantUser("tenant", "ordinary-user"))
                .thenThrow(new ObjectException(ResponseData.ERROR_FORBIDDEN, "tenant required"));
            assertThrows(ObjectException.class,
                () -> controller.listFeedback("app", null, false, new PageDesc(1, 20), request));
            assertThrows(ObjectException.class, () -> controller.getFeedback("task", "app", null, request));
            assertThrows(ObjectException.class, () -> controller.deleteFeedback("task", "app", null, request));
            assertThrows(ObjectException.class,
                () -> controller.updateFeedback("task", "app", null, new IssueFeedbackUpdateRequest(), request));
            assertThrows(ObjectException.class,
                () -> controller.listFeedbackComments("task", "app", null, new PageDesc(1, 20), request));
            assertThrows(ObjectException.class,
                () -> controller.addFeedbackComment("task", "app", null, new IssueCommentRequest(), request));
            verifyNoInteractions(tasks);
        }
    }

    @Test
    void anonymousUserIsRejectedBeforeApplicationLookup() {
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request))
                .thenThrow(new ObjectException(ResponseData.ERROR_FORBIDDEN, "login required"));
            assertThrows(ObjectException.class,
                () -> controller.listFeedback("app", null, false, new PageDesc(1, 20), request));
            assertThrows(ObjectException.class, () -> controller.getFeedback("task", "app", null, request));
            assertThrows(ObjectException.class, () -> controller.deleteFeedback("task", "app", null, request));
            assertThrows(ObjectException.class,
                () -> controller.updateFeedback("task", "app", null, new IssueFeedbackUpdateRequest(), request));
            assertThrows(ObjectException.class,
                () -> controller.listFeedbackComments("task", "app", null, new PageDesc(1, 20), request));
            assertThrows(ObjectException.class,
                () -> controller.addFeedbackComment("task", "app", null, new IssueCommentRequest(), request));
            verifyNoInteractions(applications, tasks);
        }
    }

    private void stubApplication() {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app");
        application.setTopUnit("tenant");
        when(applications.getApplicationInfoById("app")).thenReturn(application);
    }
}
