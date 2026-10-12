package net.locode.platform.workflow.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.service.FlowTaskQueryService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class FlowTaskControllerPersonalTasksTest {

    private FlowTaskController controller;
    private FlowTaskQueryService taskQuery;
    private HttpServletRequest request;
    private UserInfo currentUser;
    private PageDesc page;

    @BeforeEach
    void setUp() {
        controller = new FlowTaskController();
        taskQuery = Mockito.mock(FlowTaskQueryService.class);
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        request = Mockito.mock(HttpServletRequest.class);
        page = new PageDesc();
        ReflectionTestUtils.setField(controller, "flowTaskQueryService", taskQuery);
        ReflectionTestUtils.setField(controller, "applicationManager", applications);

        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("application-a");
        application.setTopUnit("tenant-a");
        Mockito.when(applications.getApplicationInfoById("application-a")).thenReturn(application);
        Mockito.when(taskQuery.listUserAllTask(Mockito.anyMap(), Mockito.same(page))).thenReturn(List.of());
        currentUser = new UserInfo();
        currentUser.setUserCode("current-user");
    }

    @Test
    void authenticatedIdentityAndApplicationOverwriteCallerScope() {
        Mockito.when(request.getParameterMap()).thenReturn(Map.of(
            "userCode", new String[]{"other-user", "another-user"},
            "topUnit", new String[]{"other-tenant"},
            "applicationId", new String[]{"other-application"},
            "flowInstId", new String[]{"selected-flow"}));

        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(currentUser);
            session.when(() -> SessionDataUtils.assertGetSessionUserCode(request)).thenReturn("current-user");

            controller.listUserAllTask("application-a", page, request);

            Map<String, Object> filter = queriedFilter();
            Assertions.assertEquals("current-user", filter.get("userCode"));
            Assertions.assertEquals("tenant-a", filter.get("topUnit"));
            Assertions.assertEquals("application-a", filter.get("applicationId"));
            Assertions.assertEquals("selected-flow", filter.get("flowInstId"));
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "current-user"));
        }
    }

    @Test
    void missingCallerUserCodeStillQueriesAuthenticatedUser() {
        Mockito.when(request.getParameterMap()).thenReturn(Map.of());
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(currentUser);
            session.when(() -> SessionDataUtils.assertGetSessionUserCode(request)).thenReturn("current-user");

            controller.listUserAllTask("application-a", page, request);

            Assertions.assertEquals("current-user", queriedFilter().get("userCode"));
        }
    }

    @Test
    void deniedApplicationDoesNotQueryTasks() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(currentUser);
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "current-user"))
                .thenThrow(new ObjectException(ResponseData.ERROR_FORBIDDEN, "forbidden"));

            ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> controller.listUserAllTask("application-a", page, request));

            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, error.getExceptionCode());
            Mockito.verifyNoInteractions(taskQuery);
        }
    }

    @Test
    void missingAuthenticationDoesNotQueryTasks() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request))
                .thenThrow(new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN, "not logged in"));

            ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> controller.listUserAllTask("application-a", page, request));

            Assertions.assertEquals(ResponseData.ERROR_USER_NOT_LOGIN, error.getExceptionCode());
            Mockito.verifyNoInteractions(taskQuery);
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> queriedFilter() {
        ArgumentCaptor<Map<String, Object>> filter = ArgumentCaptor.forClass(Map.class);
        Mockito.verify(taskQuery).listUserAllTask(filter.capture(), Mockito.same(page));
        return filter.getValue();
    }
}
