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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * 发布尝试回执的事务语义：begin/finish 以 REQUIRES_NEW 独立提交，
 * 平台事务回滚后回执仍存活且标记 unknown，进行中的同指纹重放被拒绝。
 */
class MetadataPublishReceiptTest {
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
            String id = ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "tester", "DDL");
            ReflectionTestUtils.invokeMethod(design, "finishPublishAttempt", id, JSONObject.of("status", "published"));
            assertEquals("running", JSONObject.parseObject(dao.getObjectById(id).getPublishComment()).getString("status"));
            throw new IllegalStateException("platform rollback after DDL");
        }));
        assertEquals("unknown", JSONObject.parseObject(dao.getObjectById(fingerprint.substring(0,32)).getPublishComment()).getString("status"));
        // 已完结（unknown）的同指纹回执允许人工重试：覆盖更新为 running。
        new TransactionTemplate(manager).execute(status ->
                ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "tester", "DDL"));
        assertEquals("running", JSONObject.parseObject(dao.getObjectById(fingerprint.substring(0,32)).getPublishComment()).getString("status"));
        // 进行中（running）的同指纹回执拒绝并发重入。
        assertThrows(Exception.class, () ->
                ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", fingerprint, draft, "tester", "DDL"));
        new TransactionTemplate(manager).execute(status -> {
            String id = ReflectionTestUtils.invokeMethod(design, "beginPublishAttempt", second, draft, "tester", "DDL");
            ReflectionTestUtils.invokeMethod(design, "finishPublishAttempt", id, JSONObject.of("status", "published"));
            return null;
        });
        assertEquals("published", JSONObject.parseObject(dao.getObjectById(second.substring(0,32)).getPublishComment()).getString("status"));
    }
}
