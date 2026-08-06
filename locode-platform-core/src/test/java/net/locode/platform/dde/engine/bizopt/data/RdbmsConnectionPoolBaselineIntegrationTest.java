package net.locode.platform.dde.engine.bizopt.data;

import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import net.locode.platform.resource.transaction.TransactionScopeMetrics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 专用 MySQL 库的动态连接池与事务 scope 基线。 */
class RdbmsConnectionPoolBaselineIntegrationTest extends DdeMysqlIntegrationTestBase {
    private static final Logger logger = LoggerFactory.getLogger(
        RdbmsConnectionPoolBaselineIntegrationTest.class);
    private static final String TABLE = "dde_fix_pool_baseline";

    @AfterEach
    void dropBaselineTable() {
        dropTableIfExists(TABLE);
    }

    @Test
    void managedScopeReturnsConnectionAndReferencesToBaseline() throws Exception {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id INT NOT NULL, value_text VARCHAR(64), PRIMARY KEY (id))");

        TransactionScopeMetrics.Snapshot scopeBefore = TransactionScopeMetrics.snapshot();
        AbstractDBConnectPools.PoolStatus poolBefore = currentPoolStatus();
        assertReleased(poolBefore);

        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        AbstractDBConnectPools.PoolStatus poolDuring;
        try {
            Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(dataService());
            try (Statement statement = connection.createStatement()) {
                statement.executeUpdate("INSERT INTO " + TABLE + " VALUES (1, 'baseline')");
                try (ResultSet resultSet = statement.executeQuery(
                        "SELECT value_text FROM " + TABLE + " WHERE id = 1")) {
                    assertTrue(resultSet.next());
                    assertEquals("baseline", resultSet.getString(1));
                }
            }
            poolDuring = currentPoolStatus();
            assertEquals(1, poolDuring.activeConnections());
            assertEquals(1, poolDuring.references());
            assertEquals(0, poolDuring.threadsAwaitingConnection());
            assertEquals(scopeBefore.active() + 1, TransactionScopeMetrics.snapshot().active());
            scope.commit();
        } catch (Exception | Error exception) {
            scope.rollback(exception);
            throw exception;
        } finally {
            scope.close();
        }

        AbstractDBConnectPools.PoolStatus poolAfter = currentPoolStatus();
        TransactionScopeMetrics.Snapshot scopeAfter = TransactionScopeMetrics.snapshot();
        assertReleased(poolAfter);
        assertEquals(scopeBefore.active(), scopeAfter.active());
        assertEquals(scopeBefore.rejectedDirtyEntry(), scopeAfter.rejectedDirtyEntry());
        assertEquals(1, countRows(TABLE));
        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
        assertFalse(AbstractSourceConnectThreadHolder.hasActiveResources());

        logger.info("MySQL 动态池基线 before={}, during={}, after={}, scopeActive={} -> {}",
            poolBefore, poolDuring, poolAfter, scopeBefore.active(), scopeAfter.active());
    }

    private AbstractDBConnectPools.PoolStatus currentPoolStatus() {
        AbstractDBConnectPools.PoolStatus status =
            AbstractDBConnectPools.snapshotPoolStatus().get(dataService().getDatabaseCode());
        assertNotNull(status, "MySQL 当前池状态应存在");
        return status;
    }

    private static void assertReleased(AbstractDBConnectPools.PoolStatus status) {
        assertEquals(0, status.activeConnections());
        assertEquals(0, status.references());
        assertEquals(0, status.threadsAwaitingConnection());
        assertEquals(status.totalConnections(), status.idleConnections());
    }
}
