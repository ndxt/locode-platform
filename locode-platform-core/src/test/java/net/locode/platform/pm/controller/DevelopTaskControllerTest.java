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
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMap;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.IssueStateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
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
        when(workGroupManager.getMember("app-a", "developer01")).thenReturn(member("developer01", "member"));
        when(workGroupManager.getMember("app-a", "developer02")).thenReturn(member("developer02", "member"));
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
    void tenantUserWithoutProjectMembershipCannotCreateIssueWithFreeLabels() {
        ApplicationInfo application = application();
        DevelopTaskInfo issue = issue();
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        issue.setIssueLabels("bug,custom");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        when(workGroupManager.getMember("app-a", "member01")).thenReturn(null);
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
    void tenantUserWithoutProjectMembershipCanCreateStandardTemplateIssue() {
        DevelopTaskInfo issue = issue();
        issue.setTopUnit(null);
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        issue.setTaskContent("## 问题描述\n保存失败\n\n## 复现步骤\n点击保存\n\n"
            + "## 期望结果\n保存成功\n\n## 实际结果\n提示失败");
        issue.setIssueLabels("bug");
        UserUnit tenantMembership = new UserUnit();
        tenantMembership.setUserCode("tenant-user");
        tenantMembership.setTopUnit("tenant-a");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(developTaskManager.createIssue(same(issue), any(UserInfo.class))).thenAnswer(invocation -> issue);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> operationLog = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));
            repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant-a", "tenant-user"))
                .thenReturn(List.of(tenantMembership));
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "tenant-user"))
                .thenCallRealMethod();

            DevelopTaskInfo created = controller.createIssue(issue, request);

            assertSame(issue, created);
            assertEquals("tenant-a", created.getTopUnit());
            assertNull(created.getIssueLabels());
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "tenant-user"));
            verify(workGroupManager).getMember("app-a", "tenant-user");
            verify(developTaskManager).createIssue(issue, user("tenant-user"));
            verify(applicationManager, never()).checkApplicationDeveloper(any(ApplicationInfo.class), anyString());
        }
    }

    @Test
    void userOutsideApplicationTenantIsRejectedBeforeProjectRoleChecks() {
        DevelopTaskInfo issue = issue();
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("outsider"));
            repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant-a", "outsider"))
                .thenReturn(List.of());
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "outsider"))
                .thenCallRealMethod();

            ObjectException forbidden = assertThrows(ObjectException.class,
                () -> controller.createIssue(issue, request));
            assertEquals(ResponseData.ERROR_FORBIDDEN, forbidden.getExceptionCode());
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "outsider"));
            verifyNoInteractions(workGroupManager, developTaskManager);
        }
    }

    @Test
    void createRejectsIncorrectApplicationTenantBeforeTenantAuthorization() {
        DevelopTaskInfo issue = issue();
        issue.setTopUnit("another-tenant");
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));

            assertThrows(ObjectException.class, () -> controller.createIssue(issue, request));

            security.verifyNoInteractions();
            verifyNoInteractions(workGroupManager, developTaskManager);
        }
    }

    @Test
    void tenantUserWithoutProjectMembershipStillCannotReadIssueMetadata() {
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));

            assertThrows(ObjectException.class,
                () -> controller.getIssueCapabilities("app-a", null, request));
            assertThrows(ObjectException.class,
                () -> controller.listLabelSuggestions("app-a", null, request));
            assertThrows(ObjectException.class,
                () -> controller.countIssues("app-a", null, request));
            assertThrows(ObjectException.class,
                () -> controller.getIssueStats("app-a", null, "O", 30, request));
            assertThrows(ObjectException.class,
                () -> controller.listIssues("app-a", null, "O", null, null, null, null,
                    null, null, null, null, null, new PageDesc(1, 20), request));

            verifyNoInteractions(developTaskManager);
        }
    }

    @Test
    void tenantUserWithoutProjectMembershipStillCannotReadOrChangeOwnIssue() {
        DevelopTaskInfo issue = issue();
        issue.setTaskReporter("tenant-user");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(developTaskManager.getIssue("task-1")).thenReturn(issue);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));

            assertThrows(ObjectException.class, () -> controller.getIssue("task-1", request));
            assertThrows(ObjectException.class, () -> controller.updateIssue("task-1", issue(), request));
            assertThrows(ObjectException.class, () -> controller.changeIssueState("task-1", null, request));
            assertThrows(ObjectException.class, () -> controller.assignIssue("task-1", null, request));
            assertThrows(ObjectException.class, () -> controller.updateIssueLabels("task-1", null, request));
            assertThrows(ObjectException.class,
                () -> controller.listIssueComments("task-1", new PageDesc(1, 20), request));
            assertThrows(ObjectException.class, () -> controller.addIssueComment("task-1", null, request));

            verify(developTaskManager, never()).updateIssue(anyString(), any(), any());
            verify(developTaskManager, never()).changeIssueState(anyString(), any(), any());
            verify(developTaskManager, never()).assignIssue(anyString(), any(), any());
            verify(developTaskManager, never()).updateIssueLabels(anyString(), any(), any());
            verify(developTaskManager, never()).listIssueComments(anyString(), any());
            verify(developTaskManager, never()).addIssueComment(anyString(), any(), any());
        }
    }

    @Test
    void tenantUserWithoutProjectMembershipMustUseStandardTemplateAndCannotAddFreeLabels() {
        ApplicationInfo application = application();
        DevelopTaskInfo issue = issue();
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        issue.setIssueLabels("bug");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        when(workGroupManager.getMember("app-a", "member01"))
            .thenReturn(null);
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);
        when(developTaskManager.createIssue(same(issue), any(UserInfo.class))).thenAnswer(invocation -> issue);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> operationLog = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);
            web.when(() -> WebOptUtils.getRequestAddr(request)).thenReturn("127.0.0.1");

            controller.createIssue(issue, request);

            assertNull(issue.getIssueLabels());
            verify(developTaskManager).createIssue(issue, user("member01"));
        }

        DevelopTaskInfo blank = issue();
        blank.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BLANK);
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            assertThrows(ObjectException.class, () -> controller.createIssue(blank, request));
        }

        DevelopTaskInfo customLabel = issue();
        customLabel.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_TASK);
        customLabel.setIssueLabels("task,custom");
        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            assertThrows(ObjectException.class, () -> controller.createIssue(customLabel, request));
        }
    }

    @Test
    void listMineUsesCurrentUserAndAllDoesNotAddStateFilter() {
        ApplicationInfo application = application();
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        when(workGroupManager.getMember("app-a", "member01")).thenReturn(member("member01", "member"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);
        when(developTaskManager.listIssues(anyMap(), any(PageDesc.class))).thenReturn(List.of(issue()));

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            PageQueryResult<DevelopTaskInfo> result = controller.listIssues("app-a", null, "all", "B", "D",
                "bug", "other-user", "reporter01", 9L, "保存", true, false,
                new PageDesc(1, 20), request);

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
    void memberCanCloseAnotherIssue() {
        DevelopTaskInfo issue = issue();
        issue.setTaskReporter("reporter01");
        when(developTaskManager.getIssue("task-1")).thenReturn(issue);
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "member01")).thenReturn(member("member01", "member"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);
        when(developTaskManager.changeIssueState("task-1", DevelopTaskInfo.ISSUE_STATE_CLOSED, user("member01")))
            .thenReturn(issue);
        IssueStateRequest stateRequest = new IssueStateRequest();
        stateRequest.setTaskState(DevelopTaskInfo.ISSUE_STATE_CLOSED);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<WebOptUtils> web = mockStatic(WebOptUtils.class);
             MockedStatic<OperationLogCenter> operationLog = mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            assertSame(issue, controller.changeIssueState("task-1", stateRequest, request));
            verify(developTaskManager).changeIssueState("task-1", DevelopTaskInfo.ISSUE_STATE_CLOSED, user("member01"));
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
        when(workGroupManager.getMember("app-a", "reporter01")).thenReturn(member("reporter01", "member"));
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

    @Test
    void capabilitiesReflectProjectDeveloperRole() {
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "developer01"))
            .thenReturn(member("developer01", "member"));
        when(workGroupManager.getMember("tenant-a", "developer01")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("developer01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "developer01")).thenReturn(false);

            JSONObject capabilities = controller.getIssueCapabilities("app-a", null, request);

            assertTrue(capabilities.getBooleanValue("canCreate"));
            assertTrue(capabilities.getBooleanValue("canComment"));
            assertTrue(capabilities.getBooleanValue("canEditAny"));
            assertTrue(capabilities.getBooleanValue("canAssign"));
            assertEquals("member", capabilities.getString("projectRole"));
        }
    }

    @Test
    void capabilitiesGrantAllIssueManagementToProjectMember() {
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "member01"))
            .thenReturn(member("member01", "member"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            JSONObject capabilities = controller.getIssueCapabilities("app-a", null, request);

            assertTrue(capabilities.getBooleanValue("canCreate"));
            assertTrue(capabilities.getBooleanValue("canComment"));
            assertTrue(capabilities.getBooleanValue("canEditAny"));
            assertTrue(capabilities.getBooleanValue("canAssign"));
            assertTrue(capabilities.getBooleanValue("canManageLabels"));
            assertTrue(capabilities.getBooleanValue("canChangeState"));
            assertTrue(capabilities.getBooleanValue("canCreateBlank"));
        }
    }

    @Test
    void capabilitiesAllowProjectManager() {
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "manager01"))
            .thenReturn(member("manager01", ConstValueRepo.GROUP_ROLE_MANAGER));
        when(workGroupManager.getMember("tenant-a", "manager01")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("manager01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "manager01")).thenReturn(false);

            JSONObject capabilities = controller.getIssueCapabilities("app-a", null, request);

            assertTrue(capabilities.getBooleanValue("canEditAny"));
            assertTrue(capabilities.getBooleanValue("canAssign"));
            assertTrue(capabilities.getBooleanValue("canManageLabels"));
            assertTrue(capabilities.getBooleanValue("canChangeState"));
            assertTrue(capabilities.getBooleanValue("canCreateBlank"));
        }
    }

    @Test
    void capabilitiesAllowTenantAdminWithoutProjectMembership() {
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "admin01")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("admin01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "admin01")).thenReturn(true);

            JSONObject capabilities = controller.getIssueCapabilities("app-a", null, request);

            assertEquals(ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, capabilities.getString("projectRole"));
            assertTrue(capabilities.getBooleanValue("canEditAny"));
            assertTrue(capabilities.getBooleanValue("canAssign"));
            assertTrue(capabilities.getBooleanValue("canManageLabels"));
            assertTrue(capabilities.getBooleanValue("canChangeState"));
            assertTrue(capabilities.getBooleanValue("canCreateBlank"));
        }
    }

    @Test
    void nonMemberCannotReadCapabilitiesOrStats() {
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "outsider")).thenReturn(null);
        when(workGroupManager.getMember("tenant-a", "outsider")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("outsider"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "outsider")).thenReturn(false);

            assertThrows(ObjectException.class,
                () -> controller.getIssueCapabilities("app-a", null, request));
            assertThrows(ObjectException.class,
                () -> controller.getIssueStats("app-a", null, "O", 30, request));
            verify(developTaskManager, never()).getIssueStats(anyString(), anyString(), anyString(), anyInt(), anyString());
        }
    }

    @Test
    void statsAreScopedToResolvedApplicationAndCurrentUser() {
        JSONObject expected = new JSONObject();
        expected.put("days", 30);
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        when(workGroupManager.getMember("app-a", "member01"))
            .thenReturn(member("member01", "member"));
        when(workGroupManager.getMember("tenant-a", "member01")).thenReturn(null);
        when(developTaskManager.getIssueStats("tenant-a", "app-a", "O", 30, "member01"))
            .thenReturn(expected);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("member01"));
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "member01")).thenReturn(false);

            assertSame(expected, controller.getIssueStats("app-a", null, "O", 30, request));
        }
    }

    @Test
    void commentUserCodeMapsToUserNameDictionaryField() throws NoSuchFieldException {
        DictionaryMap dictionaryMap = DevelopTaskLog.class.getDeclaredField("userCode")
            .getAnnotation(DictionaryMap.class);

        assertNotNull(dictionaryMap);
        assertArrayEquals(new String[]{"userCode"}, dictionaryMap.value());
        assertArrayEquals(new String[]{"userName"}, dictionaryMap.fieldName());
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
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BLANK);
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
