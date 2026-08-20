package net.locode.platform.resource.transaction;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.DataService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.*;

class ResourcePoolLifecycleTest {

    @AfterEach
    void cleanupPools() {
        AbstractDBConnectPools.closeAllDataSources();
        AbstractRedisConnectPools.closeAllRedisClients();
    }

    @Test
    void refreshKeepsLeasedConnectionAliveUntilScopeReleasesIt() throws Exception {
        DataService dataService = h2DataService("refresh-safe", 1_000L, true, 2, 500);
        Connection oldConnection = AbstractDBConnectPools.getDbcpConnect(dataService);
        long oldVersion = currentStatus(dataService.getServiceId()).version();
        try {
            AbstractDBConnectPools.refreshDataSource(dataService);

            Map<String, AbstractDBConnectPools.PoolStatus> duringRefresh =
                AbstractDBConnectPools.snapshotPoolStatus();
            AbstractDBConnectPools.PoolStatus oldStatus = duringRefresh.get(
                dataService.getServiceId() + "#" + oldVersion);
            assertTrue(oldStatus != null && oldStatus.state() == PoolEntry.State.DRAINING);
            assertEquals(1, oldStatus.references());

            try (Statement statement = oldConnection.createStatement()) {
                statement.execute("CREATE TABLE IF NOT EXISTS refresh_check(id INT PRIMARY KEY)");
                statement.execute("MERGE INTO refresh_check KEY(id) VALUES (1)");
            }
            oldConnection.commit();
        } finally {
            oldConnection.close();
        }

        waitUntil(() -> !AbstractDBConnectPools.snapshotPoolStatus()
            .containsKey(dataService.getServiceId() + "#" + oldVersion),
            300L);
        AbstractDBConnectPools.PoolStatus current = currentStatus(dataService.getServiceId());
        assertNotEquals(0L, current.version());
        assertEquals(PoolEntry.State.ACTIVE, current.state());
        assertEquals(0, current.references());
    }

