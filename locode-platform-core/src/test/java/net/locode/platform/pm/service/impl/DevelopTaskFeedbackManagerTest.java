package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.pm.dao.DevelopTaskInfoDao;
import net.locode.platform.pm.dao.DevelopTaskLogDao;
import net.locode.platform.pm.dto.IssueFeedbackUpdateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DevelopTaskFeedbackManagerTest {
    @Mock private DevelopTaskInfoDao tasks;
    @Mock private DevelopTaskLogDao logs;

    private DevelopTaskManagerImpl manager;
    private UserInfo user;
    private DevelopTaskInfo issue;
    private DevelopTaskLog metadata;

    @BeforeEach
    void setUp() {
        manager = new DevelopTaskManagerImpl();
        ReflectionTestUtils.setField(manager, "developTaskInfoDao", tasks);
        ReflectionTestUtils.setField(manager, "developTaskLogDao", logs);
        user = new UserInfo();
        user.setUserCode("reporter");
        issue = new DevelopTaskInfo();
        issue.setTaskId("task");
        issue.setTopUnit("tenant");
        issue.setApplicationId("app");
        issue.setTaskReporter("reporter");
        issue.setTaskState("O");
        issue.setTaskClass("F");
        issue.setTaskTitle("Original title");
        issue.setTaskPriority("C");
        issue.setTaskContent("<!-- locode-issue-template:feature@1 -->\n\n## Feature\nOriginal body");
        issue.setModuleId("module");
        issue.setOptMethod("method");
        issue.setIssueTemplateId("feature");
    }

    @Test
    void ownFeedbackUpdateWhitelistsFieldsAndPreservesTemplateLabelsNumberAndAudit() {
        stubIssue();
        Date created = JSONObject.parseObject(metadata.getLogContent()).getDate("createTime");
        String malicious = "{\"taskTitle\":\"Updated\",\"taskContent\":\"<!-- locode-issue-template:bug@2 -->\\n\\nOnly description\","
            + "\"taskPriority\":\"D\",\"taskOfficer\":\"attacker\",\"taskReporter\":\"attacker\","
            + "\"topUnit\":\"other-tenant\",\"applicationId\":\"other-app\",\"taskState\":\"C\","
            + "\"taskClass\":\"B\",\"issueLabels\":\"custom\",\"issueTemplateId\":\"bug\",\"issueNo\":99}";
        IssueFeedbackUpdateRequest request = JSONObject.parseObject(malicious, IssueFeedbackUpdateRequest.class);
        Date deadline = new Date();
        request.setDeadlineTime(deadline);
        when(tasks.updateOwnUnassignedFeedback(issue, "reporter")).thenReturn(1);

        DevelopTaskInfo updated = manager.updateFeedback("task", "tenant", "app", request, user);

        assertSame(issue, updated);
        assertEquals("Updated", updated.getTaskTitle());
        assertEquals("<!-- locode-issue-template:feature@1 -->\n\nOnly description", updated.getTaskContent());
        assertEquals("D", updated.getTaskPriority());
        assertEquals(deadline, updated.getDeadlineTime());
        assertEquals("tenant", updated.getTopUnit());
        assertEquals("app", updated.getApplicationId());
        assertEquals("reporter", updated.getTaskReporter());
        assertNull(updated.getTaskOfficer());
        assertEquals("O", updated.getTaskState());
        assertEquals("F", updated.getTaskClass());
        assertEquals("feature", updated.getIssueTemplateId());
        assertEquals("feature,triage", updated.getIssueLabels());
        assertEquals(12L, updated.getIssueNo());
        assertEquals("module", updated.getModuleId());
        assertEquals("method", updated.getOptMethod());
        assertEquals(created, updated.getCreateTime());
        assertEquals("reporter", updated.getLastUpdator());
        JSONObject savedMetadata = JSONObject.parseObject(metadata.getLogContent());
        assertEquals(created, savedMetadata.getDate("createTime"));
        assertEquals(List.of("feature", "triage"), savedMetadata.getJSONArray("labels").toJavaList(String.class));
        assertEquals(12L, savedMetadata.getLongValue("issueNo"));
        verify(logs).updateIssueMetadata(metadata);
        verify(tasks, never()).updateIssue(any());
        verify(tasks, never()).updateIssueAssignee(any());
        verify(tasks, never()).updateIssueState(any());
    }

    @Test
    void ownFeedbackWithNoTemplateCannotAddTemplateThroughBodyAndMayClearBodyOrDeadline() {
        issue.setTaskContent("Original blank body");
        issue.setIssueTemplateId(null);
        issue.setDeadlineTime(new Date());
        stubIssue();
        IssueFeedbackUpdateRequest request = updateRequest();
        request.setTaskContent("<!-- locode-issue-template:bug@2 -->");
        when(tasks.updateOwnUnassignedFeedback(issue, "reporter")).thenReturn(1);

        manager.updateFeedback("task", "tenant", "app", request, user);

        assertEquals("", issue.getTaskContent());
        assertNull(issue.getDeadlineTime());
        assertNull(issue.getIssueTemplateId());
        assertEquals("F", issue.getTaskClass());
    }

    @ParameterizedTest
    @CsvSource({"C,", "O,developer"})
    void assignedOrClosedOwnFeedbackCannotBeEdited(String state, String assignee) {
        issue.setTaskState(state);
        issue.setTaskOfficer(assignee);
        stubIssue();

        assertThrows(ObjectException.class,
            () -> manager.updateFeedback("task", "tenant", "app", updateRequest(), user));

        verify(tasks, never()).updateOwnUnassignedFeedback(any(), anyString());
        verify(logs, never()).updateIssueMetadata(any());
    }

    @Test
    void assignmentClosingOrDeletionBetweenReadAndWriteRejectsEditWithoutMetadataMutation() {
        stubIssue();
        String originalMetadata = metadata.getLogContent();
        when(tasks.updateOwnUnassignedFeedback(issue, "reporter")).thenReturn(0);

        assertThrows(ObjectException.class,
            () -> manager.updateFeedback("task", "tenant", "app", updateRequest(), user));

        assertEquals(originalMetadata, metadata.getLogContent());
        verify(logs, never()).updateIssueMetadata(any());
        verify(logs, never()).saveIssueComment(any());
    }

    @Test
    void feedbackUpdateRetainsTitleAndPriorityValidationWithoutRequiringTemplateSections() {
        stubIssue();
        assertThrows(ObjectException.class, () -> manager.updateFeedback("task", "tenant", "app", null, user));
        IssueFeedbackUpdateRequest request = updateRequest();
        request.setTaskTitle(" ");
        assertThrows(ObjectException.class, () -> manager.updateFeedback("task", "tenant", "app", request, user));
        request.setTaskTitle("Valid title");
        request.setTaskPriority("invalid");
        assertThrows(ObjectException.class, () -> manager.updateFeedback("task", "tenant", "app", request, user));
        verify(tasks, never()).updateOwnUnassignedFeedback(any(), anyString());
        verify(logs, never()).updateIssueMetadata(any());
    }

    @ParameterizedTest
    @CsvSource({"other-tenant,app,reporter", "tenant,other-app,reporter", "tenant,app,other-reporter"})
    void updateAndCommentsRejectOtherOwnerApplicationOrTenant(String tenant, String app, String reporter) {
        stubIssue(true, false);
        UserInfo actor = new UserInfo();
        actor.setUserCode(reporter);
        assertThrows(ObjectException.class,
            () -> manager.updateFeedback("task", tenant, app, updateRequest(), actor));
        assertThrows(ObjectException.class,
            () -> manager.listFeedbackComments("task", tenant, app, reporter, new PageDesc(1, 20)));
        assertThrows(ObjectException.class,
            () -> manager.addFeedbackComment("task", tenant, app, "Comment", actor));
        verify(tasks, never()).updateOwnUnassignedFeedback(any(), anyString());
        verify(tasks, never()).updateIssueActivity(any());
        verify(logs, never()).listIssueComments(anyString(), any());
        verify(logs, never()).saveIssueComment(any());
        verify(logs, never()).updateIssueMetadata(any());
    }

    @ParameterizedTest
    @CsvSource({"O,developer", "C,developer", "C,"})
    void ownAssignedOrClosedFeedbackAllowsReadingAndAddingMarkdownComments(String state, String assignee) {
        issue.setTaskState(state);
        issue.setTaskOfficer(assignee);
        stubIssue(true, true);
        PageDesc page = new PageDesc(1, 20);
        DevelopTaskLog developerReply = new DevelopTaskLog();
        developerReply.setUserCode("developer");
        developerReply.setLogContent("Reply");
        when(logs.listIssueComments("task", page)).thenReturn(List.of(developerReply));
        assertEquals(List.of(developerReply),
            manager.listFeedbackComments("task", "tenant", "app", "reporter", page));

        DevelopTaskLog saved = manager.addFeedbackComment("task", "tenant", "app", "**Still occurs**", user);

        assertEquals("reporter", saved.getUserCode());
        assertEquals("tenant", saved.getTopUnit());
        assertEquals("app", saved.getApplicationId());
        assertEquals("task", saved.getTaskId());
        assertEquals("M", saved.getLogType());
        assertEquals("**Still occurs**", saved.getLogContent());
        assertNotNull(saved.getLogId());
        assertNotNull(saved.getLogTime());
        assertEquals(state, issue.getTaskState());
        assertEquals(assignee, issue.getTaskOfficer());
        verify(logs).saveIssueComment(saved);
        verify(tasks).updateIssueActivity(issue);
        verify(logs).updateIssueMetadata(metadata);
        verify(tasks, never()).updateIssueState(any());
        verify(tasks, never()).updateIssueAssignee(any());
    }

    @Test
    void emptyOwnFeedbackCommentCannotBePersisted() {
        stubIssue(true, true);
        assertThrows(ObjectException.class,
            () -> manager.addFeedbackComment("task", "tenant", "app", "  ", user));
        verify(logs, never()).saveIssueComment(any());
        verify(logs, never()).updateIssueMetadata(any());
    }

    private void stubIssue() {
        stubIssue(false, true);
    }

    private void stubIssue(boolean read, boolean write) {
        metadata = new DevelopTaskLog();
        metadata.setLogId("metadata");
        metadata.setTaskId("task");
        metadata.setTopUnit("tenant");
        metadata.setApplicationId("app");
        metadata.setLogType("I");
        metadata.setLogTime(new Date());
        metadata.setUserCode("reporter");
        JSONObject content = new JSONObject();
        content.put("version", 1);
        content.put("issueNo", 12L);
        content.put("createTime", new Date(System.currentTimeMillis() - 60_000L));
        JSONArray labels = new JSONArray();
        labels.addAll(List.of("feature", "triage"));
        content.put("labels", labels);
        metadata.setLogContent(content.toJSONString());
        if (read) {
            when(tasks.getTask("task")).thenReturn(issue);
        }
        if (write) {
            when(tasks.getOwnFeedbackForUpdate("task", "tenant", "app", "reporter")).thenReturn(issue);
        }
        when(logs.listIssueMetadata("task")).thenReturn(List.of(metadata));
        when(logs.countIssueComments("task")).thenReturn(0);
    }

    private IssueFeedbackUpdateRequest updateRequest() {
        IssueFeedbackUpdateRequest request = new IssueFeedbackUpdateRequest();
        request.setTaskTitle("Updated");
        request.setTaskContent("Only description");
        request.setTaskPriority("C");
        return request;
    }
}
