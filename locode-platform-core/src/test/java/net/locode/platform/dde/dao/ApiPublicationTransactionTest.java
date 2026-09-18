package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Real JDBC transactions/row locks; isolated in-memory tables never access application data. */
class ApiPublicationTransactionTest {
    private JdbcTemplate jdbc;
    private TransactionTemplate transaction;
    private OptApiDraftDao drafts;
    private OptApiInfoManager manager;
    private net.locode.platform.dde.engine.RouteMetadata routes;
    private OptApiInfoCache apiCache;
    private CountDownLatch initialRead;
    private OptApiDraft original;

    @BeforeEach
    void setup() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000");
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("CREATE TABLE workspace_lock (id VARCHAR PRIMARY KEY)");
        jdbc.update("INSERT INTO workspace_lock VALUES ('app')");
        jdbc.execute("CREATE TABLE api_draft (id VARCHAR PRIMARY KEY, content VARCHAR)");
        jdbc.execute("CREATE TABLE api_definition (id VARCHAR PRIMARY KEY, content VARCHAR)");
        original = new OptApiDraft();
        original.setOptApiId("api"); original.setApplicationId("app"); original.setTopUnit("tenant");
        original.setDataOptDescJson(JSON.parseObject("{\"type\":\"define-data\",\"value\":1}"));
        jdbc.update("INSERT INTO api_draft VALUES ('api', ?)", JSON.toJSONString(original));
        drafts = Mockito.mock(OptApiDraftDao.class);
        Mockito.when(drafts.getObjectById("api")).thenAnswer(call -> {
            OptApiDraft api = JSON.parseObject(jdbc.queryForObject("SELECT content FROM api_draft WHERE id='api'", String.class), OptApiDraft.class);
            if (initialRead != null) initialRead.countDown();
            return api;
        });
        Mockito.doAnswer(call -> {
            jdbc.update("UPDATE api_draft SET content=? WHERE id='api'", JSON.toJSONString(call.getArgument(1)));
            return null;
        }).when(drafts).updateObject(Mockito.any(String[].class), Mockito.any(OptApiDraft.class));
        OptApiInfoDao definitions = Mockito.mock(OptApiInfoDao.class);
        Mockito.when(definitions.getObjectById("api")).thenAnswer(call -> jdbc.query(
            "SELECT content FROM api_definition WHERE id='api'", (rs, index) -> JSON.parseObject(rs.getString(1), OptApiInfo.class)
        ).stream().findFirst().orElse(null));
        Mockito.doAnswer(call -> {
            jdbc.update("INSERT INTO api_definition VALUES ('api', ?)", JSON.toJSONString(call.getArgument(0)));
            return null;
        }).when(definitions).saveNewObject(Mockito.any(OptApiInfo.class));
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        Mockito.when(documents.lockDocument("app", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null)).thenAnswer(call -> {
            jdbc.queryForObject("SELECT id FROM workspace_lock WHERE id='app' FOR UPDATE", String.class);
            return new ApplicationDocument();
        });
        OptApiInfoManagerImpl implementation = new OptApiInfoManagerImpl();
        ReflectionTestUtils.setField(implementation, "optApiDraftDao", drafts);
        ReflectionTestUtils.setField(implementation, "optApiInfoDao", definitions);
        ReflectionTestUtils.setField(implementation, "applicationDocumentManager", documents);
        routes = Mockito.mock(net.locode.platform.dde.engine.RouteMetadata.class);
        ReflectionTestUtils.setField(implementation, "routeMetadata", routes);
        apiCache = Mockito.mock(OptApiInfoCache.class);
        ReflectionTestUtils.setField(implementation, "optApiInfoCache", apiCache);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(dataSource);
        transaction = new TransactionTemplate(transactions);
        ProxyFactory proxy = new ProxyFactory(implementation);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        manager = (OptApiInfoManager) proxy.getProxy();
    }

    @Test
    void aConcurrentDraftSaveWinsTheLockAndRejectsTheStalePublication() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch writerReady = new CountDownLatch(1);
        CountDownLatch commitSave = new CountDownLatch(1);
        initialRead = new CountDownLatch(1);
        String expected = ApiPublicationDigest.digest(original);
        try {
            var writer = executor.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT id FROM workspace_lock WHERE id='app' FOR UPDATE", String.class);
                original.setOptName("另一个客户端保存的接口");
                jdbc.update("UPDATE api_draft SET content=? WHERE id='api'", JSON.toJSONString(original));
                writerReady.countDown();
                try { Assertions.assertTrue(commitSave.await(5, TimeUnit.SECONDS)); }
                catch (InterruptedException error) { throw new IllegalStateException(error); }
            }));
            Assertions.assertTrue(writerReady.await(5, TimeUnit.SECONDS));
            var publisher = executor.submit(() -> manager.publishOptApiDraft("api", "publisher", expected));
            Assertions.assertTrue(initialRead.await(5, TimeUnit.SECONDS));
            commitSave.countDown();
            writer.get(5, TimeUnit.SECONDS);
            ExecutionException failure = Assertions.assertThrows(ExecutionException.class, () -> publisher.get(5, TimeUnit.SECONDS));
            Assertions.assertEquals(409, Assertions.assertInstanceOf(ObjectException.class, failure.getCause()).getExceptionCode());
            Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM api_definition", Integer.class));
            Mockito.verifyNoInteractions(routes, apiCache);
        } finally {
            commitSave.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void failureUpdatingPublicationMetadataRollsBackTheFormalCopy() {
        Mockito.doThrow(new IllegalStateException("simulated database failure"))
            .when(drafts).updateObject(Mockito.any(String[].class), Mockito.any(OptApiDraft.class));
        Assertions.assertThrows(IllegalStateException.class, () -> manager.publishOptApiDraft("api", "publisher", ApiPublicationDigest.digest(original)));
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM api_definition", Integer.class));
        Mockito.verifyNoInteractions(routes, apiCache);
    }
}
