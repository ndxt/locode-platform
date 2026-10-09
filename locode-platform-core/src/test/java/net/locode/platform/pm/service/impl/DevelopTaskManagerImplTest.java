package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import jakarta.persistence.Column;
import jakarta.persistence.Transient;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.pm.dao.DevelopTaskInfoDao;
import net.locode.platform.pm.dao.DevelopTaskLogDao;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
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
    void issueExtensionFieldsAreTransientAndNotDatabaseColumns() throws Exception {
        for (String fieldName : List.of("issueNo", "issueLabels", "createTime", "lastUpdateTime",
                "lastUpdator", "closeTime", "closedBy", "commentCount", "issueTemplateId")) {
            Field field = DevelopTaskInfo.class.getDeclaredField(fieldName);
            assertNotNull(field.getAnnotation(Transient.class), fieldName + " 必须是瞬态字段");
            assertNull(field.getAnnotation(Column.class), fieldName + " 不能映射数据库列");
        }
    }

    @Test
    void candidateSqlUsesOnlyOriginalColumnsAndRequiresMetadataLog() {
        String sql = (String) ReflectionTestUtils.getField(
            DevelopTaskInfoDao.class, "ISSUE_CANDIDATE_SQL");

        assertNotNull(sql);
        assertTrue(sql.contains("m.LOG_TYPE = 'I'"));
        for (String column : List.of("ISSUE_NO", "ISSUE_LABELS", "CREATE_TIME",
                "LAST_UPDATE_TIME", "LAST_UPDATOR", "CLOSE_TIME", "CLOSED_BY")) {
            assertFalse(sql.contains(column), "SQL 不应引用不存在的列 " + column);
        }
    }

    @Test
    void createIssueSavesOriginalTaskAndSingleMetadataLogInSameServiceCall() {
        DevelopTaskInfo issue = rawIssue("draft", "修复保存问题", DevelopTaskInfo.ISSUE_STATE_OPEN);
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        issue.setTaskContent(bugContent());
        issue.setTaskOfficer("developer01");
        issue.setIssueLabels("bug, need-review,bug");
        when(optFlowNoInfoManager.assignNextLsh("app-a", "PM_ISSUE")).thenReturn(42L);

        DevelopTaskInfo created = developTaskManager.createIssue(issue, user("reporter01"));

        assertSame(issue, created);
        assertNotNull(created.getTaskId());
        assertEquals(42L, created.getIssueNo());
        assertEquals("bug,need-review", created.getIssueLabels());
        assertEquals("reporter01", created.getTaskReporter());
        assertEquals("reporter01", created.getLastUpdator());
        assertNotNull(created.getCreateTime());
        assertNotNull(created.getLastUpdateTime());
        assertEquals(0, created.getCommentCount());
        assertTrue(created.getTaskContent().startsWith("<!-- locode-issue-template:bug@2 -->"));
        verify(developTaskInfoDao).saveIssue(issue);

        ArgumentCaptor<DevelopTaskLog> metadataCaptor = ArgumentCaptor.forClass(DevelopTaskLog.class);
        verify(developTaskLogDao).saveIssueMetadata(metadataCaptor.capture());
        DevelopTaskLog metadataLog = metadataCaptor.getValue();
        assertEquals(DevelopTaskLog.LOG_TYPE_ISSUE_METADATA, metadataLog.getLogType());
        assertEquals(created.getTaskId(), metadataLog.getTaskId());
        assertEquals("app-a", metadataLog.getApplicationId());
        assertEquals("tenant-a", metadataLog.getTopUnit());
        assertEquals("reporter01", metadataLog.getUserCode());
        assertEquals(created.getLastUpdateTime(), metadataLog.getLogTime());
        assertNull(metadataLog.getWorkload());
        assertNull(metadataLog.getCalcWorkload());
        assertNull(metadataLog.getConfirmWorkload());
        JSONObject metadata = JSONObject.parseObject(metadataLog.getLogContent());
        assertEquals(1, metadata.getIntValue("version"));
        assertEquals(42L, metadata.getLongValue("issueNo"));
        assertEquals(List.of("bug", "need-review"), metadata.getJSONArray("labels").toJavaList(String.class));
        verify(optFlowNoInfoManager).assignNextLsh("app-a", "PM_ISSUE");
    }

    @Test
    void templateNormalizationOverridesTypeWithoutBlockingMissingSections() {
        DevelopTaskInfo issue = rawIssue("draft", "功能模板", DevelopTaskInfo.ISSUE_STATE_OPEN);
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE);
        issue.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_BUG);
        issue.setIssueLabels("need-review");
        issue.setTaskContent("## 背景与问题\n旧流程效率低\n\n"
            + "## 目标与价值\n提升处理效率\n\n"
            + "## 需求说明\n增加批量处理\n\n"
            + "## 验收标准\n可以批量提交");
        when(optFlowNoInfoManager.assignNextLsh("app-a", "PM_ISSUE")).thenReturn(9L);

        DevelopTaskInfo created = developTaskManager.createIssue(issue, user("reporter01"));

        assertEquals(DevelopTaskInfo.ISSUE_CLASS_FEATURE, created.getTaskClass());
        assertEquals("feature,need-review", created.getIssueLabels());
        assertTrue(created.getTaskContent().startsWith("<!-- locode-issue-template:feature@1 -->"));

        DevelopTaskInfo invalid = rawIssue("draft-2", "缺少验收标准", DevelopTaskInfo.ISSUE_STATE_OPEN);
        invalid.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_TASK);
        invalid.setTaskContent("## 任务目标\n完成改造\n\n## 工作内容\n开发\n\n## 交付物\n代码");
        DevelopTaskInfo incomplete = developTaskManager.createIssue(invalid, user("reporter01"));
        assertEquals(DevelopTaskInfo.ISSUE_CLASS_TASK, incomplete.getTaskClass());
        assertTrue(incomplete.getTaskContent().contains("## 任务目标\n完成改造"));
        assertFalse(incomplete.getTaskContent().contains("## 验收标准"));
        verify(developTaskInfoDao).saveIssue(invalid);
    }

    @Test
    void bugTemplateCanSaveWithoutExpectedResultsAndWithAnEmptySection() {
        DevelopTaskInfo issue = rawIssue("draft", "保存失败", DevelopTaskInfo.ISSUE_STATE_OPEN);
        issue.setIssueTemplateId(DevelopTaskInfo.ISSUE_TEMPLATE_BUG);
        issue.setTaskContent("## 问题描述\n点击保存失败\n\n## 复现步骤\n\n## 实际结果\n错误提示");

        DevelopTaskInfo created = developTaskManager.createIssue(issue, user("reporter01"));

        assertEquals(DevelopTaskInfo.ISSUE_CLASS_BUG, created.getTaskClass());
        assertEquals("bug", created.getIssueLabels());
        assertTrue(created.getTaskContent().contains("## 复现步骤\n\n"));
        assertFalse(created.getTaskContent().contains("预期结果"));
        verify(developTaskInfoDao).saveIssue(issue);
    }

    @Test
    void ordinaryTaskWithoutMetadataIsNotAnIssue() {
        DevelopTaskInfo task = rawIssue("task-1", "普通研发任务", "A");
        when(developTaskInfoDao.getTask("task-1")).thenReturn(task);
        when(developTaskLogDao.listIssueMetadata("task-1")).thenReturn(List.of());

        assertNull(developTaskManager.getIssue("task-1"));
        verify(developTaskLogDao, never()).countIssueComments(anyString());
    }

    @Test
    void getIssueHydratesMetadataAndCommentCount() {
        Date created = new Date(System.currentTimeMillis() - 60_000L);
        Date updated = new Date();
        DevelopTaskInfo task = rawIssue("task-1", "Issue", DevelopTaskInfo.ISSUE_STATE_OPEN);
        DevelopTaskLog metadata = metadataLog(task, 18L, "bug,need-review", created, updated);
        when(developTaskInfoDao.getTask("task-1")).thenReturn(task);
        when(developTaskLogDao.listIssueMetadata("task-1")).thenReturn(List.of(metadata));
        when(developTaskLogDao.countIssueComments("task-1")).thenReturn(3);

        DevelopTaskInfo issue = developTaskManager.getIssue("task-1");

        assertNotNull(issue);
        assertEquals(18L, issue.getIssueNo());
        assertEquals("bug,need-review", issue.getIssueLabels());
        assertEquals(created, issue.getCreateTime());
        assertEquals(updated, issue.getLastUpdateTime());
        assertEquals("reporter01", issue.getLastUpdator());
        assertEquals(3, issue.getCommentCount());
    }

    @Test
    void duplicateOrMalformedMetadataFailsExplicitly() {
        DevelopTaskInfo task = rawIssue("task-1", "Issue", DevelopTaskInfo.ISSUE_STATE_OPEN);
        when(developTaskInfoDao.getTask("task-1")).thenReturn(task);
        DevelopTaskLog first = metadataLog(task, 1L, "bug", new Date(), new Date());
        DevelopTaskLog second = metadataLog(task, 2L, "bug", new Date(), new Date());
        when(developTaskLogDao.listIssueMetadata("task-1")).thenReturn(List.of(first, second));

        ObjectException duplicate = assertThrows(ObjectException.class,
            () -> developTaskManager.getIssue("task-1"));
        assertTrue(duplicate.getMessage().contains("重复"));

        first.setLogContent("not-json");
        when(developTaskLogDao.listIssueMetadata("task-1")).thenReturn(List.of(first));
        ObjectException malformed = assertThrows(ObjectException.class,
            () -> developTaskManager.getIssue("task-1"));
        assertTrue(malformed.getMessage().contains("JSON"));
    }

    @Test
    void listFiltersMetadataSortsByActivityAndPaginatesAfterFiltering() {
        Date now = new Date();
        DevelopTaskInfo first = rawIssue("task-1", "旧 Bug", DevelopTaskInfo.ISSUE_STATE_OPEN);
        first.setCommentCount(1);
        DevelopTaskInfo second = rawIssue("task-2", "功能", DevelopTaskInfo.ISSUE_STATE_OPEN);
        DevelopTaskInfo third = rawIssue("task-3", "新 Bug", DevelopTaskInfo.ISSUE_STATE_OPEN);
        third.setCommentCount(5);
        List<DevelopTaskInfo> tasks = List.of(first, second, third);
        List<DevelopTaskLog> metadata = List.of(
            metadataLog(first, 1L, "bug", new Date(now.getTime() - 300_000), new Date(now.getTime() - 200_000)),
            metadataLog(second, 2L, "feature", new Date(now.getTime() - 250_000), new Date(now.getTime() - 100_000)),
            metadataLog(third, 3L, "Bug,need-review", new Date(now.getTime() - 200_000), now));
        when(developTaskInfoDao.listIssueCandidates(anyMap())).thenReturn(tasks);
        when(developTaskLogDao.listIssueMetadata("tenant-a", "app-a")).thenReturn(metadata);
        Map<String, Object> filter = issueFilter();
        filter.put("label", "bug");
        PageDesc pageDesc = new PageDesc(1, 1);

        List<DevelopTaskInfo> page = developTaskManager.listIssues(filter, pageDesc);

        assertEquals(2, pageDesc.getTotalRows());
        assertEquals(1, page.size());
        assertEquals("task-3", page.get(0).getTaskId());
        assertEquals(5, page.get(0).getCommentCount());

        filter.put("issueNo", 1L);
        PageDesc numberPage = new PageDesc(1, 20);
        List<DevelopTaskInfo> byNumber = developTaskManager.listIssues(filter, numberPage);
        assertEquals(1, numberPage.getTotalRows());
        assertEquals("task-1", byNumber.get(0).getTaskId());
    }

    @Test
    void feedbackListAlwaysFiltersReporterAndSortsByCreationInsteadOfActivity() {
        Date now = new Date();
        DevelopTaskInfo old = rawIssue("task-old", "旧反馈", DevelopTaskInfo.ISSUE_STATE_OPEN);
        DevelopTaskInfo recent = rawIssue("task-new", "新反馈", DevelopTaskInfo.ISSUE_STATE_OPEN);
        when(developTaskInfoDao.listIssueCandidates(anyMap())).thenReturn(List.of(old, recent));
        when(developTaskLogDao.listIssueMetadata("tenant-a", "app-a")).thenReturn(List.of(
            metadataLog(old, 1L, "bug", new Date(now.getTime() - 300_000), now),
            metadataLog(recent, 2L, "bug", new Date(now.getTime() - 100_000), new Date(now.getTime() - 50_000))));
        PageDesc page = new PageDesc(1, 1);

        List<DevelopTaskInfo> rows = developTaskManager.listFeedback("tenant-a", "app-a", "reporter01", false, page);

        assertEquals("task-new", rows.get(0).getTaskId());
        assertEquals(2, page.getTotalRows());
        ArgumentCaptor<Map<String, Object>> filter = ArgumentCaptor.forClass(Map.class);
        verify(developTaskInfoDao).listIssueCandidates(filter.capture());
        assertEquals("reporter01", filter.getValue().get("taskReporter"));
        assertEquals("tenant-a", filter.getValue().get("topUnit"));
        assertEquals("app-a", filter.getValue().get("applicationId"));
        assertEquals("O", filter.getValue().get("taskState"));
    }

    @Test
    void feedbackAllStatesDropsOnlyStateFilter() {
        when(developTaskInfoDao.listIssueCandidates(anyMap())).thenReturn(List.of());

        developTaskManager.listFeedback("tenant-a", "app-a", "reporter01", true, new PageDesc(1, 20));

        ArgumentCaptor<Map<String, Object>> filter = ArgumentCaptor.forClass(Map.class);
        verify(developTaskInfoDao).listIssueCandidates(filter.capture());
        assertFalse(filter.getValue().containsKey("taskState"));
        assertEquals("reporter01", filter.getValue().get("taskReporter"));
        assertEquals("tenant-a", filter.getValue().get("topUnit"));
        assertEquals("app-a", filter.getValue().get("applicationId"));
    }

    @Test
    void feedbackDetailsAndDeletionRejectOtherReporterApplicationAndTenant() {
        DevelopTaskInfo task = rawIssue("task-1", "反馈", DevelopTaskInfo.ISSUE_STATE_OPEN);
        stubExistingIssue(task, 12L, "bug");

        assertSame(task, developTaskManager.getFeedback("task-1", "tenant-a", "app-a", "reporter01"));
        for (String[] scope : List.of(
                new String[]{"tenant-a", "app-a", "other-user"},
                new String[]{"tenant-a", "other-app", "reporter01"},
                new String[]{"other-tenant", "app-a", "reporter01"})) {
            assertThrows(ObjectException.class,
                () -> developTaskManager.getFeedback("task-1", scope[0], scope[1], scope[2]));
            assertThrows(ObjectException.class,
                () -> developTaskManager.deleteFeedback("task-1", scope[0], scope[1], scope[2]));
        }
        verify(developTaskInfoDao, never()).deleteOwnUnassignedFeedback(anyString(), anyString(), anyString(), anyString());
        verify(developTaskLogDao, never()).deleteIssueLogs(anyString(), anyString(), anyString());
    }

    @Test
    void feedbackCanOnlyBeDeletedWhileOpenAndUnassigned() {
        DevelopTaskInfo task = rawIssue("task-1", "反馈", DevelopTaskInfo.ISSUE_STATE_OPEN);
        stubExistingIssue(task, 12L, "bug");
        task.setTaskOfficer("developer01");
        assertThrows(ObjectException.class,
            () -> developTaskManager.deleteFeedback("task-1", "tenant-a", "app-a", "reporter01"));
        task.setTaskOfficer(null);
        task.setTaskState(DevelopTaskInfo.ISSUE_STATE_CLOSED);
        assertThrows(ObjectException.class,
            () -> developTaskManager.deleteFeedback("task-1", "tenant-a", "app-a", "reporter01"));
        verify(developTaskInfoDao, never()).deleteOwnUnassignedFeedback(anyString(), anyString(), anyString(), anyString());
        verify(developTaskLogDao, never()).deleteIssueLogs(anyString(), anyString(), anyString());
    }

    @Test
    void feedbackDeletionRechecksConditionsInWriteAndKeepsLogsIfAssignmentChanged() {
        DevelopTaskInfo task = rawIssue("task-1", "反馈", DevelopTaskInfo.ISSUE_STATE_OPEN);
        stubExistingIssue(task, 12L, "bug");
        when(developTaskInfoDao.deleteOwnUnassignedFeedback("task-1", "tenant-a", "app-a", "reporter01"))
            .thenReturn(0);

        assertThrows(ObjectException.class,
            () -> developTaskManager.deleteFeedback("task-1", "tenant-a", "app-a", "reporter01"));

        verify(developTaskLogDao, never()).deleteIssueLogs(anyString(), anyString(), anyString());
    }

    @Test
    void deletingOwnOpenUnassignedFeedbackDeletesTaskAndScopedLogsWithoutReusingNumber() {
        DevelopTaskInfo task = rawIssue("task-1", "反馈", DevelopTaskInfo.ISSUE_STATE_OPEN);
        stubExistingIssue(task, 12L, "bug");
        when(developTaskInfoDao.deleteOwnUnassignedFeedback("task-1", "tenant-a", "app-a", "reporter01"))
            .thenReturn(1);

        assertSame(task, developTaskManager.deleteFeedback("task-1", "tenant-a", "app-a", "reporter01"));

        verify(developTaskLogDao).deleteIssueLogs("task-1", "tenant-a", "app-a");
        verifyNoInteractions(optFlowNoInfoManager);
    }

    @Test
    void updatingLabelsStateAndCommentsOnlyMutatesOriginalColumnsAndMetadataLog() {
        DevelopTaskInfo task = rawIssue("task-1", "Issue", DevelopTaskInfo.ISSUE_STATE_OPEN);
        DevelopTaskLog metadata = stubExistingIssue(task, 12L, "bug");

        DevelopTaskInfo labeled = developTaskManager.updateIssueLabels(
            "task-1", List.of("bug", " ", "need-review", "bug"), user("developer01"));
        assertEquals("bug,need-review", labeled.getIssueLabels());
        verify(developTaskInfoDao).updateIssueActivity(task);
        verify(developTaskLogDao).updateIssueMetadata(metadata);

        DevelopTaskInfo closed = developTaskManager.changeIssueState(
            "task-1", DevelopTaskInfo.ISSUE_STATE_CLOSED, user("developer02"));
        assertEquals(DevelopTaskInfo.ISSUE_STATE_CLOSED, closed.getTaskState());
        assertEquals("developer02", closed.getClosedBy());
        assertNotNull(closed.getCloseTime());
        verify(developTaskInfoDao).updateIssueState(task);

        DevelopTaskLog comment = developTaskManager.addIssueComment(
            "task-1", "已定位问题", user("commenter01"));
        assertEquals(DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT, comment.getLogType());
        assertEquals("已定位问题", comment.getLogContent());
        assertEquals("commenter01", comment.getUserCode());
        verify(developTaskLogDao).saveIssueComment(comment);
        verify(developTaskInfoDao, times(2)).updateIssueActivity(task);
        verify(developTaskLogDao, times(3)).updateIssueMetadata(metadata);

        JSONObject savedMetadata = JSONObject.parseObject(metadata.getLogContent());
        assertEquals(12L, savedMetadata.getLongValue("issueNo"));
        assertEquals("developer02", savedMetadata.getString("closedBy"));
        assertEquals(List.of("bug", "need-review"),
            savedMetadata.getJSONArray("labels").toJavaList(String.class));
        assertEquals("commenter01", metadata.getUserCode());
    }

    @Test
    void editableFieldsUpdateMainTaskAndMetadataActivity() {
        DevelopTaskInfo task = rawIssue("task-1", "旧标题", DevelopTaskInfo.ISSUE_STATE_OPEN);
        DevelopTaskLog metadata = stubExistingIssue(task, 8L, "task");
        DevelopTaskInfo request = new DevelopTaskInfo();
        request.setTaskTitle("新标题");
        request.setTaskContent("新的 Markdown 内容");
        request.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_FEATURE);
        request.setTaskPriority("D");
        request.setDeadlineTime(new Date());
        request.setModuleId("module-a");
        request.setOptMethod("save");

        DevelopTaskInfo updated = developTaskManager.updateIssue(
            "task-1", request, user("reporter01"));

        assertEquals("新标题", updated.getTaskTitle());
        assertEquals(DevelopTaskInfo.ISSUE_CLASS_FEATURE, updated.getTaskClass());
        assertEquals("D", updated.getTaskPriority());
        assertEquals("reporter01", updated.getLastUpdator());
        verify(developTaskInfoDao).updateIssue(task);
        verify(developTaskLogDao).updateIssueMetadata(metadata);
    }

    @Test
    void labelsAndTrendStatsComeFromMetadataWhileCountsUseIssueScopedQueries() {
        Date now = new Date();
        DevelopTaskInfo open = rawIssue("task-1", "Open Bug", DevelopTaskInfo.ISSUE_STATE_OPEN);
        open.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_BUG);
        DevelopTaskInfo closed = rawIssue("task-2", "Closed Feature", DevelopTaskInfo.ISSUE_STATE_CLOSED);
        closed.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_FEATURE);
        DevelopTaskLog openMetadata = metadataLog(open, 1L, "bug,need-review", now, now);
        DevelopTaskLog closedMetadata = metadataLog(closed, 2L, "feature,need-review", now, now);
        JSONObject closedContent = JSONObject.parseObject(closedMetadata.getLogContent());
        closedContent.put("closeTime", now);
        closedContent.put("closedBy", "developer01");
        closedMetadata.setLogContent(closedContent.toJSONString());
        when(developTaskInfoDao.listIssueCandidates(anyMap())).thenAnswer(invocation -> {
            Map<String, Object> filter = invocation.getArgument(0);
            return DevelopTaskInfo.ISSUE_STATE_OPEN.equals(filter.get("taskState"))
                ? List.of(open) : List.of(open, closed);
        });
        when(developTaskLogDao.listIssueMetadata("tenant-a", "app-a"))
            .thenReturn(List.of(openMetadata, closedMetadata));
        when(developTaskInfoDao.countIssues("tenant-a", "app-a", DevelopTaskInfo.ISSUE_STATE_OPEN))
            .thenReturn(1L);
        when(developTaskInfoDao.countIssues("tenant-a", "app-a", DevelopTaskInfo.ISSUE_STATE_CLOSED))
            .thenReturn(1L);
        when(developTaskInfoDao.countUnassignedIssues("tenant-a", "app-a", "O")).thenReturn(1L);
        when(developTaskInfoDao.countAssignedIssues("tenant-a", "app-a", "O", "developer01"))
            .thenReturn(0L);
        when(developTaskInfoDao.groupIssueStats("tenant-a", "app-a", "O", "taskClass"))
            .thenReturn(statsRows("B", 1));
        when(developTaskInfoDao.groupIssueStats("tenant-a", "app-a", "O", "taskPriority"))
            .thenReturn(statsRows("C", 1));
        when(developTaskInfoDao.groupIssueStats("tenant-a", "app-a", "O", "taskOfficer"))
            .thenReturn(statsRows(null, 1));

        assertEquals(List.of("bug", "feature", "need-review"),
            developTaskManager.listLabelSuggestions("tenant-a", "app-a"));
        JSONObject stats = developTaskManager.getIssueStats(
            "tenant-a", "app-a", "O", 7, "developer01");

        assertEquals(2L, stats.getJSONObject("totals").getLongValue("totalCount"));
        assertEquals("bug", stats.getJSONArray("byLabel").getJSONObject(0).getString("key"));
        JSONObject today = stats.getJSONArray("trend").getJSONObject(6);
        assertEquals(2L, today.getLongValue("created"));
        assertEquals(1L, today.getLongValue("closed"));
    }

    @Test
    void validationRejectsBadStateCommentLabelsAndStatsArguments() {
        DevelopTaskInfo task = rawIssue("task-1", "Issue", DevelopTaskInfo.ISSUE_STATE_OPEN);
        stubExistingIssue(task, 1L, "bug");

        assertThrows(ObjectException.class,
            () -> developTaskManager.changeIssueState("task-1", "X", user("developer01")));
        assertThrows(ObjectException.class,
            () -> developTaskManager.addIssueComment("task-1", "  ", user("developer01")));
        List<String> tooManyLabels = new ArrayList<>();
        for (int index = 0; index < 21; index++) {
            tooManyLabels.add("tag" + index);
        }
        assertThrows(ObjectException.class,
            () -> developTaskManager.updateIssueLabels("task-1", tooManyLabels, user("developer01")));
        assertThrows(ObjectException.class,
            () -> developTaskManager.getIssueStats("tenant-a", "app-a", "X", 30, "u1"));
        assertThrows(ObjectException.class,
            () -> developTaskManager.getIssueStats("tenant-a", "app-a", "O", 14, "u1"));
        verify(developTaskLogDao, never()).saveIssueComment(any());
    }

    private DevelopTaskLog stubExistingIssue(DevelopTaskInfo task, long issueNo, String labels) {
        DevelopTaskLog metadata = metadataLog(task, issueNo, labels,
            new Date(System.currentTimeMillis() - 60_000L), new Date());
        when(developTaskInfoDao.getTask(task.getTaskId())).thenReturn(task);
        when(developTaskLogDao.listIssueMetadata(task.getTaskId())).thenReturn(List.of(metadata));
        when(developTaskLogDao.countIssueComments(task.getTaskId())).thenReturn(0);
        return metadata;
    }

    private static DevelopTaskLog metadataLog(DevelopTaskInfo task, long issueNo, String labels,
                                               Date createTime, Date updateTime) {
        DevelopTaskLog log = new DevelopTaskLog();
        log.setLogId("meta-" + task.getTaskId());
        log.setTaskId(task.getTaskId());
        log.setTopUnit(task.getTopUnit());
        log.setApplicationId(task.getApplicationId());
        log.setLogType(DevelopTaskLog.LOG_TYPE_ISSUE_METADATA);
        log.setLogTime(updateTime);
        log.setUserCode("reporter01");
        JSONObject content = new JSONObject();
        content.put("version", 1);
        content.put("issueNo", issueNo);
        JSONArray labelArray = new JSONArray();
        if (labels != null && !labels.isBlank()) {
            labelArray.addAll(List.of(labels.split(",")));
        }
        content.put("labels", labelArray);
        content.put("createTime", createTime);
        content.put("closeTime", null);
        content.put("closedBy", null);
        log.setLogContent(content.toJSONString());
        return log;
    }

    private static JSONArray statsRows(String key, long value) {
        JSONObject row = new JSONObject();
        row.put("statKey", key);
        row.put("statValue", value);
        JSONArray rows = new JSONArray();
        rows.add(row);
        return rows;
    }

    private static Map<String, Object> issueFilter() {
        return new java.util.LinkedHashMap<>(Map.of(
            "topUnit", "tenant-a", "applicationId", "app-a",
            "taskState", DevelopTaskInfo.ISSUE_STATE_OPEN));
    }

    private static DevelopTaskInfo rawIssue(String taskId, String title, String state) {
        DevelopTaskInfo issue = new DevelopTaskInfo();
        issue.setTaskId(taskId);
        issue.setTopUnit("tenant-a");
        issue.setApplicationId("app-a");
        issue.setTaskTitle(title);
        issue.setTaskState(state);
        issue.setTaskClass(DevelopTaskInfo.ISSUE_CLASS_TASK);
        issue.setTaskPriority("C");
        issue.setTaskReporter("reporter01");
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
