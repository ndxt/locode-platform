package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.pm.dao.DevelopTaskInfoDao;
import net.locode.platform.pm.dao.DevelopTaskLogDao;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DevelopTaskManagerImplTest {

    @Mock
    private DevelopTaskInfoDao developTaskInfoDao;

    @Mock
    private DevelopTaskLogDao developTaskLogDao;

    @Mock
    private OptFlowNoInfoManager optFlowNoInfoManager;

    private DevelopTaskManagerImpl developTaskManager;

    @BeforeEach
    void setUp() {
        developTaskManager = new DevelopTaskManagerImpl();
        ReflectionTestUtils.setField(developTaskManager, "developTaskInfoDao", developTaskInfoDao);
        ReflectionTestUtils.setField(developTaskManager, "developTaskLogDao", developTaskLogDao);
        ReflectionTestUtils.setField(developTaskManager, "optFlowNoInfoManager", optFlowNoInfoManager);
    }

    @Test
    void createIssueInitializesIssueFieldsAndNormalizesLabels() {
        DevelopTaskInfo issue = issue("修复保存问题");
        issue.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_BUG);
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        issue.setTaskContent(bugContent());
        issue.setTaskOfficer("developer01");
        issue.setIssueLabels("bug, need-review,bug");
        when(optFlowNoInfoManager.assignNextLsh("app-a", "PM_ISSUE")).thenReturn(42L);

        DevelopTaskInfo created = developTaskManager.createIssue(issue, user("reporter01"));

        assertSame(issue, created);
        assertNotNull(created.getTaskId());
        assertEquals(42L, created.getIssueNo());
        assertEquals(DevelopTaskInfo.ISSUE_STATE_OPEN, created.getTaskState());
        assertEquals(DevelopTaskInfo.ISSUE_CLASS_BUG, created.getTaskClass());
        assertEquals("C", created.getTaskPriority());
        assertEquals("bug,need-review", created.getIssueLabels());
        assertTrue(created.getTaskContent().startsWith("<!-- locode-issue-template:bug@2 -->"));
        assertEquals("reporter01", created.getTaskReporter());
        assertEquals("reporter01", created.getLastUpdator());
        assertNotNull(created.getAssignTime());
        assertNotNull(created.getCreateTime());
        assertNotNull(created.getLastUpdateTime());
        verify(developTaskInfoDao).saveIssue(issue);
    }

    @Test
    void createIssueRetriesWithANewNumberAfterDuplicateKey() {
        DevelopTaskInfo issue = issue("并发创建");
        when(optFlowNoInfoManager.assignNextLsh("app-a", "PM_ISSUE")).thenReturn(7L, 8L);
        doThrow(new DuplicateKeyException("duplicate issue number"))
            .doNothing().when(developTaskInfoDao).saveIssue(issue);

        DevelopTaskInfo created = developTaskManager.createIssue(issue, user("reporter01"));

        assertEquals(8L, created.getIssueNo());
        verify(optFlowNoInfoManager, times(2)).assignNextLsh("app-a", "PM_ISSUE");
        verify(developTaskInfoDao, times(2)).saveIssue(issue);
    }

    @Test
    void structuredTemplateOverridesTypeAddsSystemLabelAndValidatesRequiredSections() {
        DevelopTaskInfo issue = issue("功能模板");
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE);
        issue.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_BUG);
        issue.setIssueLabels("need-review");
        issue.setTaskContent("<!-- locode-issue-template:bug@99 -->\n\n"
            + "## 背景与问题\n旧流程效率低\n\n"
            + "## 目标与价值\n提升处理效率\n\n"
            + "## 需求说明\n增加批量处理\n\n"
            + "## 验收标准\n可以批量提交");
        when(optFlowNoInfoManager.assignNextLsh("app-a", "PM_ISSUE")).thenReturn(9L);

        DevelopTaskInfo created = developTaskManager.createIssue(issue, user("reporter01"));

        assertEquals(DevelopTaskInfo.ISSUE_CLASS_FEATURE, created.getTaskClass());
        assertEquals("feature,need-review", created.getIssueLabels());
        assertTrue(created.getTaskContent().startsWith("<!-- locode-issue-template:feature@1 -->"));
        assertFalse(created.getTaskContent().contains("bug@99"));

        DevelopTaskInfo invalid = issue("缺少验收标准");
        invalid.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_TASK);
        invalid.setTaskContent("## 任务目标\n完成改造\n\n## 工作内容\n开发\n\n## 交付物\n代码");
        ObjectException error = assertThrows(ObjectException.class,
            () -> developTaskManager.createIssue(invalid, user("reporter01")));
        assertTrue(error.getMessage().contains("验收标准"));

        DevelopTaskInfo unknown = issue("未知模板");
        unknown.setIssueTemplateId("custom");
        assertThrows(ObjectException.class,
            () -> developTaskManager.createIssue(unknown, user("reporter01")));
    }

    @Test
    void bugTemplateRejectsHintsAndEmptyStepScaffoldsButAcceptsLegacyExpectedHeading() {
        DevelopTaskInfo empty = issue("空 Bug 模板");
        empty.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        empty.setTaskContent("<!-- locode-issue-template:bug@2 -->\n\n"
            + "## 问题描述\n保存后列表为空\n\n"
            + "## 复现步骤\n1.\n2.\n3.\n\n"
            + "## 预期结果\n列表显示新数据\n\n"
            + "## 实际结果\n列表仍为空");

        ObjectException error = assertThrows(ObjectException.class,
            () -> developTaskManager.createIssue(empty, user("reporter01")));
        assertTrue(error.getMessage().contains("复现步骤"));

        DevelopTaskInfo commentsOnly = issue("只有提示注释");
        commentsOnly.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        commentsOnly.setTaskContent("## 问题描述\n<!-- 请描述问题 -->\n\n"
            + "## 复现步骤\n1. 点击保存\n\n"
            + "## 预期结果\n保存成功\n\n"
            + "## 实际结果\n提示失败");
        ObjectException commentError = assertThrows(ObjectException.class,
            () -> developTaskManager.createIssue(commentsOnly, user("reporter01")));
        assertTrue(commentError.getMessage().contains("问题描述"));
        verifyNoInteractions(optFlowNoInfoManager);

        DevelopTaskInfo legacyHeading = issue("兼容旧标题");
        legacyHeading.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        legacyHeading.setTaskContent("## 问题描述\n保存失败\n\n"
            + "## 复现步骤\n1. 点击保存\n\n"
            + "## 期望结果\n保存成功\n\n"
            + "## 实际结果\n提示失败");
        when(optFlowNoInfoManager.assignNextLsh("app-a", "PM_ISSUE")).thenReturn(10L);

        DevelopTaskInfo created = developTaskManager.createIssue(legacyHeading, user("reporter01"));

        assertTrue(created.getTaskContent().startsWith("<!-- locode-issue-template:bug@2 -->"));
    }

    @Test
    void stateChangeClosesAndReopensIssueWithAuditFields() {
        DevelopTaskInfo issue = issue("状态流转");
        issue.setTaskState(DevelopTaskInfo.ISSUE_STATE_OPEN);
        when(developTaskInfoDao.getIssue("task-1")).thenReturn(issue);

        DevelopTaskInfo closed = developTaskManager.changeIssueState(
            "task-1", DevelopTaskInfo.ISSUE_STATE_CLOSED, user("developer01"));

        assertSame(issue, closed);
        assertEquals(DevelopTaskInfo.ISSUE_STATE_CLOSED, issue.getTaskState());
        assertEquals("developer01", issue.getClosedBy());
        assertNotNull(issue.getCloseTime());
        assertEquals("developer01", issue.getLastUpdator());
        verify(developTaskInfoDao).updateIssueState(issue);

        DevelopTaskInfo reopened = developTaskManager.changeIssueState(
            "task-1", DevelopTaskInfo.ISSUE_STATE_OPEN, user("developer02"));

        assertSame(issue, reopened);
        assertEquals(DevelopTaskInfo.ISSUE_STATE_OPEN, issue.getTaskState());
        assertNull(issue.getCloseTime());
        assertNull(issue.getClosedBy());
        assertEquals("developer02", issue.getLastUpdator());
        verify(developTaskInfoDao, times(2)).updateIssueState(issue);
    }

    @Test
    void updateIssueWritesOnlyIssueEditableFieldsAndAuditData() {
        DevelopTaskInfo issue = issue("旧标题");
        issue.setTaskState(DevelopTaskInfo.ISSUE_STATE_OPEN);
        DevelopTaskInfo request = new DevelopTaskInfo();
        request.setTaskTitle("新标题");
        request.setTaskContent("新的 Markdown 内容");
        request.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_FEATURE);
        request.setTaskPriority("D");
        Date deadline = new Date();
        request.setDeadlineTime(deadline);
        request.setModuleId("module-a");
        request.setOptMethod("save");
        when(developTaskInfoDao.getIssue("task-1")).thenReturn(issue);

        DevelopTaskInfo updated = developTaskManager.updateIssue("task-1", request, user("reporter01"));

        assertSame(issue, updated);
        assertEquals("新标题", issue.getTaskTitle());
        assertEquals("新的 Markdown 内容", issue.getTaskContent());
        assertEquals(DevelopTaskInfo.ISSUE_CLASS_FEATURE, issue.getTaskClass());
        assertEquals("D", issue.getTaskPriority());
        assertSame(deadline, issue.getDeadlineTime());
        assertEquals("module-a", issue.getModuleId());
        assertEquals("save", issue.getOptMethod());
        assertEquals("reporter01", issue.getLastUpdator());
        verify(developTaskInfoDao).updateIssue(issue);
    }

    @Test
    void labelsAreReplacedDeduplicatedAndValidated() {
        DevelopTaskInfo issue = issue("标签");
        when(developTaskInfoDao.getIssue("task-1")).thenReturn(issue);

        DevelopTaskInfo updated = developTaskManager.updateIssueLabels(
            "task-1", List.of("bug", " ", "need-review", "bug"), user("developer01"));

        assertSame(issue, updated);
        assertEquals("bug,need-review", updated.getIssueLabels());
        assertEquals("developer01", updated.getLastUpdator());
        verify(developTaskInfoDao).updateIssueLabels(issue);

        List<String> tooManyLabels = new ArrayList<>();
        for (int i = 0; i < 21; i++) {
            tooManyLabels.add("tag" + i);
        }
        assertThrows(ObjectException.class,
            () -> developTaskManager.updateIssueLabels("task-1", tooManyLabels, user("developer01")));
        verify(developTaskInfoDao, times(1)).updateIssueLabels(issue);
    }

    @Test
    void addingCommentCreatesMLogAndUpdatesIssueActivity() {
        DevelopTaskInfo issue = issue("评论活动");
        when(developTaskInfoDao.getIssue("task-1")).thenReturn(issue);

        DevelopTaskLog comment = developTaskManager.addIssueComment("task-1", "已定位问题", user("commenter01"));

        assertNotNull(comment.getLogId());
        assertEquals("task-1", comment.getTaskId());
        assertEquals("app-a", comment.getApplicationId());
        assertEquals("tenant-a", comment.getTopUnit());
        assertEquals(DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT, comment.getLogType());
        assertEquals("已定位问题", comment.getLogContent());
        assertEquals("commenter01", comment.getUserCode());
        assertNotNull(comment.getLogTime());
        assertEquals("commenter01", issue.getLastUpdator());
        assertNotNull(issue.getLastUpdateTime());
        verify(developTaskLogDao).saveIssueComment(comment);
        verify(developTaskInfoDao).updateIssueActivity(issue);
    }

    @Test
    void invalidCommentAndStateAreRejectedBeforePersistence() {
        DevelopTaskInfo issue = issue("输入校验");
        when(developTaskInfoDao.getIssue("task-1")).thenReturn(issue);

        assertThrows(ObjectException.class,
            () -> developTaskManager.addIssueComment("task-1", "  ", user("commenter01")));
        assertThrows(ObjectException.class,
            () -> developTaskManager.changeIssueState("task-1", "X", user("developer01")));

        verify(developTaskLogDao, never()).saveIssueComment(any());
        verify(developTaskInfoDao, never()).updateIssueState(any());
    }

    @Test
    void countsAndLabelSuggestionsUseExistingTaskData() {
        when(developTaskInfoDao.countIssues("tenant-a", "app-a", DevelopTaskInfo.ISSUE_STATE_OPEN)).thenReturn(3L);
        when(developTaskInfoDao.countIssues("tenant-a", "app-a", DevelopTaskInfo.ISSUE_STATE_CLOSED)).thenReturn(2L);
        when(developTaskInfoDao.listIssueLabelStrings("tenant-a", "app-a"))
            .thenReturn(List.of("bug, review", "Bug,frontend", " , review "));

        JSONObject counts = developTaskManager.countIssues("tenant-a", "app-a");

        assertEquals(3L, counts.getLongValue("openCount"));
        assertEquals(2L, counts.getLongValue("closedCount"));
        assertEquals(5L, counts.getLongValue("totalCount"));
        assertEquals(List.of("bug", "frontend", "review"),
            developTaskManager.listLabelSuggestions("tenant-a", "app-a"));
    }

    @Test
    void statsAggregateExistingTaskFieldsAndCsvLabels() {
        when(developTaskInfoDao.countIssues("tenant-a", "app-a", DevelopTaskInfo.ISSUE_STATE_OPEN)).thenReturn(4L);
        when(developTaskInfoDao.countIssues("tenant-a", "app-a", DevelopTaskInfo.ISSUE_STATE_CLOSED)).thenReturn(2L);
        when(developTaskInfoDao.countUnassignedIssues("tenant-a", "app-a", "O")).thenReturn(2L);
        when(developTaskInfoDao.countAssignedIssues("tenant-a", "app-a", "O", "developer01")).thenReturn(1L);
        when(developTaskInfoDao.groupIssueStats("tenant-a", "app-a", "O", "taskClass"))
            .thenReturn(statsRows("B", 3));
        when(developTaskInfoDao.groupIssueStats("tenant-a", "app-a", "O", "taskPriority"))
            .thenReturn(statsRows("A", 2));
        when(developTaskInfoDao.groupIssueStats("tenant-a", "app-a", "O", "taskOfficer"))
            .thenReturn(statsRows(null, 2));
        when(developTaskInfoDao.listIssueLabelStrings("tenant-a", "app-a", "O"))
            .thenReturn(List.of("bug,need-review", "Bug", "frontend,need-review"));
        when(developTaskInfoDao.listIssueTrend(eq("tenant-a"), eq("app-a"), any(Date.class), anyBoolean()))
            .thenReturn(new JSONArray());

        JSONObject stats = developTaskManager.getIssueStats(
            "tenant-a", "app-a", "O", 30, "developer01");

        assertEquals(6L, stats.getJSONObject("totals").getLongValue("totalCount"));
        assertEquals(2L, stats.getJSONObject("totals").getLongValue("unassignedCount"));
        assertEquals(1L, stats.getJSONObject("totals").getLongValue("mineCount"));
        assertEquals("B", stats.getJSONArray("byType").getJSONObject(0).getString("key"));
        assertEquals("__unassigned__",
            stats.getJSONArray("byAssignee").getJSONObject(0).getString("key"));
        assertEquals(2L, stats.getJSONArray("byLabel").getJSONObject(0).getLongValue("value"));
        assertEquals(30, stats.getJSONArray("trend").size());
    }

    @Test
    void statsRejectUnsupportedStateAndTimeRange() {
        assertThrows(ObjectException.class,
            () -> developTaskManager.getIssueStats("tenant-a", "app-a", "X", 30, "u1"));
        assertThrows(ObjectException.class,
            () -> developTaskManager.getIssueStats("tenant-a", "app-a", "O", 14, "u1"));
        verifyNoInteractions(developTaskInfoDao);
    }

    private static JSONArray statsRows(String key, long value) {
        JSONObject row = new JSONObject();
        row.put("statKey", key);
        row.put("statValue", value);
        JSONArray rows = new JSONArray();
        rows.add(row);
        return rows;
    }

    private static DevelopTaskInfo issue(String title) {
        DevelopTaskInfo issue = new DevelopTaskInfo();
        issue.setTaskId("task-1");
        issue.setTopUnit("tenant-a");
        issue.setApplicationId("app-a");
        issue.setTaskTitle(title);
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BLANK);
        return issue;
    }

    private static String bugContent() {
        return "## 问题描述\n保存失败\n\n"
            + "## 复现步骤\n点击保存\n\n"
            + "## 期望结果\n保存成功\n\n"
            + "## 实际结果\n提示失败";
    }

    private static UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }
}
