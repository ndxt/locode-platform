package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.WorkspaceReconciliationDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Isolated JDBC coverage for query labels, application scoping, rollback and row locks. */
class WorkspaceReconciliationTransactionTest {
    private JdbcTemplate jdbc;
    private WorkspaceSyncManager manager;
    private ApplicationDocumentManager documents;
    private TransactionTemplate transaction;
    private UserInfo user;

    @BeforeEach
    void setup() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:reconcile_" + UUID.randomUUID()
            + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000", "sa", "");
        jdbc = new JdbcTemplate(source);
        jdbc.execute("create table F_APPLICATION_DOCUMENT (DOC_ID varchar(32) primary key, APPLICATION_ID varchar(32), MODULE_ID varchar(64), DOC_TYPE varchar(32), DOC_NAME varchar(100), DOC_SUMMARY varchar(200), DOC_CONTENT longtext, IS_DELETED char(1) default 'F', CREATOR varchar(32), CREATE_TIME timestamp, LAST_UPDATOR varchar(32), LAST_UPDATE_TIME timestamp)");
        jdbc.execute("create table F_PAGE_DRAFT (PAGE_ID varchar primary key, APPLICATION_ID varchar, PAGE_NAME varchar, IS_DELETED char, PAGE_DEFINITION longtext, APP_PAGE_DEFINITION longtext, LAST_UPDATE_TIME timestamp)");
        jdbc.execute("create table F_PAGE_DEFINE (PAGE_ID varchar primary key, APPLICATION_ID varchar, PAGE_NAME varchar, IS_DELETED char)");
        jdbc.execute("create table F_OPT_API_DRAFT (OPT_API_ID varchar primary key, APPLICATION_ID varchar, OPT_NAME varchar, IS_DELETED char, DATA_OPT_DESC_JSON longtext, SCHEMA_PROPS longtext, TASK_TYPE varchar, LAST_UPDATE_TIME timestamp)");
        jdbc.execute("create table F_OPT_API_INFO (OPT_API_ID varchar primary key, APPLICATION_ID varchar, OPT_NAME varchar, IS_DELETED char)");
        jdbc.execute("create table F_FLOW_DEFINE (FLOW_CODE varchar, FLOW_VERSION int, APPLICATION_ID varchar, FLOW_NAME varchar, IS_DELETED char, FLOW_JSON_DESC longtext, LAST_UPDATE_TIME timestamp, primary key(FLOW_CODE,FLOW_VERSION))");
        ApplicationDocumentDao dao = new ApplicationDocumentDao();
        dao.setDataSource(source);
        ApplicationDocumentManagerImpl implementation = new ApplicationDocumentManagerImpl();
        ReflectionTestUtils.setField(implementation, "applicationDocumentDao", dao);
        documents = spy(implementation);
        WorkspaceReconciliationDao inventory = new WorkspaceReconciliationDao();
        ReflectionTestUtils.setField(inventory, "documents", dao);
        WorkspaceSyncManagerImpl sync = new WorkspaceSyncManagerImpl();
        ReflectionTestUtils.setField(sync, "applicationDocumentManager", documents);
        ReflectionTestUtils.setField(sync, "reconciliationDao", inventory);
        ApplicationInfoDao apps = mock(ApplicationInfoDao.class);
        when(apps.getObjectExcludeLazyById("app")).thenReturn(new ApplicationInfo());
        ReflectionTestUtils.setField(sync, "applicationInfoDao", apps);
        var transactions = new DataSourceTransactionManager(source);
        transaction = new TransactionTemplate(transactions);
        ProxyFactory proxy = new ProxyFactory(sync);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        manager = (WorkspaceSyncManager) proxy.getProxy();
        user = new UserInfo();
        user.setUserCode("tester");
        transaction.execute(status -> documents.saveSingletonDocument("app", "workspace",
            "{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},\"fileTree\":{\"nodes\":[],\"tombstones\":[]}}", "tester"));
        jdbc.update("insert into F_APPLICATION_DOCUMENT (DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_NAME,DOC_CONTENT) values ('doc','app','old-module','tableDesign','Design','{\"tables\":[]}')");
    }

    private JSONObject command() {
        JSONObject preview = manager.previewReconciliation("app", null);
        JSONArray items = new JSONArray();
        for (Object value : preview.getJSONArray("items")) {
            JSONObject item = (JSONObject) value;
            if ("missing".equals(item.getString("status"))) items.add(JSONObject.of("identity", item.get("identity"), "fingerprint", item.get("fingerprint")));
        }
        return JSONObject.of("operationId", UUID.randomUUID().toString(), "clientId", "test", "baseRevision", preview.get("revision"), "items", items);
    }

    @Test
    void actualInventorySeparatesApplicationsAndOnlyPublishedVersionsWithoutChangingSource() {
        jdbc.update("insert into F_APPLICATION_DOCUMENT (DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_CONTENT) values ('other','other','tableDesign','invalid')");
        jdbc.update("insert into F_OPT_API_INFO values ('formal','app','Only published','F')");
        jdbc.update("insert into F_OPT_API_DRAFT values ('api','app','Api','F','{\"nodes\":[],\"edges\":[]}',null,'P',null)");
        jdbc.update("insert into F_PAGE_DRAFT values ('mobile','app','Mobile','F',null,'{\"body\":[]}',null)");
        jdbc.update("insert into F_FLOW_DEFINE values ('flow',0,'app','Flow','F','{\"nodeList\":[],\"transList\":[]}',null),('flow',1,'app','Flow','F','{}',null)");
        JSONObject preview = manager.previewReconciliation("app", null);
        assertEquals(5, preview.getJSONArray("items").size());
        assertTrue(preview.getJSONArray("items").stream().noneMatch(value -> "other".equals(((JSONObject) value).getString("remoteId"))));
        JSONObject api = preview.getJSONArray("items").stream().map(value -> (JSONObject) value)
            .filter(item -> "api".equals(item.getString("remoteId"))).findFirst().orElseThrow();
        assertEquals("P", api.getString("apiTaskType"));
        assertEquals(1, preview.getJSONArray("items").stream().map(value -> (JSONObject) value).filter(item -> "blocked".equals(item.getString("status"))).count());
        JSONObject result = manager.reconcile("app", command(), user);
        assertEquals("1", result.getString("revision"));
        assertEquals(4, manager.getChanges("app", "0").getJSONArray("changes").getJSONObject(0).getJSONArray("nodes").size());
        assertEquals("{\"tables\":[]}", jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_ID='doc'", String.class));
        assertNull(jdbc.queryForObject("select LAST_UPDATE_TIME from F_APPLICATION_DOCUMENT where DOC_ID='doc'", java.sql.Timestamp.class));
        assertEquals("old-module", jdbc.queryForObject("select MODULE_ID from F_APPLICATION_DOCUMENT where DOC_ID='doc'", String.class));
    }

    @Test
    void failureAfterDirectoryWriteRollsBackNodesRevisionAndReceipt() {
        JSONObject request = command();
        AtomicInteger writes = new AtomicInteger();
        doAnswer(call -> {
            Object result = call.callRealMethod();
            if (writes.incrementAndGet() == 2) throw new IllegalStateException("simulated receipt failure");
            return result;
        }).when(documents).updateLockedDocument(any(), anyString(), anyString(), any());
        assertThrows(IllegalStateException.class, () -> manager.reconcile("app", request, user));
        JSONObject state = documents.getDocumentJson("app", null, "workspace", null);
        assertEquals("0", state.getJSONObject("workspaceSync").getString("revision"));
        assertTrue(state.getJSONObject("fileTree").getJSONArray("nodes").isEmpty());
        assertFalse(state.toJSONString().contains(request.getString("operationId")));
        assertEquals("F", jdbc.queryForObject("select IS_DELETED from F_APPLICATION_DOCUMENT where DOC_ID='doc'", String.class));
    }

    @Test
    void concurrentDeleteWinsWorkspaceLockAndBlocksStaleReconciliation() throws Exception {
        JSONObject request = command();
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try {
            var writer = executor.submit(() -> transaction.execute(status -> {
                documents.lockDocument("app", null, "workspace", null);
                locked.countDown();
                try { if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("timeout"); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException(e); }
                jdbc.update("update F_APPLICATION_DOCUMENT set IS_DELETED='T' where DOC_ID='doc'");
                return null;
            }));
            assertTrue(locked.await(5, TimeUnit.SECONDS));
            var recovery = executor.submit(() -> manager.reconcile("app", request, user));
            release.countDown();
            writer.get(5, TimeUnit.SECONDS);
            var error = assertThrows(java.util.concurrent.ExecutionException.class, () -> recovery.get(5, TimeUnit.SECONDS));
            assertInstanceOf(ObjectException.class, error.getCause());
            assertEquals(409, ((ObjectException) error.getCause()).getExceptionCode());
            assertEquals("0", manager.getChanges("app", "0").getString("revision"));
            assertEquals("T", jdbc.queryForObject("select IS_DELETED from F_APPLICATION_DOCUMENT where DOC_ID='doc'", String.class));
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }
}
