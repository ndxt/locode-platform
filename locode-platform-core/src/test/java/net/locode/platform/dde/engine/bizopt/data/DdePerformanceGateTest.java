package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * DDE 性能门禁（工作流 D3）：100 并发下的连接/线程/上下文泄漏检测。
 *
 * <p>对照《phase1-batch §12》"100 并发无线程、连接或上下文泄漏"。每个并发任务独立
 * {@code beginScope → runOpt → commit/close}，结束后断言：连接池活跃连接归零（无连接泄漏）、
 * 线程池正常终止（无线程泄漏）。
 */
class DdePerformanceGateTest extends DdeMysqlIntegrationTestBase {

    private static final String BIG_SERVICE = "dde-acc-big";
    private static final String TABLE = "dde_acc_gate";
    private static final int CONCURRENCY = 100;

    private WriteSqlOperation writeOp;
    private QuerySqlOperation queryOp;
    private final AtomicInteger nameSeq = new AtomicInteger();

    @BeforeEach
    void setUp() throws SQLException {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
        seedForQuery(200);

        DataService big = newDataService(BIG_SERVICE, 120);
        MetaDataCache writeCache = singleTableCache(
            metaTable("t_gate", TABLE, BIG_SERVICE,
                column("id", FieldType.LONG, true, "A"),
                column("name", FieldType.STRING, false, null),
                column("age", FieldType.INTEGER, false, null)), big);
        writeOp = inject(new WriteSqlOperation(), "metaDataCache", writeCache);
        inject(writeOp, "messageSource", messageSource());
        queryOp = inject(new QuerySqlOperation(), "metaDataCache", singleTableCache(null, big));
        inject(queryOp, "messageSource", messageSource());
    }

    @AfterEach
    void tearDown() {
        dropTableIfExists(TABLE);
    }

    /** 100 并发 sqlWrite：全部成功，结束后连接池无活跃连接、线程池终止。 */
    @Test
    void concurrent100SqlWriteNoConnectionOrThreadLeak() throws Exception {
        runConcurrent(this::writeOne);
        assertNoConnectionLeak(BIG_SERVICE);
    }

    /** 100 并发 sqlQuery：全部成功，结束后无连接泄漏。 */
    @Test
    void concurrent100SqlQueryNoConnectionOrThreadLeak() throws Exception {
        runConcurrent(this::queryOne);
        assertNoConnectionLeak(BIG_SERVICE);
    }

    // ======================== 并发骨架 ========================

    private void runConcurrent(Runnable task) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(CONCURRENCY);
        CountDownLatch ready = new CountDownLatch(CONCURRENCY);
        CountDownLatch fire = new CountDownLatch(1);
        AtomicInteger ok = new AtomicInteger();
        AtomicInteger err = new AtomicInteger();
        try {
            for (int i = 0; i < CONCURRENCY; i++) {
                pool.submit(() -> {
                    ready.countDown();
                    try {
                        fire.await();
                        task.run();
                        ok.incrementAndGet();
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    } catch (Throwable e) {
                        err.incrementAndGet();
                    }
                });
            }
            ready.await();
            fire.countDown();
            pool.shutdown();
            assertTrue(pool.awaitTermination(120, TimeUnit.SECONDS),
                "线程池应在 120s 内终止（无线程泄漏）");
        } finally {
            pool.shutdownNow();
        }
        assertEquals(CONCURRENCY, ok.get(),
            "应全部成功，成功=" + ok.get() + " 错误=" + err.get());
        assertEquals(0, err.get(), "并发执行不应有错误");
    }

    private void assertNoConnectionLeak(String serviceId) {
        Map<String, AbstractDBConnectPools.PoolStatus> snap = AbstractDBConnectPools.snapshotPoolStatus();
        AbstractDBConnectPools.PoolStatus status = snap.get(serviceId);
        assertNotNull(status, "连接池应存在，实际 keys=" + snap.keySet());
        assertEquals(0, status.activeConnections(),
            "并发结束后活跃连接应为 0（无连接泄漏），实际=" + status.activeConnections());
    }

    // ======================== 单任务 ========================

    private void writeOne() {
        try {
            int n = nameSeq.incrementAndGet();
            Map<String, Object> r = new HashMap<>();
            r.put("name", "c" + n);
            r.put("age", n);
            BizModel bizModel = new BizModel();
            bizModel.putDataSet("rows", List.of(r));

            JSONObject cp = new JSONObject();
            cp.put("tableId", "t_gate");
            cp.put("writeType", "insert");
            cp.put("saveAsWhole", true);
            cp.put("data", dataVariable("rows"));
            cp.put("fieldMap", listAsMap(
                new String[]{"name", "name"},
                new String[]{"age", "age"}));
            runInScope(writeOp, bizModel, node("w", "sqlWrite", cp), context());
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private void queryOne() {
        try {
            JSONObject cp = new JSONObject();
            cp.put("databaseId", BIG_SERVICE);
            cp.put("querySql", "select id, name, age from " + TABLE
                + " where age >= :minAge order by id limit 5");
            JSONObject qp = new JSONObject();
            qp.put("minAge", 0);
            cp.put("queryParams", qp);
            runInScope(queryOp, new BizModel(), node("q", "sqlQuery", cp), context());
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private void seedForQuery(int count) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            for (int i = 1; i <= count; i++) {
                stmt.addBatch("INSERT INTO " + TABLE + "(name, age) VALUES('q" + i + "', " + i + ")");
            }
            stmt.executeBatch();
            conn.commit();
        }
    }
}
