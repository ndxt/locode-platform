package net.locode.platform.pm.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.pm.dto.IssueFeedbackUpdateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.impl.DevelopTaskManagerImpl;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

class DevelopTaskFeedbackWriteH2Test {
    @Test
    void conditionalUpdateRejectsStaleAssignmentClosingAndOwnerScopeAndOnlyWritesEditableColumns() throws Exception {
        DataSource source = database();
        JdbcTemplate jdbc = new JdbcTemplate(source);
        DevelopTaskInfoDao tasks = tasks(source);
        DevelopTaskLogDao logs = logs(source);
        seed(tasks, logs);
        DevelopTaskInfo stale = tasks.getTask("task");
        stale.setTaskTitle("Updated");
        stale.setTaskContent("New description");
        stale.setTaskPriority("D");
        Date deadline = new Date(1_000_000L);
        stale.setDeadlineTime(deadline);
        // 模拟读取后由开发者分配或关闭，条件写必须使用数据库当前状态。
        jdbc.update("update f_develop_task_info set TASK_OFFICER='developer' where TASK_ID='task'");
        Assertions.assertEquals(0, tasks.updateOwnUnassignedFeedback(stale, "reporter"));
        jdbc.update("update f_develop_task_info set TASK_OFFICER=null,TASK_STATE='C' where TASK_ID='task'");
        Assertions.assertEquals(0, tasks.updateOwnUnassignedFeedback(stale, "reporter"));
        jdbc.update("update f_develop_task_info set TASK_STATE='O' where TASK_ID='task'");
        Assertions.assertEquals(0, tasks.updateOwnUnassignedFeedback(stale, "other-reporter"));
        Assertions.assertNull(tasks.getOwnFeedbackForUpdate("task", "tenant", "other-app", "reporter"));
        Assertions.assertNull(tasks.getOwnFeedbackForUpdate("task", "other-tenant", "app", "reporter"));
        Assertions.assertNull(tasks.getOwnFeedbackForUpdate("task", "tenant", "app", "other-reporter"));
        stale.setApplicationId("other-app");
        Assertions.assertEquals(0, tasks.updateOwnUnassignedFeedback(stale, "reporter"));
        stale.setApplicationId("app");
        stale.setTopUnit("other-tenant");
        Assertions.assertEquals(0, tasks.updateOwnUnassignedFeedback(stale, "reporter"));
        stale.setTopUnit("tenant");
        Assertions.assertEquals("Original", tasks.getTask("task").getTaskTitle());
        // 即使 DAO 输入包含管理字段，它们也不能写入。
        stale.setTaskState("C");
        stale.setTaskClass("B");
        stale.setTaskReporter("forged");
        stale.setTaskOfficer("forged");
        stale.setModuleId("forged");
        Assertions.assertEquals(1, tasks.updateOwnUnassignedFeedback(stale, "reporter"));
        DevelopTaskInfo saved = tasks.getTask("task");
        Assertions.assertEquals("Updated", saved.getTaskTitle());
        Assertions.assertEquals("New description", saved.getTaskContent());
        Assertions.assertEquals("D", saved.getTaskPriority());
        Assertions.assertEquals(deadline, saved.getDeadlineTime());
        Assertions.assertEquals("O", saved.getTaskState());
        Assertions.assertEquals("F", saved.getTaskClass());
        Assertions.assertEquals("reporter", saved.getTaskReporter());
        Assertions.assertNull(saved.getTaskOfficer());
        Assertions.assertEquals("module", saved.getModuleId());
        Assertions.assertEquals("reporter", saved.getUserCode());
    }

    @Test
    void ownFeedbackUpdateAndMetadataRollBackTogetherIfMetadataWriteFails() throws Exception {
        DataSource source = database();
        DevelopTaskInfoDao tasks = tasks(source);
        DevelopTaskLogDao logs = logs(source);
        seed(tasks, logs);
        DevelopTaskLogDao failingLogs = new DevelopTaskLogDao() {
            @Override
            public Class<?> getPoClass() {
                return DevelopTaskLog.class;
            }

            @Override
            public void updateIssueMetadata(DevelopTaskLog metadata) {
                throw new IllegalStateException("metadata write failed");
            }
        };
        failingLogs.setDataSource(source);
        DevelopTaskManagerImpl manager = manager(tasks, failingLogs);
        TransactionTemplate transaction = new TransactionTemplate(new DataSourceTransactionManager(source));
        String originalMetadata = logs.listIssueMetadata("task").get(0).getLogContent();

        Assertions.assertThrows(IllegalStateException.class, () -> transaction.execute(status ->
            manager.updateFeedback("task", "tenant", "app", updateRequest(), user("reporter"))));

        Assertions.assertEquals("Original", tasks.getTask("task").getTaskTitle());
        Assertions.assertEquals(originalMetadata, logs.listIssueMetadata("task").get(0).getLogContent());
    }

