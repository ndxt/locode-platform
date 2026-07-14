package net.locode.platform.pm.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.IssueStateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DevelopTaskControllerTest {

    @Mock
    private DevelopTaskManager developTaskManager;

    @Mock
    private ApplicationManager applicationManager;

    @Mock
    private WorkGroupManager workGroupManager;

    @Mock
    private HttpServletRequest request;

    private DevelopTaskController controller;

    @BeforeEach
    void setUp() {
        controller = new DevelopTaskController();
        ReflectionTestUtils.setField(controller, "developTaskManager", developTaskManager);
        ReflectionTestUtils.setField(controller, "applicationManager", applicationManager);
        ReflectionTestUtils.setField(controller, "workGroupManager", workGroupManager);
    }

    @Test
    void developerCanCreateIssueWithAssigneeAndLabels() {
        ApplicationInfo application = application();
        DevelopTaskInfo issue = issue();
        issue.setTaskOfficer("developer02");
        issue.setIssueLabels("bug,need-review");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        when(workGroupManager.getMember("app-a", "developer01")).thenReturn(member("developer01", "developer"));
        when(workGroupManager.getMember("app-a", "developer02")).thenReturn(member("developer02", "projectMember"));
        when(workGroupManager.getMember("tenant-a", "developer01")).thenReturn(null);
        when(developTaskManager.createIssue(same(issue), any(UserInfo.class))).thenAnswer(invocation -> issue);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> operationLog = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("developer01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "developer01")).thenReturn(false);
            web.when(() -> WebOptUtils.getRequestAddr(request)).thenReturn("127.0.0.1");

            DevelopTaskInfo created = controller.createIssue(issue, request);

            assertSame(issue, created);
            assertEquals("tenant-a", issue.getTopUnit());
            assertEquals("app-a", issue.getApplicationId());
            verify(developTaskManager).createIssue(issue, user("developer01"));
        }
    }

    @Test
    void ordinaryMemberCannotCreateIssueWithAssigneeOrLabels() {
        ApplicationInfo application = application();
        DevelopTaskInfo issue = issue();
        issue.setTaskOfficer("developer02");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        when(workGroupManager.getMember("app-a", "member01")).thenReturn(member("member01", "projectMember"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            assertThrows(ObjectException.class, () -> controller.createIssue(issue, request));

            verify(developTaskManager, never()).createIssue(any(), any());
        }
    }

    @Test
    void listMineUsesCurrentUserAndAllDoesNotAddStateFilter() {
        ApplicationInfo application = application();
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        when(workGroupManager.getMember("app-a", "member01")).thenReturn(member("member01", "projectMember"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);
        when(developTaskManager.listIssues(anyMap(), any(PageDesc.class))).thenReturn(List.of(issue()));

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            PageQueryResult<DevelopTaskInfo> result = controller.listIssues("app-a", null, "all", "B", "D",
                "bug", "other-user", "reporter01", 9L, "保存", true, new PageDesc(1, 20), request);

            assertEquals(1, result.getObjList().size());
            ArgumentCaptor<Map<String, Object>> filterCaptor = ArgumentCaptor.forClass(Map.class);
            verify(developTaskManager).listIssues(filterCaptor.capture(), any(PageDesc.class));
            Map<String, Object> filter = filterCaptor.getValue();
            assertEquals("tenant-a", filter.get("topUnit"));
            assertEquals("app-a", filter.get("applicationId"));
            assertFalse(filter.containsKey("taskState"));
            assertEquals("member01", filter.get("taskOfficer"));
            assertEquals("B", filter.get("taskClass"));
            assertEquals("bug", filter.get("label"));
            assertEquals(9L, filter.get("issueNo"));
        }
    }

    @Test
    void ordinaryMemberCannotCloseAnotherIssue() {
        DevelopTaskInfo issue = issue();
        issue.setTaskReporter("reporter01");
        when(developTaskManager.getIssue("task-1")).thenReturn(issue);
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "member01")).thenReturn(member("member01", "projectMember"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);
        IssueStateRequest stateRequest = new IssueStateRequest();
        stateRequest.setTaskState(DevelopTaskInfo.ISSUE_STATE_CLOSED);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            assertThrows(ObjectException.class,
                () -> controller.changeIssueState("task-1", stateRequest, request));

            verify(developTaskManager, never()).changeIssueState(anyString(), anyString(), any());
        }
    }

    @Test
    void reporterCanUpdateOwnOpenIssue() {
        DevelopTaskInfo existing = issue();
        existing.setTaskReporter("reporter01");
        DevelopTaskInfo updateRequest = new DevelopTaskInfo();
        updateRequest.setTaskTitle("更新后的标题");
        updateRequest.setTaskContent("更新后的内容");
        updateRequest.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_TASK);
        updateRequest.setTaskPriority("C");
        when(developTaskManager.getIssue("task-1")).thenReturn(existing);
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "reporter01")).thenReturn(member("reporter01", "projectMember"));
        when(workGroupManager.getMember("tenant-a", "reporter01")).thenReturn(null);
        when(developTaskManager.updateIssue("task-1", updateRequest, user("reporter01"))).thenReturn(existing);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> operationLog = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("reporter01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "reporter01")).thenReturn(false);
            web.when(() -> WebOptUtils.getRequestAddr(request)).thenReturn("127.0.0.1");

            DevelopTaskInfo updated = controller.updateIssue("task-1", updateRequest, request);

            assertSame(existing, updated);
            verify(developTaskManager).updateIssue("task-1", updateRequest, user("reporter01"));
        }
    }

    private static ApplicationInfo application() {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-a");
        application.setTopUnit("tenant-a");
        return application;
    }

    private static DevelopTaskInfo issue() {
        DevelopTaskInfo issue = new DevelopTaskInfo();
        issue.setTaskId("task-1");
        issue.setApplicationId("app-a");
        issue.setTopUnit("tenant-a");
        issue.setTaskTitle("Issue 标题");
        issue.setTaskState(DevelopTaskInfo.ISSUE_STATE_OPEN);
        return issue;
    }

    private static WorkGroup member(String userCode, String roleCode) {
        WorkGroup member = new WorkGroup();
        member.setGroupId("app-a");
        member.setUserCode(userCode);
        member.setRoleCode(roleCode);
        member.setTopUnit("tenant-a");
        return member;
    }

    private static UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }
}
