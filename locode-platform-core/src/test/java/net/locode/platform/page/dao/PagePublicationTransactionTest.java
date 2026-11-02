package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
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
class PagePublicationTransactionTest {
    private JdbcTemplate jdbc;
    private TransactionTemplate transaction;
    private PageDraftDao drafts;
    private PageDefineManager manager;
    private CountDownLatch initialRead;
    private PageDraft original;

    @BeforeEach
    void setup() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000");
        jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("CREATE TABLE workspace_lock (id VARCHAR PRIMARY KEY)");
        jdbc.update("INSERT INTO workspace_lock VALUES ('app')");
        jdbc.execute("CREATE TABLE page_draft (id VARCHAR PRIMARY KEY, content VARCHAR)");
        jdbc.execute("CREATE TABLE page_definition (id VARCHAR PRIMARY KEY, content VARCHAR)");
        original = new PageDraft();
        original.setPageId("page"); original.setApplicationId("app"); original.setTopUnit("tenant");
        original.setPageDefinition(JSON.parseObject("{\"body\":{\"id\":\"root\",\"component\":\"Container\"}}"));
        jdbc.update("INSERT INTO page_draft VALUES ('page', ?)", JSON.toJSONString(original));
        drafts = Mockito.mock(PageDraftDao.class);
        Mockito.when(drafts.getObjectById("page")).thenAnswer(call -> {
            PageDraft page = JSON.parseObject(jdbc.queryForObject("SELECT content FROM page_draft WHERE id='page'", String.class), PageDraft.class);
            if (initialRead != null) initialRead.countDown();
            return page;
        });
        Mockito.doAnswer(call -> {
            jdbc.update("UPDATE page_draft SET content=? WHERE id='page'", JSON.toJSONString(call.getArgument(1)));
            return null;
        }).when(drafts).updateObject(Mockito.any(String[].class), Mockito.any(PageDraft.class));
        PageDefineDao definitions = Mockito.mock(PageDefineDao.class);
        Mockito.when(definitions.getObjectById("page")).thenAnswer(call -> jdbc.query(
            "SELECT content FROM page_definition WHERE id='page'", (rs, index) -> JSON.parseObject(rs.getString(1), PageDefine.class)
        ).stream().findFirst().orElse(null));
        Mockito.doAnswer(call -> {
            jdbc.update("INSERT INTO page_definition VALUES ('page', ?)", JSON.toJSONString(call.getArgument(0)));
            return null;
        }).when(definitions).saveNewObject(Mockito.any(PageDefine.class));
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        Mockito.when(documents.lockDocument("app", null, ApplicationDocument.DOC_TYPE_WORKSPACE, null)).thenAnswer(call -> {
            jdbc.queryForObject("SELECT id FROM workspace_lock WHERE id='app' FOR UPDATE", String.class);
            return new ApplicationDocument();
        });
        PageDefineManagerImpl implementation = new PageDefineManagerImpl();
        ReflectionTestUtils.setField(implementation, "pageDraftDao", drafts);
        ReflectionTestUtils.setField(implementation, "pageDefineDao", definitions);
        ReflectionTestUtils.setField(implementation, "applicationDocumentManager", documents);
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        ApplicationInfo application = new ApplicationInfo(); application.setApplicationId("app"); application.setTopUnit("tenant");
        Mockito.when(applications.getObjectExcludeLazyById("app")).thenReturn(application);
        ReflectionTestUtils.setField(implementation, "applicationInfoDao", applications);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(dataSource);
        transaction = new TransactionTemplate(transactions);
        ProxyFactory proxy = new ProxyFactory(implementation);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        manager = (PageDefineManager) proxy.getProxy();
    }

    @Test
    void aConcurrentDraftSaveWinsTheLockAndRejectsTheStalePublication() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch writerReady = new CountDownLatch(1);
        CountDownLatch commitSave = new CountDownLatch(1);
        initialRead = new CountDownLatch(1);
        String expected = PagePublicationDigest.digest(original);
        try {
            var writer = executor.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT id FROM workspace_lock WHERE id='app' FOR UPDATE", String.class);
                original.setPageName("另一个客户端保存的页面");
                jdbc.update("UPDATE page_draft SET content=? WHERE id='page'", JSON.toJSONString(original));
                writerReady.countDown();
                try { Assertions.assertTrue(commitSave.await(5, TimeUnit.SECONDS)); }
                catch (InterruptedException error) { throw new IllegalStateException(error); }
            }));
            Assertions.assertTrue(writerReady.await(5, TimeUnit.SECONDS));
            var publisher = executor.submit(() -> manager.publishPageDraft("page", "publisher", expected));
            Assertions.assertTrue(initialRead.await(5, TimeUnit.SECONDS));
            commitSave.countDown();
            writer.get(5, TimeUnit.SECONDS);
            ExecutionException failure = Assertions.assertThrows(ExecutionException.class, () -> publisher.get(5, TimeUnit.SECONDS));
            Assertions.assertEquals(409, Assertions.assertInstanceOf(ObjectException.class, failure.getCause()).getExceptionCode());
            Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM page_definition", Integer.class));
        } finally {
            commitSave.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void failureUpdatingPublicationMetadataRollsBackTheFormalCopy() {
        original.setTopUnit(null);
        String before = JSON.toJSONString(original);
        jdbc.update("UPDATE page_draft SET content=? WHERE id='page'", before);
        Mockito.doThrow(new IllegalStateException("simulated database failure"))
            .when(drafts).updateObject(Mockito.eq(new String[]{"publishTime"}), Mockito.any(PageDraft.class));
        Assertions.assertThrows(IllegalStateException.class, () -> manager.publishPageDraft("page", "publisher", PagePublicationDigest.digest(original)));
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM page_definition", Integer.class));
        Assertions.assertEquals(before, jdbc.queryForObject("SELECT content FROM page_draft WHERE id='page'", String.class));
    }
}