    @Test
    void infersH2DriverClassFromJdbcUrlWhenDriverIsNotConfigured() throws Exception {
        DataService dataService = h2DataService("inferred-h2-driver", 1_000L, true, 1, 500);

        assertFalse(dataService.getExtProps().containsKey("driverClassName"));
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService)) {
            assertTrue(connection.getMetaData().getDriverName().contains("H2"));
        }
    }

    @Test
    void drainingTimeoutUsesExplicitForceClosePolicy() throws Exception {
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();
        AtomicBoolean closed = new AtomicBoolean();
        AtomicBoolean warned = new AtomicBoolean();
        PoolEntry<Object> entry = new PoolEntry<>("timeout", 1L, new Object(),
            ignored -> closed.set(true), null);
        assertTrue(entry.tryAcquire());

        entry.beginDraining(20L, true, ignored -> warned.set(true));
        waitUntil(() -> entry.getState() == PoolEntry.State.FORCED_CLOSED, 1_000L);

        assertTrue(warned.get());
        assertTrue(closed.get());
        assertTrue(TransactionScopeMetrics.snapshot().forcedCloses() > before.forcedCloses());
        assertEquals(1, entry.getReferences());
        entry.release();
    }

    @Test
    void forcedCloseDuringDrainMakesScopeCommitFail() throws Exception {
        DataService dataService = h2DataService("scope-force-close", 30L, true, 1, 500);
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        AbstractSourceConnectThreadHolder.fetchConnect(dataService);
        long oldVersion = currentStatus(dataService.getServiceId()).version();
        try {
            AbstractDBConnectPools.refreshDataSource(dataService);
            // forceClose 后 closed callback 会移除 draining entry；在 scope 仍持有 lease 的前提下，
            // 该条目消失即证明发生了强制关闭，而不是正常释放。
            waitUntil(() -> !AbstractDBConnectPools.snapshotPoolStatus().containsKey(
                dataService.getServiceId() + "#" + oldVersion), 1_000L);

            assertThrows(TransactionOutcomeException.class, scope::commit,
                "force close 后 scope 不能被记为成功提交");
        } finally {
            scope.close();
        }
        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
    }

    @Test
    void exhaustedPoolReturnsSQLExceptionAndReportsPoolState() throws Exception {
        DataService dataService = h2DataService("pool-exhausted", 1_000L, true, 1, 300);
        try (Connection first = AbstractDBConnectPools.getDbcpConnect(dataService)) {
            ExecutorService executor = Executors.newSingleThreadExecutor();
            try {
                Future<Throwable> secondBorrow = executor.submit(() -> {
                    try (Connection ignored = AbstractDBConnectPools.getDbcpConnect(dataService)) {
                        return null;
                    } catch (Throwable e) {
                        return e;
                    }
                });
                Throwable failure = secondBorrow.get(2, TimeUnit.SECONDS);
                assertTrue(failure instanceof SQLException);
                AbstractDBConnectPools.PoolStatus status = currentStatus(dataService.getServiceId());
                assertEquals(1, status.activeConnections());
                assertTrue(status.totalConnections() >= 1);
            } finally {
                executor.shutdownNow();
            }
        }
    }

    @Test
    void springContextCloseForceClosesCurrentAndDrainingPools() throws Exception {
        DataService dataService = h2DataService("context-close", 1_000L, true, 2, 500);
        Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
        AbstractDBConnectPools.refreshDataSource(dataService);

        AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext();
        context.register(ResourcePoolLifecycle.class);
        context.refresh();
        context.close();

        assertTrue(AbstractDBConnectPools.snapshotPoolStatus().isEmpty());
        assertDoesNotThrow(connection::close);
    }

    @Test
    void scopeSnapshotContainsServiceIdUntilScopeIsReleased() throws Exception {
        DataService dataService = h2DataService("scope-observe", 1_000L, true, 2, 500);
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            AbstractSourceConnectThreadHolder.fetchConnect(dataService);
            TransactionScopeMetrics.Snapshot snapshot = TransactionScopeMetrics.snapshot();
            assertEquals(1, snapshot.activeScopes().size());
            assertTrue(snapshot.activeScopes().values().iterator().next().resourceKeys()
                .contains("D:scope-observe"));
            scope.rollback(null);
        } finally {
            scope.close();
        }
        assertFalse(TransactionScopeMetrics.snapshot().activeScopes().values().stream()
            .anyMatch(status -> status.resourceKeys().contains("D:scope-observe")));
    }

    @Test
    void transactionScopeExposesSeparateResourceAndJdbcContracts() {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            assertTrue(scope instanceof ResourceScope);
            assertTrue(scope instanceof JdbcTransaction);
            scope.rollback(null);
        } finally {
            scope.close();
        }
    }

    @Test
    void poolParametersAreValidatedBeforePoolCreation() {
        DataService dataService = h2DataService("pool-parameters", 1_000L, true, 2, 500);
        dataService.getExtProps().put("minIdle", 5);
        assertEquals(2, AbstractDBConnectPools.validatePoolParameters(dataService).minIdle());
        dataService.getExtProps().put("maxActive", 0);
        assertThrows(IllegalArgumentException.class,
            () -> AbstractDBConnectPools.validatePoolParameters(dataService));
        dataService.getExtProps().put("maxActive", 2_000);
        assertThrows(IllegalArgumentException.class,
            () -> AbstractDBConnectPools.validatePoolParameters(dataService));
        dataService.getExtProps().put("maxActive", 2);
        dataService.getExtProps().put("minIdle", -1);
        assertThrows(IllegalArgumentException.class,
            () -> AbstractDBConnectPools.validatePoolParameters(dataService));
    }

    private static AbstractDBConnectPools.PoolStatus currentStatus(String serviceId) {
        AbstractDBConnectPools.PoolStatus status =
            AbstractDBConnectPools.snapshotPoolStatus().get(serviceId);
        if (status == null) {
            throw new AssertionError("未找到当前连接池: " + serviceId);
        }
        return status;
    }

    private static void waitUntil(Check condition, long timeoutMs) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (!condition.isTrue()) {
            if (System.currentTimeMillis() >= deadline) {
                throw new AssertionError("等待异步清理超时");
            }
            Thread.sleep(10L);
        }
    }

    private static DataService h2DataService(String serviceId, long drainTimeout,
                                             boolean forceClose, int maxActive,
                                             int connectionTimeout) {
        DataService dataService = new DataService();
        dataService.setServiceId(serviceId);
        dataService.setServiceName(serviceId);
        dataService.setServiceType(DataService.TYPE_DATABASE);
        dataService.setServiceUrl("jdbc:h2:mem:" + serviceId + ";DB_CLOSE_DELAY=-1");
        dataService.setUsername("sa");
        dataService.setPassword("");
        JSONObject extProps = new JSONObject();
        extProps.put("minIdle", 0);
        extProps.put("maxActive", maxActive);
        extProps.put("connectionTimeout", connectionTimeout);
        extProps.put("drainTimeout", drainTimeout);
        extProps.put("forceCloseOnDrainTimeout", forceClose);
        dataService.setExtProps(extProps);
        return dataService;
    }

    @FunctionalInterface
    private interface Check {
        boolean isTrue();
    }
}