    @Test
    void feedbackCommentWaitsForTaskLockAndPreservesConcurrentClosingAndLabelMetadata() throws Exception {
        DataSource source = database();
        DevelopTaskInfoDao ordinaryTasks = tasks(source);
        DevelopTaskLogDao logs = logs(source);
        seed(ordinaryTasks, logs);
        CountDownLatch producerHoldingLock = new CountDownLatch(1);
        CountDownLatch feedbackAttemptedLock = new CountDownLatch(1);
        CountDownLatch feedbackReadMetadata = new CountDownLatch(1);
        CountDownLatch commitProducer = new CountDownLatch(1);
        DevelopTaskInfoDao feedbackTasks = new DevelopTaskInfoDao() {
            @Override
            public Class<?> getPoClass() {
                return DevelopTaskInfo.class;
            }

            @Override
            public DevelopTaskInfo getOwnFeedbackForUpdate(String taskId, String topUnit, String applicationId, String userCode) {
                feedbackAttemptedLock.countDown();
                return super.getOwnFeedbackForUpdate(taskId, topUnit, applicationId, userCode);
            }
        };
        feedbackTasks.setDataSource(source);
        DevelopTaskManagerImpl developer = manager(ordinaryTasks, logs);
        DevelopTaskManagerImpl feedback = manager(feedbackTasks, metadataProbe(source, feedbackReadMetadata));
        TransactionTemplate transaction = new TransactionTemplate(new DataSourceTransactionManager(source));
        var executor = Executors.newFixedThreadPool(2);
        try {
            var closing = executor.submit(() -> transaction.execute(status -> {
                developer.changeIssueState("task", "C", user("developer"));
                developer.updateIssueLabels("task", List.of("feature", "triage"), user("developer"));
                producerHoldingLock.countDown();
                await(commitProducer);
                return true;
            }));
            Assertions.assertTrue(producerHoldingLock.await(5, TimeUnit.SECONDS));
            var commenting = executor.submit(() -> transaction.execute(status ->
                feedback.addFeedbackComment("task", "tenant", "app", "Still occurs", user("reporter"))));
            Assertions.assertTrue(feedbackAttemptedLock.await(5, TimeUnit.SECONDS));
            Assertions.assertFalse(feedbackReadMetadata.await(100, TimeUnit.MILLISECONDS),
                "Feedback must wait for the task write lock before reading metadata");
            commitProducer.countDown();
            Assertions.assertTrue(closing.get(5, TimeUnit.SECONDS));
            Assertions.assertEquals("reporter", commenting.get(5, TimeUnit.SECONDS).getUserCode());

            DevelopTaskInfo result = feedback.getFeedback("task", "tenant", "app", "reporter");
            Assertions.assertEquals("C", result.getTaskState());
            Assertions.assertNotNull(result.getCloseTime());
            Assertions.assertEquals("developer", result.getClosedBy());
            Assertions.assertEquals("feature,triage", result.getIssueLabels());
            Assertions.assertEquals(1, result.getCommentCount());
        } finally {
            commitProducer.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void feedbackEditWaitingForConcurrentAssignmentRejectsWithoutChangingBodyOrMetadata() throws Exception {
        DataSource source = database();
        DevelopTaskInfoDao ordinaryTasks = tasks(source);
        DevelopTaskLogDao logs = logs(source);
        seed(ordinaryTasks, logs);
        CountDownLatch producerHoldingLock = new CountDownLatch(1);
        CountDownLatch feedbackAttemptedLock = new CountDownLatch(1);
        CountDownLatch feedbackReadMetadata = new CountDownLatch(1);
        CountDownLatch commitProducer = new CountDownLatch(1);
        DevelopTaskInfoDao feedbackTasks = new DevelopTaskInfoDao() {
            @Override
            public Class<?> getPoClass() {
                return DevelopTaskInfo.class;
            }

            @Override
            public DevelopTaskInfo getOwnFeedbackForUpdate(String taskId, String topUnit, String applicationId, String userCode) {
                feedbackAttemptedLock.countDown();
                return super.getOwnFeedbackForUpdate(taskId, topUnit, applicationId, userCode);
            }
        };
        feedbackTasks.setDataSource(source);
        DevelopTaskManagerImpl developer = manager(ordinaryTasks, logs);
        DevelopTaskManagerImpl feedback = manager(feedbackTasks, metadataProbe(source, feedbackReadMetadata));
        TransactionTemplate transaction = new TransactionTemplate(new DataSourceTransactionManager(source));
        var executor = Executors.newFixedThreadPool(2);
        try {
            var assigning = executor.submit(() -> transaction.execute(status -> {
                developer.assignIssue("task", "developer", user("developer"));
                producerHoldingLock.countDown();
                await(commitProducer);
                return true;
            }));
            Assertions.assertTrue(producerHoldingLock.await(5, TimeUnit.SECONDS));
            var editing = executor.submit(() -> Assertions.assertThrows(ObjectException.class,
                () -> transaction.execute(status -> feedback.updateFeedback("task", "tenant", "app",
                    updateRequest(), user("reporter")))));
            Assertions.assertTrue(feedbackAttemptedLock.await(5, TimeUnit.SECONDS));
            Assertions.assertFalse(feedbackReadMetadata.await(100, TimeUnit.MILLISECONDS),
                "Feedback must wait for assignment to commit before reading metadata");
            commitProducer.countDown();
            Assertions.assertTrue(assigning.get(5, TimeUnit.SECONDS));
            Assertions.assertNotNull(editing.get(5, TimeUnit.SECONDS));

            DevelopTaskInfo result = feedback.getFeedback("task", "tenant", "app", "reporter");
            Assertions.assertEquals("Original", result.getTaskTitle());
            Assertions.assertEquals("developer", result.getTaskOfficer());
            Assertions.assertEquals("developer", result.getLastUpdator());
            Assertions.assertEquals("feature", result.getIssueLabels());
        } finally {
            commitProducer.countDown();
            executor.shutdownNow();
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            Assertions.assertTrue(latch.await(5, TimeUnit.SECONDS));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new AssertionError(ex);
        }
    }

    private static DataSource database() throws Exception {
        DriverManagerDataSource source = new DriverManagerDataSource(
            "jdbc:h2:mem:feedback_write_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000", "sa", "");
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

    private static DevelopTaskInfoDao tasks(DataSource source) {
        DevelopTaskInfoDao tasks = new DevelopTaskInfoDao();
        tasks.setDataSource(source);
        return tasks;
    }

    private static DevelopTaskLogDao logs(DataSource source) {
        DevelopTaskLogDao logs = new DevelopTaskLogDao();
        logs.setDataSource(source);
        return logs;
    }

    private static DevelopTaskLogDao metadataProbe(DataSource source, CountDownLatch feedbackReadMetadata) {
        DevelopTaskLogDao probe = new DevelopTaskLogDao() {
            @Override
            public Class<?> getPoClass() {
                return DevelopTaskLog.class;
            }

            @Override
            public List<DevelopTaskLog> listIssueMetadata(String taskId) {
                feedbackReadMetadata.countDown();
                return super.listIssueMetadata(taskId);
            }
        };
        probe.setDataSource(source);
        return probe;
    }

    private static DevelopTaskManagerImpl manager(DevelopTaskInfoDao tasks, DevelopTaskLogDao logs) {
        DevelopTaskManagerImpl manager = new DevelopTaskManagerImpl();
        ReflectionTestUtils.setField(manager, "developTaskInfoDao", tasks);
        ReflectionTestUtils.setField(manager, "developTaskLogDao", logs);
        return manager;
    }

    private static void seed(DevelopTaskInfoDao tasks, DevelopTaskLogDao logs) {
        DevelopTaskInfo issue = new DevelopTaskInfo();
        issue.setTaskId("task");
        issue.setTopUnit("tenant");
        issue.setApplicationId("app");
        issue.setTaskReporter("reporter");
        issue.setTaskState("O");
        issue.setTaskClass("F");
        issue.setTaskTitle("Original");
        issue.setTaskContent("<!-- locode-issue-template:feature@1 -->\n\nOriginal body");
        issue.setTaskPriority("C");
        issue.setUserCode("reporter");
        issue.setModuleId("module");
        tasks.saveIssue(issue);
        DevelopTaskLog metadata = new DevelopTaskLog();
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
        content.put("createTime", new Date(1_000_000L));
        JSONArray labels = new JSONArray();
        labels.add("feature");
        content.put("labels", labels);
        metadata.setLogContent(content.toJSONString());
        logs.saveIssueMetadata(metadata);
    }

    private static IssueFeedbackUpdateRequest updateRequest() {
        IssueFeedbackUpdateRequest request = new IssueFeedbackUpdateRequest();
        request.setTaskTitle("Updated");
        request.setTaskContent("Only description");
        request.setTaskPriority("D");
        return request;
    }

    private static UserInfo user(String code) {
        UserInfo user = new UserInfo();
        user.setUserCode(code);
        return user;
    }
}
