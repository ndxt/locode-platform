package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.impl.ApplicationDocumentManagerImpl;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import net.locode.platform.ontology.utils.OntologyIdentity;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.AbstractDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Real DAO/manager transactions; only authentication and unrelated source adapters are mocked. */
class OntologyPersistenceIntegrationTest {
    private static final List<String> TABLES = List.of("F_ONTOLOGY_DEPENDENCY",
            "F_ONTOLOGY_DEFINE",
            "F_APPLICATION_DOCUMENT", "F_MODULE_INFO");

    @ParameterizedTest @ValueSource(booleans = {false, true})
    void transactionsConcurrencyAndMigration(boolean mysql) throws Exception {
        String url = System.getenv("ONTOLOGY_TEST_MYSQL_URL");
        assumeTrue(!mysql || (url != null && url.matches("jdbc:mysql://[^/]+/test(?:\\?.*)?")),
                "Dedicated MySQL test database not configured");
        com.zaxxer.hikari.HikariDataSource delegate = new com.zaxxer.hikari.HikariDataSource();
        delegate.setJdbcUrl(mysql ? url : "jdbc:h2:mem:ontology_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000");
        delegate.setMaximumPoolSize(4);
        delegate.setMinimumIdle(0);
        delegate.setUsername(mysql ? System.getenv("ONTOLOGY_TEST_MYSQL_USER") : "sa");
        delegate.setPassword(mysql ? System.getenv("ONTOLOGY_TEST_MYSQL_PASSWORD") : "");
        String prefix = "ont_test_" + UUID.randomUUID().toString().replace("-", "").substring(0, 8) + "_";
        DataSource source = prefixed(delegate, prefix);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        try {
            jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar(32) primary key, APPLICATION_ID varchar(32))");
            jdbc.execute("insert into F_MODULE_INFO values ('m', 'a')");
            jdbc.execute("create table F_APPLICATION_DOCUMENT (DOC_ID varchar(32) primary key, APPLICATION_ID varchar(32), "
                    + "MODULE_ID varchar(32), DOC_TYPE varchar(32), DOC_NAME varchar(64), DOC_SUMMARY varchar(200), "
                    + "DOC_CONTENT longtext, IS_DELETED char(1) default 'F', CREATOR varchar(32), CREATE_TIME timestamp, LAST_UPDATOR varchar(32), LAST_UPDATE_TIME timestamp)");
            String ddl = Files.readString(Path.of("../locode-background-apis/deploy/sql/p10_create_f_ontology.sql"))
                    .replaceAll("(?m)^--.*$", "");
            for (String statement : ddl.split(";")) { if (!statement.isBlank()) { jdbc.execute(statement); } }

            ApplicationDocumentDao documentDao = dao(new ApplicationDocumentDao(), source);
            ApplicationDocumentManagerImpl documents = new ApplicationDocumentManagerImpl();
            ReflectionTestUtils.setField(documents, "applicationDocumentDao", documentDao);
            OntologyDraftStore store = new OntologyDraftStore();
            ReflectionTestUtils.setField(store, "documentManager", OntologyWorkspaceFixture.store(documents));
            OntologyDefineDao definitions = dao(new OntologyDefineDao(), source);
            OntologyDependencyDao dependencies = spy(dao(new OntologyDependencyDao(), source));
            OntologyManagerImpl manager = new OntologyManagerImpl();
            ReflectionTestUtils.setField(manager, "draftStore", store);
            ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
            ReflectionTestUtils.setField(manager, "dependencyDao", dependencies);
            OntologyAccess access = mock(OntologyAccess.class);
            ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("a"); app.setTopUnit("t");
            when(access.requireModule("a", "m", true)).thenReturn(app);
            when(access.currentUser()).thenReturn("u");
            ReflectionTestUtils.setField(manager, "access", access);
            OntologyValidationService validation = mock(OntologyValidationService.class);
            when(validation.validateDocuments(anyMap())).thenAnswer(call -> new ArrayList<>());
            when(validation.hasBlockingError(anyList())).thenCallRealMethod();
            ReflectionTestUtils.setField(manager, "ontologyValidationService", validation);
            TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(source));
            JSONObject initial = definition();
            tx.execute(status -> manager.saveDraft("a", "m", null, initial, 0, "u"));
            ExecutorService pool = Executors.newFixedThreadPool(2);
            try {
                CountDownLatch start = new CountDownLatch(1);
                Callable<Boolean> save = () -> {
                    start.await();
                    try { tx.execute(status -> manager.saveDraft("a", "m", null, definition(), 1, "u")); return true; }
                    catch (com.centit.support.common.ObjectException conflict) { return false; }
                };
                Future<Boolean> first = pool.submit(save); Future<Boolean> second = pool.submit(save); start.countDown();
                assertNotEquals(first.get(120, TimeUnit.SECONDS), second.get(120, TimeUnit.SECONDS));
                assertThrows(com.centit.support.common.ObjectException.class,
                        () -> tx.execute(status -> manager.publishOntology("a", "m", "u")));
                var stage = tx.execute(status -> manager.stageDraft("a", "m", store.getRevisions("a", "m")));
                tx.execute(status -> manager.approveDraft("a", "m", stage.getString("reviewId"),
                        stage.getString("contentHash"), "Reviewed test fixture"));
                Callable<Integer> publish = () -> tx.execute(status -> manager.publishOntology("a", "m", "u").getVersion());
                Future<Integer> pub1 = pool.submit(publish); Future<Integer> pub2 = pool.submit(publish);
                assertEquals(Set.of(1, 2), Set.of(pub1.get(120, TimeUnit.SECONDS), pub2.get(120, TimeUnit.SECONDS)));
            } finally { pool.shutdownNow(); }
            String id = OntologyIdentity.storageId("t", "a", "m", "orders");
            assertEquals(2, definitions.getLatestPublished(id).getVersion());
            List<OntologyDefine> scoped = manager.listLatestPublishedByScope("a", "m");
            assertEquals(1, scoped.size());
            assertEquals(id, scoped.get(0).getOntologyId());
            assertEquals(2, scoped.get(0).getVersion());
            JSONObject snapshot = JSONObject.parseObject(definitions.getLatestPublished(id).getDefinitionJson());
            assertEquals(2, snapshot.getJSONObject("version").getIntValue("number"));
            assertEquals("published", snapshot.getJSONObject("version").getString("state"));
            assertEquals("inferred", snapshot.getJSONObject("provenance").getJSONObject("objects")
                    .getJSONObject("order").getString("status"));
            // 依赖索引只保留最新版本：v1 的行随 v2 发布被全量重建清除。
            assertEquals(List.of(2), jdbc.queryForList(
                    "select distinct VERSION from F_ONTOLOGY_DEPENDENCY where ONTOLOGY_ID = ? order by VERSION",
                    Integer.class, id));
            assertEquals(1, jdbc.queryForObject(
                    "select count(*) from F_ONTOLOGY_DEPENDENCY where ONTOLOGY_ID = ?", Integer.class, id));
            JSONObject group = new JSONObject().fluentPut("objects", new com.alibaba.fastjson2.JSONArray());
            tx.execute(status -> manager.saveDraft("a", "m", "group", group, 0, "u"));
            tx.execute(status -> manager.saveDraft("a", "m", "group", group, 1, "u"));
            assertEquals(2, store.getRevisions("a", "m").getIntValue("group"));
            assertThrows(com.centit.support.common.ObjectException.class,
                    () -> tx.execute(status -> manager.publishOntology("a", "m", "u")));
            var restaged = tx.execute(status -> manager.stageDraft("a", "m", store.getRevisions("a", "m")));
            tx.execute(status -> manager.approveDraft("a", "m", restaged.getString("reviewId"),
                    restaged.getString("contentHash"), "Reviewed changed group fixture"));
            doThrow(new IllegalStateException("injected index failure")).when(dependencies).saveIndexBatch(anyList());
            assertThrows(IllegalStateException.class, () -> tx.execute(status -> manager.publishOntology("a", "m", "u")));
            assertEquals(2, definitions.getLatestPublished(id).getVersion());
            // 索引失败整体回滚：清空与写入同事务，v2 的依赖行原样保留。
            assertEquals(1, jdbc.queryForObject(
                    "select count(*) from F_ONTOLOGY_DEPENDENCY where ONTOLOGY_ID = ?", Integer.class, id));

