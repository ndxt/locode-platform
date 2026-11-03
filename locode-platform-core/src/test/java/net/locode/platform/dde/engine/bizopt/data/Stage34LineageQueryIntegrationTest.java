package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.StatisticOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** M3.3：既有 sqlQuery + 项目 CTE 模板的方向、去环、深度、行数和空起点验收。 */
@Tag("middle-platform")
class Stage34LineageQueryIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String PROJECT_ID = "dde-m3-3-project";
    private static final String PREFIX = "dde_m33_";
    private static final String UPSTREAM = "locode-platform-core/src/test/resources/dde/governance/flows/lineage-query-upstream.json";
    private static final String DOWNSTREAM = "locode-platform-core/src/test/resources/dde/governance/flows/impact-analyze-downstream.json";
    /** 门2 并发规模：项目池 maxActive=20，16 路并发留余量，验证满负荷递归查询无连接/线程泄漏。 */
    private static final int CONCURRENCY = 16;
    private DataService project;
    private MetaDataCache cache;
    private BizOptFlowImpl flow;

    @BeforeEach
    void setup() throws Exception {
        project = newDataService(PROJECT_ID, 20);
        project.setTopUnit("system");
        cleanup();
        createGraph();
        cache = buildCache();
        flow = buildFlow();
    }

    @AfterEach
    void teardown() { cleanup(); }

    @Test
    void upstreamDownstreamRespectDirectionDepthCycleAndLimit() throws Exception {
        DataOptResult upstream = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "A", "maxDepth", "10",
            "maxRows", "50", "timeoutSeconds", "10"));
        assertFalse(upstream.hasErrors(), () -> String.valueOf(upstream.getResultData()));
        assertInstanceOf(List.class, upstream.getResultData());
        assertEquals(4, ((List<?>) upstream.getResultData()).size(), "A 的上游应返回去环后的四条路径");

        DataOptResult downstream = run(DOWNSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "A", "maxDepth", "10",
            "maxRows", "50", "timeoutSeconds", "10"));
        assertFalse(downstream.hasErrors(), () -> String.valueOf(downstream.getResultData()));
        assertInstanceOf(Map.class, downstream.getResultData());
        Map<?, ?> model = (Map<?, ?>) downstream.getResultData();
        assertEquals(7, ((List<?>) model.get("query")).size(), "A 的下游应返回分支/汇聚和去环后的七条路径");

        DataOptResult depth = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "A", "maxDepth", "1",
            "maxRows", "50", "timeoutSeconds", "10"));
        assertFalse(depth.hasErrors());
        assertEquals(2, ((List<?>) depth.getResultData()).size(), "maxDepth=1 只返回直接上游");

        DataOptResult limited = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "A", "maxDepth", "10",
            "maxRows", "2", "timeoutSeconds", "10"));
        assertFalse(limited.hasErrors());
        assertEquals(2, ((List<?>) limited.getResultData()).size(), "sqlQuery.limit 应限制输出行数");

        DataOptResult empty = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "NOT_FOUND", "maxDepth", "10",
            "maxRows", "50", "timeoutSeconds", "10"));
        assertFalse(empty.hasErrors());
        assertTrue(((List<?>) empty.getResultData()).isEmpty(), "不存在起点返回空结果而非伪造路径");
    }

    @Test
    void sqlQueryBindsInjectionLikeValueWithoutChangingStructure() throws Exception {
        DataOptResult result = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "A' OR '1'='1",
            "maxDepth", "10", "maxRows", "50", "timeoutSeconds", "10"));
        assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData()));
        assertInstanceOf(List.class, result.getResultData());
        assertTrue(((List<?>) result.getResultData()).isEmpty(), "注入文本应只作为参数值并返回空结果");
    }

    @Test
    void recursiveQueryHandlesLargeBoundedGraphWithinResourceBudget() throws Exception {
        seedLargeGraph(100_000);
        long before = PerformanceSampler.memoryAfterGc();
        long started = System.nanoTime();
        DataOptResult result = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "LARGE_HUB",
            "maxDepth", "2", "maxRows", "100000", "timeoutSeconds", "30"));
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        long after = PerformanceSampler.memoryAfterGc();
        assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData()));
        assertInstanceOf(List.class, result.getResultData());
        assertEquals(100_000, ((List<?>) result.getResultData()).size(),
            "100K 单跳扇入图应返回全部有界边，不能以少查冒充性能通过");
        System.out.println("[M3.3 recursive 100K] rows=" + ((List<?>) result.getResultData()).size()
            + " elapsedMs=" + elapsedMs + " memDeltaKB=" + ((after - before) / 1024));
        assertTrue(elapsedMs < 30_000, "100K 递归边应在 30s 内结束，实际 " + elapsedMs + "ms");
    }

    @Test
    void recursiveDeepChainRespectsDepthCapAndResourceBudget() throws Exception {
        // 门3 深链基线（P1-5）：既有 100K 只是单跳扇入（1 层），本用例验证多层深链的递归 CTE 深度
        // 处理、maxDepth 截断与无环全返回。500 层线性链 L2→L1 … L500→L499，从 L1 向上游展开。
        seedDeepChain(500);
        long started = System.nanoTime();
        DataOptResult full = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "L1", "maxDepth", "500",
            "maxRows", "1000", "timeoutSeconds", "30"));
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        assertFalse(full.hasErrors(), () -> String.valueOf(full.getResultData()));
        List<?> fullPaths = (List<?>) full.getResultData();
        assertEquals(499, fullPaths.size(),
            "500 层深链应返回 499 条路径（depth 1..499：L2→L1 … L500→L499）");
        // maxDepth 截断：CTE 递归条件 p.depth < maxDepth 使最深 depth=maxDepth（含），
        // 故 maxDepth=100 在 499 边深链上截断为 depth 1..100 共 100 条路径
        DataOptResult capped = run(UPSTREAM, Map.of(
            "projectDatabaseId", PROJECT_ID, "startObject", "L1", "maxDepth", "100",
            "maxRows", "1000", "timeoutSeconds", "30"));
        assertFalse(capped.hasErrors(), () -> String.valueOf(capped.getResultData()));
        assertEquals(100, ((List<?>) capped.getResultData()).size(),
            "maxDepth=100 应将 499 边深链截断为 100 条路径");
        // 门1 递归 deadline：timeoutSeconds 经 effectiveTimeoutMillis→setQueryTimeout 生效，
        // 500 层递归 CTE 在 30s 有界时间内完成（协作式取消/DDE deadline 机制见 DataOptContext，
        // 单语句 flow 中与语句级 timeout 等价）
        assertTrue(elapsedMs < 30_000, "500 层深链递归应在 30s 内结束，实际 " + elapsedMs + "ms");
        System.out.println("[M3.3 deep chain 500] paths=" + fullPaths.size()
            + " elapsedMs=" + elapsedMs);
    }

    @Test
    void concurrentRecursiveQueryNoConnectionOrThreadLeak() throws Exception {
        // 门2 并发+泄漏（P1-5）：N 路并发递归 CTE 查询同一小图，验证 BizOptFlowImpl 并发线程安全
        // （allOperations 只读 Map、runInner 每次创建独立 BizModel/上下文）与连接池归还（每个 flow.run
        // 独立 beginScope→查询→close，结束后活跃连接归零）。与门3 互补：门3 证单次深递归有界，
        // 门2 证并发递归无泄漏。复用 DdePerformanceGateTest 的 ready/fire latch + ok/err 计数骨架。
        runConcurrent(this::queryRecursiveUpstream);
        assertNoConnectionLeak();
    }

    private void queryRecursiveUpstream() {
        try {
            DataOptResult result = run(UPSTREAM, Map.of(
                "projectDatabaseId", PROJECT_ID, "startObject", "A", "maxDepth", "10",
                "maxRows", "50", "timeoutSeconds", "10"));
            assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData()));
            assertEquals(4, ((List<?>) result.getResultData()).size(),
                "并发递归查询 A 上游应返回 4 条路径");
        } catch (Throwable e) {
            System.err.println("[M3.3 concurrent] 递归查询失败: " + e);
            throw new RuntimeException(e);
        }
    }

    // ======================== 门2 并发骨架（同 DdePerformanceGateTest）========================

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
            "并发递归查询应全部成功，成功=" + ok.get() + " 错误=" + err.get());
        assertEquals(0, err.get(), "并发执行不应有错误");
    }

    private void assertNoConnectionLeak() {
        Map<String, AbstractDBConnectPools.PoolStatus> snap = AbstractDBConnectPools.snapshotPoolStatus();
        AbstractDBConnectPools.PoolStatus status = snap.get(PROJECT_ID);
        assertNotNull(status, "项目连接池应存在，实际 keys=" + snap.keySet());
        assertEquals(0, status.activeConnections(),
            "并发结束后活跃连接应为 0（无连接泄漏），实际=" + status.activeConnections());
    }

    private DataOptResult run(String file, Map<String, String> values) throws Exception {
        String text = Files.readString(resolve(file)).replace("dmp_", PREFIX);
        for (Map.Entry<String, String> entry : values.entrySet()) {
            text = text.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("m33-" + file);
        api.setOptName("M3.3 query");
        api.setTopUnit("system");
        api.setDataOptDescJson(JSON.parseObject(text));
        api.setExitWhenError(true);
        api.setLogLevel(1);
        return flow.run(api, context());
    }

    private BizOptFlowImpl buildFlow() {
        BizOptFlowImpl result = new BizOptFlowImpl();
        inject(result, "messageSource", messageSource());
        result.init();
        net.locode.platform.dde.engine.bizopt.data.QuerySqlOperation query = new net.locode.platform.dde.engine.bizopt.data.QuerySqlOperation();
        inject(query, "metaDataCache", cache);
        inject(query, "messageSource", messageSource());
        result.registerOperation("sqlQuery", query);
        result.registerOperation("defineData", new DefineDataOperation());
        result.registerOperation("stat", new StatisticOperation());
        return result;
    }

    private MetaDataCache buildCache() throws SQLException {
        MetaTable table = readMetaTable(PREFIX + "lineage_edge");
        return new MetaDataCache() {
            public DataService getDataService(String id) { return project; }
            public MetaTable getTableInfo(String id) { return table; }
            public MetaTable getTableInfoWithRelations(String id) { return table; }
            public MetaTable getTableInfoWithParents(String id) { return table; }
            public MetaTable getTableInfoAll(String id) { return table; }
            public void evictTableInfo(String id) { }
            public void evictDataService(String id) { }
            public void evictAll() { }
            public void evictDataServiceMetadata(String serviceId) { }
        };
    }

    private void createGraph() throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            statement.execute("create table " + PREFIX + "lineage_edge (edge_id varchar(64) primary key, source_object varchar(64), target_object varchar(64), edge_type varchar(32) not null)");
            // Branch, converge and a cycle: A<-B/C, B<-D, C<-D, D<-A and A->E/F, E/F->G.
            statement.execute("insert into " + PREFIX + "lineage_edge values "
                + "('e-ab','B','A','TEST'),('e-ac','C','A','TEST'),('e-bd','D','B','TEST'),"
                + "('e-cd','D','C','TEST'),('e-da','A','D','TEST'),('e-ae','A','E','TEST'),"
                + "('e-af','A','F','TEST'),('e-eg','E','G','TEST'),('e-fg','F','G','TEST')");
            connection.commit();
        }
    }

    private void seedLargeGraph(int count) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            statement.execute("create index idx_" + PREFIX + "lineage_target on "
                + PREFIX + "lineage_edge(target_object)");
            StringBuilder sql = new StringBuilder("insert into " + PREFIX
                + "lineage_edge(edge_id,source_object,target_object,edge_type) values ");
            int batchRows = 0;
            for (int i = 1; i <= count; i++) {
                if (batchRows > 0) sql.append(',');
                sql.append("('large-").append(i).append("','N").append(i)
                    .append("','LARGE_HUB','LARGE')");
                batchRows++;
                if (i % 1000 == 0) {
                    statement.execute(sql.toString());
                    sql.setLength(0);
                    sql.append("insert into ").append(PREFIX)
                        .append("lineage_edge(edge_id,source_object,target_object,edge_type) values ");
                    batchRows = 0;
                }
            }
            if (!sql.toString().endsWith("values ")) {
                statement.execute(sql.toString());
            }
            connection.commit();
        }
    }

    private void seedDeepChain(int depth) throws SQLException {
        // 线性深链 L2→L1 … L{depth}→L{depth-1}：source=L{i+1}, target=L{i}，共 depth-1 条边。
        // 与单跳扇入图互补，用于验证递归 CTE 的多层深度处理与 maxDepth 截断。
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            StringBuilder sql = new StringBuilder("insert into " + PREFIX
                + "lineage_edge(edge_id,source_object,target_object,edge_type) values ");
            for (int i = 1; i < depth; i++) {
                if (i > 1) {
                    sql.append(',');
                }
                sql.append("('deep-").append(i).append("','L").append(i + 1)
                    .append("','L").append(i).append("','CHAIN')");
            }
            statement.execute(sql.toString());
            connection.commit();
        }
    }

    private MetaTable readMetaTable(String name) throws SQLException {
        MetaTable table = new MetaTable();
        table.setTableId(name); table.setTableName(name); table.setServiceId(PROJECT_ID);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             ResultSet rs = connection.getMetaData().getColumns("test", null, name, "%")) {
            while (rs.next()) table.addColumn(column(rs.getString("COLUMN_NAME"),
                com.centit.support.database.utils.FieldType.TEXT, false, null));
        }
        return table;
    }

    private void cleanup() {
        if (project == null) return;
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            statement.execute("drop table if exists " + PREFIX + "lineage_edge");
            connection.commit();
        } catch (Exception ignored) { }
    }

    private static Path resolve(String relative) {
        Path path = Path.of(relative);
        return Files.exists(path) ? path : Path.of("../", relative);
    }
}
