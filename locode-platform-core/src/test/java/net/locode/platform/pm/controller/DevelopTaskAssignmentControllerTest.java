package net.locode.platform.pm.controller;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.IssueAssigneeRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DevelopTaskAssignmentControllerTest {
    @Mock private DevelopTaskManager tasks;
    @Mock private ApplicationManager applications;
    @Mock private WorkGroupManager groups;
    @Mock private HttpServletRequest request;

    private DevelopTaskController controller;

    @BeforeEach
    void setUp() {
        controller = new DevelopTaskController();
        ReflectionTestUtils.setField(controller, "developTaskManager", tasks);
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        ReflectionTestUtils.setField(controller, "workGroupManager", groups);
    }

    @ParameterizedTest
    @CsvSource({"member,member", "member,manager", "manager,member", "manager,manager"})
    void allProjectParticipantsCanAssignOrCreateWithAnyProjectAssignee(String callerRole, String targetRole) {
        DevelopTaskInfo existing = stubScope(callerRole);
        when(groups.getMember("app", "target")).thenReturn(member("target", targetRole));
        when(tasks.assignIssue(eq("task"), eq("target"), any())).thenReturn(existing);
        DevelopTaskInfo created = issue();
        created.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        created.setTaskOfficer("target");
        when(tasks.createIssue(same(created), any())).thenReturn(created);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> log = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());

            assertTrue(controller.getIssueCapabilities("app", null, request).getBooleanValue("canAssign"));
            boolean canManage = true;
            assertEquals(canManage, controller.getIssueCapabilities("app", null, request).getBooleanValue("canEditAny"));
            assertEquals(canManage, controller.getIssueCapabilities("app", null, request).getBooleanValue("canManageLabels"));
            assertEquals(canManage, controller.getIssueCapabilities("app", null, request).getBooleanValue("canChangeState"));
            assertEquals(canManage, controller.getIssueCapabilities("app", null, request).getBooleanValue("canCreateBlank"));
            assertSame(existing, controller.assignIssue("task", target("target"), request));
            assertSame(created, controller.createIssue(created, request));

            verify(tasks).assignIssue("task", "target", user());
            verify(tasks).createIssue(created, user());
        }
    }

    @Test
    void participantInAnotherProjectCannotBeAssigneeInThisProject() {
        stubScope("member");
        when(groups.getMember("app", "target")).thenReturn(null);
        DevelopTaskInfo created = issue();
        created.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        created.setTaskOfficer("target");
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());

            assertThrows(ObjectException.class, () -> controller.assignIssue("task", target("target"), request));
            assertThrows(ObjectException.class, () -> controller.createIssue(created, request));

            verify(groups, atLeastOnce()).getMember("app", "target");
            verify(tasks, never()).assignIssue(anyString(), any(), any());
            verify(tasks, never()).createIssue(any(), any());
        }
    }

    @Test
    void nonProjectMemberCannotSetOrClearAssignee() {
        stubScope(null);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());

            assertThrows(ObjectException.class, () -> controller.getIssueCapabilities("app", null, request));
            assertThrows(ObjectException.class, () -> controller.assignIssue("task", target("target"), request));
            assertThrows(ObjectException.class, () -> controller.assignIssue("task", null, request));
            DevelopTaskInfo feedback = issue();
            feedback.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
            feedback.setTaskOfficer("target");
            assertThrows(ObjectException.class, () -> controller.createIssue(feedback, request));

            verify(groups, never()).getMember("app", "target");
            verify(tasks, never()).assignIssue(anyString(), any(), any());
            verify(tasks, never()).createIssue(any(), any());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"developer", "projectMember", "unknown"})
    void retiredOrUnknownRolesDoNotGrantProjectIssueAccess(String callerRole) {
        stubScope(callerRole);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());
            assertThrows(ObjectException.class, () -> controller.getIssueCapabilities("app", null, request));
            assertThrows(ObjectException.class, () -> controller.assignIssue("task", target("target"), request));
            verify(tasks, never()).assignIssue(anyString(), any(), any());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"developer", "projectMember", "unknown"})
    void assigneeMustHaveACurrentProjectGroupRole(String targetRole) {
        stubScope("member");
        when(groups.getMember("app", "target")).thenReturn(member("target", targetRole));
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());
            assertThrows(ObjectException.class, () -> controller.assignIssue("task", target("target"), request));
            verify(tasks, never()).assignIssue(anyString(), any(), any());
        }
    }

    @Test
    void nonProjectMemberCannotEditLabelsStateOrCreateBlankIssues() {
        stubScope(null);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());

            assertThrows(ObjectException.class, () -> controller.updateIssue("task", issue(), request));
            assertThrows(ObjectException.class, () -> controller.updateIssueLabels("task", null, request));
            assertThrows(ObjectException.class, () -> controller.changeIssueState("task", null, request));
            assertThrows(ObjectException.class, () -> controller.createIssue(issue(), request));
            DevelopTaskInfo customLabels = issue();
            customLabels.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
            customLabels.setIssueLabels("bug,custom");
            assertThrows(ObjectException.class, () -> controller.createIssue(customLabels, request));

            verify(tasks, never()).updateIssue(anyString(), any(), any());
            verify(tasks, never()).updateIssueLabels(anyString(), any(), any());
            verify(tasks, never()).changeIssueState(anyString(), any(), any());
            verify(tasks, never()).createIssue(any(), any());
        }
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void ordinaryProjectMemberCanClearAssigneeWithoutTargetMembershipLookup(String targetCode) {
        DevelopTaskInfo existing = stubScope("member");
        when(tasks.assignIssue(eq("task"), eq(targetCode), any())).thenReturn(existing);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> log = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());

            assertSame(existing, controller.assignIssue("task", target(targetCode), request));

            verify(tasks).assignIssue("task", targetCode, user());
            verify(groups, never()).getMember("app", targetCode);
        }
    }

    @Test
    void ordinaryProjectMemberCanClearAssigneeWithAnEmptyRequest() {
        DevelopTaskInfo existing = stubScope("member");
        when(tasks.assignIssue(eq("task"), isNull(), any())).thenReturn(existing);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> log = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user());

            assertSame(existing, controller.assignIssue("task", null, request));

            verify(tasks).assignIssue("task", null, user());
        }
    }

    private DevelopTaskInfo stubScope(String callerRole) {
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("app");
        app.setTopUnit("tenant");
        when(applications.getApplicationInfoById("app")).thenReturn(app);
        when(groups.getMember("tenant", "caller")).thenReturn(null);
        when(groups.getMember("app", "caller")).thenReturn(callerRole == null ? null : member("caller", callerRole));
        DevelopTaskInfo existing = issue();
        when(tasks.getIssue("task")).thenReturn(existing);
        return existing;
    }

    private static DevelopTaskInfo issue() {
        DevelopTaskInfo issue = new DevelopTaskInfo();
        issue.setTaskId("task");
        issue.setTaskTitle("Issue");
        issue.setApplicationId("app");
        issue.setTopUnit("tenant");
        issue.setTaskState("O");
        issue.setTaskReporter("another-reporter");
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BLANK);
        return issue;
    }

    private static WorkGroup member(String userCode, String roleCode) {
        WorkGroup member = new WorkGroup();
        member.setGroupId("app");
        member.setTopUnit("tenant");
        member.setUserCode(userCode);
        member.setRoleCode(roleCode);
        return member;
    }

    private static UserInfo user() {
        UserInfo user = new UserInfo();
        user.setUserCode("caller");
        return user;
    }

    private static IssueAssigneeRequest target(String userCode) {
        IssueAssigneeRequest target = new IssueAssigneeRequest();
        target.setUserCode(userCode);
        return target;
    }
}