            doCallRealMethod().when(dependencies).saveIndexBatch(anyList());
            when(validation.validateDocuments(anyMap())).thenReturn(new ArrayList<>(List.of(
                    new net.locode.platform.ontology.validation.OntologyDiagnostic("error", "ONT-SEC-503", "objects.order",
                            "source scope cannot be verified", "test"))));
            assertThrows(com.centit.support.common.ObjectException.class,
                    () -> tx.execute(status -> manager.publishOntology("a", "m", "u")));
            assertEquals(2, definitions.getLatestPublished(id).getVersion());

            when(validation.validateDocuments(anyMap())).thenReturn(new ArrayList<>(List.of(
                    new net.locode.platform.ontology.validation.OntologyDiagnostic("warning", "ONT-REF-201", "objects.order",
                            "authorized source column removed", "test"))));
            OntologyDefine warningPublication = tx.execute(status -> manager.publishOntology("a", "m", "u"));
            assertEquals(3, warningPublication.getVersion());
            assertEquals("inferred", JSONObject.parseObject(warningPublication.getDefinitionJson())
                    .getJSONObject("provenance").getJSONObject("objects").getJSONObject("order").getString("status"));

            JSONObject emptyModel = definition();
            emptyModel.getJSONArray("objects").clear();
            emptyModel.remove("provenance");
            assertTrue(net.locode.platform.ontology.validation.OntologyJsonSchema.validate(emptyModel).isEmpty());
            long baseVersion = store.getDefaultDraft("a", "m").getJSONObject("version").getLongValue("number");
            tx.execute(status -> manager.saveDraft("a", "m", null, emptyModel, baseVersion, "u"));
            when(validation.validateDocuments(anyMap())).thenAnswer(call -> new ArrayList<>());
            var emptyReview = tx.execute(status -> manager.stageDraft("a", "m", store.getRevisions("a", "m")));
            tx.execute(status -> manager.approveDraft("a", "m", emptyReview.getString("reviewId"),
                    emptyReview.getString("contentHash"), "Reviewed empty design skeleton"));
            OntologyDefine emptyPublication = tx.execute(status -> manager.publishOntology("a", "m", "u"));
            assertEquals(4, emptyPublication.getVersion());
            assertTrue(JSONObject.parseObject(emptyPublication.getDefinitionJson()).getJSONArray("objects").isEmpty());
            assertEquals(0, jdbc.queryForObject(
                    "select count(*) from F_ONTOLOGY_DEPENDENCY where ONTOLOGY_ID = ?", Integer.class, id));

