package net.locode.platform.pm.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.impl.DevelopTaskManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

class DevelopTaskIssueListH2Test {
    @Test
    void actualCandidateQueryBindsTenantAndApplicationAndMatchesCounts() throws Exception {
        SingleConnectionDataSource dataSource = database();
        try {
            DevelopTaskInfoDao tasks = tasks(dataSource);
            DevelopTaskLogDao logs = logs(dataSource);
            seed(tasks, logs);
            Map<String, Object> filter = new HashMap<>(Map.of(
                "topUnit", "tenant", "applicationId", "app", "taskState", "O"));

            List<DevelopTaskInfo> rows = tasks.listIssueCandidates(filter);

            Assertions.assertEquals(3, rows.size());
            Assertions.assertEquals(3, tasks.countIssues("tenant", "app", "O"));
            for (DevelopTaskInfo row : rows) {
                Assertions.assertEquals("tenant", row.getTopUnit());
                Assertions.assertEquals("app", row.getApplicationId());
                Assertions.assertEquals("O", row.getTaskState());
                Assertions.assertNotNull(row.getTaskId());
            }
            filter.put("taskReporter", "user");
            Assertions.assertEquals(2, tasks.listIssueCandidates(filter).size());
            filter.remove("taskState");
            Assertions.assertEquals(3, tasks.listIssueCandidates(filter).size());
            filter.remove("taskReporter");
            Assertions.assertEquals(4, tasks.listIssueCandidates(filter).size());
            filter.put("taskState", "C");
            Assertions.assertEquals(List.of("closed"), tasks.listIssueCandidates(filter).stream()
                .map(DevelopTaskInfo::getTaskId).toList());
        } finally {
            dataSource.destroy();
        }
    }

    @Test
    void realDaoAndServiceHydrateAndPaginateOwnFeedbackByCreationTime() throws Exception {
        SingleConnectionDataSource dataSource = database();
        try {
            DevelopTaskInfoDao tasks = tasks(dataSource);
            DevelopTaskLogDao logs = logs(dataSource);
            seed(tasks, logs);
            DevelopTaskManagerImpl manager = new DevelopTaskManagerImpl();
            ReflectionTestUtils.setField(manager, "developTaskInfoDao", tasks);
            ReflectionTestUtils.setField(manager, "developTaskLogDao", logs);
            PageDesc firstPage = new PageDesc(1, 1);

            List<DevelopTaskInfo> own = manager.listFeedback("tenant", "app", "user", false, firstPage);

            Assertions.assertEquals(2, firstPage.getTotalRows());
            Assertions.assertEquals(List.of("recent"), own.stream().map(DevelopTaskInfo::getTaskId).toList());
            Assertions.assertEquals(2L, own.get(0).getIssueNo());
            Assertions.assertEquals(1, own.get(0).getCommentCount());
            Assertions.assertNotNull(own.get(0).getCreateTime());
            Assertions.assertEquals("bug", own.get(0).getIssueLabels());
            PageDesc allPage = new PageDesc(1, 20);
            Assertions.assertEquals(List.of("closed", "recent", "old"),
                manager.listFeedback("tenant", "app", "user", true, allPage).stream()
                    .map(DevelopTaskInfo::getTaskId).toList());
            Assertions.assertEquals(3, allPage.getTotalRows());
            PageDesc idePage = new PageDesc(1, 20);
            List<DevelopTaskInfo> ide = manager.listIssues(new HashMap<>(Map.of(
                "topUnit", "tenant", "applicationId", "app", "taskState", "O")), idePage);
            Assertions.assertEquals(3, idePage.getTotalRows());
            Assertions.assertEquals("old", ide.get(0).getTaskId(), "IDE still sorts by latest activity");
        } finally {
            dataSource.destroy();
        }
    }

    private static SingleConnectionDataSource database() throws Exception {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:issue_list_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        for (Class<?> entity : List.of(DevelopTaskInfo.class, DevelopTaskLog.class)) {
            List<String> columns = new ArrayList<>();
            for (Field field : entity.getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class);
                if (column == null) continue;
                String type = field.getType() == Date.class ? "timestamp"
                    : field.getType() == Long.class ? "bigint"
                    : field.getType() == Integer.class ? "integer" : "varchar(5000)";
                columns.add(column.name() + " " + type + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
            }
            jdbc.execute("create table " + entity.getAnnotation(Table.class).name()
                + " (" + String.join(",", columns) + ")");
        }
        return source;
    }

    private static DevelopTaskInfoDao tasks(SingleConnectionDataSource source) {
        DevelopTaskInfoDao tasks = new DevelopTaskInfoDao();
        tasks.setDataSource(source);
        return tasks;
    }

    private static DevelopTaskLogDao logs(SingleConnectionDataSource source) {
        DevelopTaskLogDao logs = new DevelopTaskLogDao();
        logs.setDataSource(source);
        return logs;
    }

    private static void seed(DevelopTaskInfoDao tasks, DevelopTaskLogDao logs) {
        save(tasks, logs, "old", "tenant", "app", "user", "O", 1, 1000, 9000, true);
        save(tasks, logs, "recent", "tenant", "app", "user", "O", 2, 2000, 2000, true);
        save(tasks, logs, "closed", "tenant", "app", "user", "C", 3, 3000, 3000, true);
        save(tasks, logs, "other", "tenant", "app", "other-user", "O", 4, 1500, 1500, true);
        save(tasks, logs, "other-app", "tenant", "other-app", "user", "O", 1, 5000, 5000, true);
        save(tasks, logs, "other-tenant", "other-tenant", "app", "user", "O", 1, 6000, 6000, true);
        save(tasks, logs, "ordinary-task", "tenant", "app", "user", "O", 0, 7000, 7000, false);
        DevelopTaskLog comment = new DevelopTaskLog();
        comment.setLogId("comment-recent");
        comment.setTaskId("recent");
        comment.setTopUnit("tenant");
        comment.setApplicationId("app");
        comment.setUserCode("user");
        comment.setLogTime(new Date(5000));
        comment.setLogType(DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT);
        comment.setLogContent("comment");
        logs.saveIssueComment(comment);
    }

    private static void save(DevelopTaskInfoDao tasks, DevelopTaskLogDao logs, String id,
                             String tenant, String app, String reporter, String state,
                             long number, long created, long updated, boolean isIssue) {
        DevelopTaskInfo issue = new DevelopTaskInfo();
        issue.setTaskId(id);
        issue.setTopUnit(tenant);
        issue.setApplicationId(app);
        issue.setTaskReporter(reporter);
        issue.setTaskTitle(id);
        issue.setTaskContent("## 问题描述\n保存失败");
        issue.setTaskState(state);
        issue.setTaskClass("B");
        issue.setTaskPriority("C");
        tasks.saveIssue(issue);
        if (!isIssue) return;
        DevelopTaskLog log = new DevelopTaskLog();
        log.setLogId("metadata-" + id);
        log.setTaskId(id);
        log.setTopUnit(tenant);
        log.setApplicationId(app);
        log.setLogType(DevelopTaskLog.LOG_TYPE_ISSUE_METADATA);
        log.setUserCode(reporter);
        log.setLogTime(new Date(updated));
        log.setLogContent(JSONObject.of("version", 1, "issueNo", number,
            "createTime", new Date(created), "labels", List.of("bug")).toJSONString());
        logs.saveIssueMetadata(log);
    }
}
