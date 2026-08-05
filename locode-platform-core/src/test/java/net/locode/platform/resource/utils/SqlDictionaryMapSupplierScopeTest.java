package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import net.locode.platform.resource.transaction.TransactionScopeMetrics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** SQL 字典首次加载、TTL 重载和共享连接关闭责任验证。 */
class SqlDictionaryMapSupplierScopeTest {
    private static final String SERVICE_ID = "dde-fix-dictionary-scope";
    private static final String TABLE = "dde_fix_dictionary_ttl";
    private static final String CATALOG = "dde-fix-dictionary-catalog";

    private DataService dataService;
    private long scopeBaseline;

    @BeforeEach
    void setUp() throws SQLException {
        scopeBaseline = TransactionScopeMetrics.snapshot().active();
        dataService = dataService();
        prepareTable();
        CodeRepositoryUtil.evictExtendedCodeRepo(CATALOG);
    }

    @AfterEach
    void tearDown() {
        try {
            assertReleased();
        } finally {
            CodeRepositoryUtil.evictExtendedCodeRepo(CATALOG);
            AbstractDBConnectPools.closeAllDataSources();
        }
    }

    @Test
    void firstLoadAndTtlReloadUseOuterScopeAndReleaseConnection() throws Exception {
        CodeRepositoryUtil.registerExtendedCodeRepo(CATALOG,
            new SqlDictionaryMapSupplier(dataService,
                "SELECT code_value, label_value FROM " + TABLE), 1L);

        TransactionScope firstScope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            Connection shared = AbstractSourceConnectThreadHolder.fetchConnect(dataService);
            Map<String, String> first = CodeRepositoryUtil.getLabelValueMap(
                null, CATALOG, null, true);
            assertEquals("before", first.get("A"));
            assertFalse(shared.isClosed(),
                "Supplier 不应关闭 fetchConnect 返回的 scope 共享连接");
            assertBorrowed();
            firstScope.commit();
        } catch (Exception | Error exception) {
            firstScope.rollback(exception);
            throw exception;
        } finally {
            firstScope.close();
        }
        assertReleased();

        updateLabel("after");
        Thread.sleep(1100L);

        TransactionScope reloadScope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            Map<String, String> reloaded = CodeRepositoryUtil.getLabelValueMap(
                null, CATALOG, null, true);
            assertEquals("after", reloaded.get("A"));
            assertBorrowed();
            reloadScope.commit();
        } catch (Exception | Error exception) {
            reloadScope.rollback(exception);
            throw exception;
        } finally {
            reloadScope.close();
        }
        assertReleased();
    }

    @Test
    void supplierRejectsUseOutsideAnActiveScope() {
        SqlDictionaryMapSupplier supplier = new SqlDictionaryMapSupplier(dataService,
            "SELECT code_value, label_value FROM " + TABLE);
        assertThrows(IllegalStateException.class, supplier::get);
    }

    private void prepareTable() throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS " + TABLE);
            statement.execute("CREATE TABLE " + TABLE
                + " (code_value VARCHAR(32) NOT NULL PRIMARY KEY, label_value VARCHAR(64))");
            statement.executeUpdate("INSERT INTO " + TABLE + " VALUES ('A', 'before')");
            connection.commit();
        }
    }

    private void updateLabel(String value) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement statement = connection.createStatement()) {
            statement.executeUpdate("UPDATE " + TABLE + " SET label_value = '" + value
                + "' WHERE code_value = 'A'");
            connection.commit();
        }
    }

    private DataService dataService() {
        DataService service = new DataService();
        service.setServiceId(SERVICE_ID);
        service.setServiceName("phase1 SQL dictionary H2");
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl(
            "jdbc:h2:mem:dde_fix_dictionary_ttl;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        JSONObject extProps = new JSONObject();
        extProps.put("maxActive", 2);
        extProps.put("minIdle", 1);
        service.setExtProps(extProps);
        return service;
    }

    private void assertBorrowed() {
        AbstractDBConnectPools.PoolStatus status = currentStatus();
        assertEquals(1, status.activeConnections());
        assertEquals(1, status.references());
        assertEquals(scopeBaseline + 1, TransactionScopeMetrics.snapshot().active());
    }

    private void assertReleased() {
        assertEquals(scopeBaseline, TransactionScopeMetrics.snapshot().active());
        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
        assertFalse(AbstractSourceConnectThreadHolder.hasActiveResources());
        AbstractDBConnectPools.PoolStatus status = currentStatus();
        assertEquals(0, status.activeConnections());
        assertEquals(0, status.references());
        assertEquals(0, status.threadsAwaitingConnection());
    }

    private AbstractDBConnectPools.PoolStatus currentStatus() {
        AbstractDBConnectPools.PoolStatus status =
            AbstractDBConnectPools.snapshotPoolStatus().get(SERVICE_ID);
        assertNotNull(status);
        return status;
    }
}