            OntologyDefine retired = JSONObject.parseObject(JSONObject.toJSONString(definitions.getLatestPublished(id)), OntologyDefine.class);
            retired.setVersion(5);
            retired.setPublishState(OntologyDefine.PUBLISH_STATE_DEPRECATED);
            definitions.saveDefine(retired);
            assertEquals(4, definitions.getLatestPublished(id).getVersion());
            assertEquals(4, definitions.listLatestPublishedByScope("a", "m").get(0).getVersion());
            assertEquals(5, definitions.listVersions(id).size());
        } finally {
            // Only tables with this test's random prefix are ever touched.
            try { for (String table : TABLES) { jdbc.execute("drop table if exists " + table); } }
            finally { delegate.close(); }
        }
    }

    private JSONObject definition() {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"orders","displayName":"Orders",
                 "scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "version":{"number":1,"baseVersion":0,"state":"draft"},
                 "objects":[{"id":"order","displayName":"Order","properties":[{"id":"id","type":"string",
                 "source":{"kind":"table","tableId":"T1","column":"id","version":"1"}}],
                 "key":{"properties":["id"]}}],
                 "provenance":{"objects":{"order":{"source":"llm-inferred","status":"inferred"}}}}
                """);
    }

    static <T extends BaseDaoImpl<?, ?>> T dao(T dao, DataSource source) { dao.setDataSource(source); return dao; }

    static DataSource prefixed(DataSource delegate, String prefix) {
        return new AbstractDataSource() {
            @Override public Connection getConnection() throws SQLException { return wrap(delegate.getConnection(), Connection.class, prefix); }
            @Override public Connection getConnection(String user, String password) throws SQLException { return getConnection(); }
        };
    }

    @SuppressWarnings("unchecked")
    private static <T> T wrap(T target, Class<T> type, String prefix) {
        return (T) Proxy.newProxyInstance(OntologyPersistenceIntegrationTest.class.getClassLoader(), new Class<?>[]{type}, (proxy, method, args) -> {
            if (args != null && args.length > 0 && args[0] instanceof String sql) {
                for (String table : TABLES) { sql = sql.replaceAll("(?i)\\b" + table + "\\b", prefix + table); }
                args[0] = sql;
            }
            try {
                Object result = method.invoke(target, args);
                if (result instanceof Statement statement && !(result instanceof PreparedStatement)) {
                    return wrap(statement, Statement.class, prefix);
                }
                return result;
            } catch (InvocationTargetException error) { throw error.getCause(); }
        });
    }
}
