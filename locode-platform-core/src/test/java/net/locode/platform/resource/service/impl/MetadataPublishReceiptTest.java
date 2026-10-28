package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * 发布尝试回执的事务语义：begin/finish 以 REQUIRES_NEW 独立提交，
 * 平台事务回滚后回执仍存活且标记 unknown，进行中的同指纹重放被拒绝。
 */
class MetadataPublishReceiptTest {
    @Test void interruptedAttemptRequiresSameReceiptAndReadbackAndNeverReplaysDdl() {
        var dataSource = new DriverManagerDataSource("jdbc:h2:mem:review_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        new JdbcTemplate(dataSource).execute("create table f_table_publish_log(publish_ID varchar(64) primary key,service_id varchar(64),Table_ID varchar(64),change_Script clob,publish_comment clob,publisher varchar(64),publish_time timestamp)");
        var transactions = new DataSourceTransactionManager(dataSource);
        var dao = new MetaPublishLogDao(); dao.setDataSource(dataSource);
        var design = new TableStructManagerImpl();
        var drafts = org.mockito.Mockito.mock(net.locode.platform.resource.dao.TableStructDao.class);
        var metadata = org.mockito.Mockito.mock(net.locode.platform.resource.dao.MetaTableDao.class);
        var readback = org.mockito.Mockito.mock(net.locode.platform.resource.service.MetaDataManager.class);
        var resources = org.mockito.Mockito.mock(net.locode.platform.resource.service.ProjectResourceWriteManager.class);
        var cache = org.mockito.Mockito.mock(net.locode.platform.resource.service.MetaDataCache.class);
        var database = org.mockito.Mockito.mock(net.locode.platform.resource.po.DataService.class);
        var draft = new TableStruct(); draft.setTableId("draft"); draft.setServiceId("db"); draft.setTableName("DEMO");
        var user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("reviewer");
        var targets = new net.locode.platform.resource.service.ProjectResourceWriteManager.Targets(java.util.Set.of("db"), java.util.Map.of("db", "tenant"),
                java.util.Map.of("draft", "db"), java.util.Map.of(), java.util.Map.of());
        ReflectionTestUtils.setField(design, "metaPublishLogDao", dao); ReflectionTestUtils.setField(design, "transactionManager", transactions);
        ReflectionTestUtils.setField(design, "tableStructDao", drafts); ReflectionTestUtils.setField(design, "metaTableDao", metadata);
        ReflectionTestUtils.setField(design, "metaDataManager", readback); ReflectionTestUtils.setField(design, "projectResourceWrites", resources);
        ReflectionTestUtils.setField(design, "metaDataCache", cache);
        org.mockito.Mockito.when(drafts.getObjectById("draft")).thenReturn(draft); org.mockito.Mockito.when(drafts.lockById("draft")).thenReturn(draft);
        org.mockito.Mockito.when(cache.getDataService("db")).thenReturn(database);
        org.mockito.Mockito.when(database.getDBType()).thenReturn(com.centit.support.database.utils.DBType.H2);
        org.mockito.Mockito.when(resources.resolve(org.mockito.Mockito.any(), org.mockito.Mockito.any(), org.mockito.Mockito.any(), org.mockito.Mockito.any())).thenReturn(targets);
        org.mockito.Mockito.when(resources.execute(org.mockito.Mockito.eq(targets), org.mockito.Mockito.anyMap(), org.mockito.Mockito.eq(user), org.mockito.Mockito.any()))
                .thenAnswer(call -> ((java.util.function.Supplier<?>) call.getArgument(3)).get());
        String fingerprint = "c".repeat(64);
        String id = ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "original", "create table DEMO(ID int)", "A".repeat(22));
        JSONObject before = JSONObject.parseObject(dao.getObjectById(id).getPublishComment());
        String receipt = net.locode.platform.resource.utils.TableStructureState.hash(before);
        assertEquals(1, design.listPublishAttempts("draft").size());
        assertThrows(Exception.class, () -> design.reconcilePublishAttempt("draft", id, "0".repeat(64), java.util.Map.of(), user));
        org.mockito.Mockito.when(readback.getRealTableWithColumns("db", "DEMO")).thenThrow(new IllegalStateException("Cannot connect"));
        assertThrows(IllegalStateException.class, () -> design.reconcilePublishAttempt("draft", id, receipt, java.util.Map.of(), user));
        assertEquals(before, JSONObject.parseObject(dao.getObjectById(id).getPublishComment()));
        org.mockito.Mockito.doReturn(null).when(readback).getRealTableWithColumns("db", "DEMO");
        JSONObject result = design.reconcilePublishAttempt("draft", id, receipt, java.util.Map.of(), user);
        assertEquals("reconciled", result.getString("status")); assertEquals("running", result.getString("previousStatus"));
        assertEquals("PREVIEW_PUBLISH", result.getString("nextAction")); assertEquals(false, result.getBooleanValue("automaticRetryAllowed"));
        assertEquals(result, design.reconcilePublishAttempt("draft", id, receipt, java.util.Map.of(), user));
        assertEquals(0, design.listPublishAttempts("draft").size());
        org.mockito.Mockito.verify(readback, org.mockito.Mockito.never()).syncDb(org.mockito.Mockito.anyString(), org.mockito.Mockito.anyString(), org.mockito.Mockito.any(String[].class));
        assertEquals("create table DEMO(ID int)", dao.getObjectById(id).getChangeScript());
        // A fresh explicit publish may reserve the same fingerprint after reconciliation.
        assertEquals(id, ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "reviewer", "DDL", "B".repeat(22)));
    }

    @Test void receiptSurvivesRollbackAndSuccessIsWrittenOnlyAfterCommit() {
        var dataSource = new DriverManagerDataSource("jdbc:h2:mem:receipt_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("create table f_table_publish_log(publish_ID varchar(64) primary key,service_id varchar(64),Table_ID varchar(64),change_Script clob,publish_comment clob,publisher varchar(64),publish_time timestamp)");
        var manager = new DataSourceTransactionManager(dataSource);
        var dao = new MetaPublishLogDao(); dao.setDataSource(dataSource);
        var design = new TableStructManagerImpl();
        ReflectionTestUtils.setField(design, "metaPublishLogDao", dao);
        ReflectionTestUtils.setField(design, "transactionManager", manager);
        var draft = new TableStruct(); draft.setTableId("draft"); draft.setServiceId("db");
        String fingerprint = "a".repeat(64), second = "b".repeat(64);
        assertThrows(IllegalStateException.class, () -> new TransactionTemplate(manager).execute(status -> {
            String id = ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "tester", "DDL", "C".repeat(22));
            ReflectionTestUtils.invokeMethod(design, "finishPublishAttempt", id, JSONObject.of("status", "published", "executionId", "C".repeat(22)));
            assertEquals("running", JSONObject.parseObject(dao.getObjectById(id).getPublishComment()).getString("status"));
            throw new IllegalStateException("platform rollback after DDL");
        }));
        assertEquals("unknown", JSONObject.parseObject(dao.getObjectById(fingerprint.substring(0,32)).getPublishComment()).getString("status"));
        // 已完结（unknown）的同指纹回执允许人工重试：覆盖更新为 running。
        new TransactionTemplate(manager).execute(status ->
                ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "tester", "DDL", "D".repeat(22)));
        assertEquals("running", JSONObject.parseObject(dao.getObjectById(fingerprint.substring(0,32)).getPublishComment()).getString("status"));
        // 进行中（running）的同指纹回执拒绝并发重入。
        assertThrows(Exception.class, () ->
                ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "tester", "DDL", "E".repeat(22)));
        new TransactionTemplate(manager).execute(status -> {
            String id = ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", second, draft, "tester", "DDL", "F".repeat(22));
            ReflectionTestUtils.invokeMethod(design, "finishPublishAttempt", id, JSONObject.of("status", "published", "executionId", "F".repeat(22)));
            return null;
        });
        assertEquals("published", JSONObject.parseObject(dao.getObjectById(second.substring(0,32)).getPublishComment()).getString("status"));
    }

    @Test void delayedCompletionCannotOverwriteReconciliationOrANewerExecutionOfTheSameFingerprint() throws Exception {
        var dataSource = new DriverManagerDataSource("jdbc:h2:mem:late_receipt_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        new JdbcTemplate(dataSource).execute("create table f_table_publish_log(publish_ID varchar(64) primary key,service_id varchar(64),Table_ID varchar(64),change_Script clob,publish_comment clob,publisher varchar(64),publish_time timestamp)");
        var transactions = new DataSourceTransactionManager(dataSource); var dao = new MetaPublishLogDao(); dao.setDataSource(dataSource);
        var design = new TableStructManagerImpl(); var draft = new TableStruct(); draft.setTableId("draft"); draft.setServiceId("db"); draft.setTableName("DEMO");
        var user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("reviewer");
        var drafts = org.mockito.Mockito.mock(net.locode.platform.resource.dao.TableStructDao.class);
        var metadata = org.mockito.Mockito.mock(net.locode.platform.resource.dao.MetaTableDao.class);
        var readback = org.mockito.Mockito.mock(net.locode.platform.resource.service.MetaDataManager.class);
        var resources = org.mockito.Mockito.mock(net.locode.platform.resource.service.ProjectResourceWriteManager.class);
        var cache = org.mockito.Mockito.mock(net.locode.platform.resource.service.MetaDataCache.class);
        var database = org.mockito.Mockito.mock(net.locode.platform.resource.po.DataService.class);
        var targets = new net.locode.platform.resource.service.ProjectResourceWriteManager.Targets(java.util.Set.of("db"), java.util.Map.of("db", "tenant"), java.util.Map.of("draft", "db"), java.util.Map.of(), java.util.Map.of());
        ReflectionTestUtils.setField(design, "metaPublishLogDao", dao); ReflectionTestUtils.setField(design, "transactionManager", transactions);
        ReflectionTestUtils.setField(design, "tableStructDao", drafts); ReflectionTestUtils.setField(design, "metaTableDao", metadata); ReflectionTestUtils.setField(design, "metaDataManager", readback);
        ReflectionTestUtils.setField(design, "projectResourceWrites", resources); ReflectionTestUtils.setField(design, "metaDataCache", cache);
        org.mockito.Mockito.when(drafts.lockById("draft")).thenReturn(draft); org.mockito.Mockito.when(cache.getDataService("db")).thenReturn(database);
        org.mockito.Mockito.when(database.getDBType()).thenReturn(com.centit.support.database.utils.DBType.H2);
        org.mockito.Mockito.when(resources.resolve(org.mockito.Mockito.any(), org.mockito.Mockito.any(), org.mockito.Mockito.any(), org.mockito.Mockito.any())).thenReturn(targets);
        org.mockito.Mockito.when(resources.execute(org.mockito.Mockito.eq(targets), org.mockito.Mockito.anyMap(), org.mockito.Mockito.eq(user), org.mockito.Mockito.any())).thenAnswer(call -> ((java.util.function.Supplier<?>) call.getArgument(3)).get());
        String fingerprint = "d".repeat(64), oldExecution = "G".repeat(22), newExecution = "H".repeat(22);
        String id = ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "original", "old DDL", oldExecution);
        JSONObject before = JSONObject.parseObject(dao.getObjectById(id).getPublishComment());
        CountDownLatch committed = new CountDownLatch(1), releaseOldCompletion = new CountDownLatch(1); var worker = Executors.newSingleThreadExecutor();
        try {
            var oldCompletion = worker.submit(() -> new TransactionTemplate(transactions).execute(status -> {
                org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
                    @Override public int getOrder() { return Integer.MIN_VALUE; }
                    @Override public void afterCompletion(int completion) {
                        committed.countDown();
                        try { if (!releaseOldCompletion.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("Completion latch timed out"); }
                        catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); throw new IllegalStateException(interrupted); }
                    }
                });
                ReflectionTestUtils.invokeMethod(design, "finishPublishAttempt", id, JSONObject.of("status", "published", "executionId", oldExecution)); return null;
            }));
            org.junit.jupiter.api.Assertions.assertTrue(committed.await(5, TimeUnit.SECONDS));
            JSONObject reconciled = design.reconcilePublishAttempt("draft", id, net.locode.platform.resource.utils.TableStructureState.hash(before), java.util.Map.of(), user);
            assertEquals("reconciled", reconciled.getString("status"));
            ReflectionTestUtils.invokeMethod(design, "savePublishAttempt", id, JSONObject.of("status", "published", "executionId", oldExecution));
            assertEquals(reconciled, JSONObject.parseObject(dao.getObjectById(id).getPublishComment()));
            assertEquals(id, ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "reviewer", "new DDL", newExecution));
            JSONObject newer = JSONObject.parseObject(dao.getObjectById(id).getPublishComment());
            releaseOldCompletion.countDown(); oldCompletion.get(5, TimeUnit.SECONDS);
            assertEquals(newer, JSONObject.parseObject(dao.getObjectById(id).getPublishComment())); assertEquals("running", newer.getString("status"));
            JSONObject published = JSONObject.of("status", "published", "executionId", newExecution);
            ReflectionTestUtils.invokeMethod(design, "savePublishAttempt", id, published);
            ReflectionTestUtils.invokeMethod(design, "savePublishAttempt", id, JSONObject.of("status", "unknown", "executionId", oldExecution));
            assertEquals(published, JSONObject.parseObject(dao.getObjectById(id).getPublishComment())); assertEquals("new DDL", dao.getObjectById(id).getChangeScript());
        } finally { releaseOldCompletion.countDown(); worker.shutdownNow(); }
    }
}
