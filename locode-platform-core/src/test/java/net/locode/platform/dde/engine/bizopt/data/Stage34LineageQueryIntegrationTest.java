package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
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
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** M3.3：既有 sqlQuery + 项目 CTE 模板的方向、去环、深度、行数和空起点验收。 */
class Stage34LineageQueryIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String PROJECT_ID = "dde-m3-3-project";
    private static final String PREFIX = "dde_m33_";
    private static final String UPSTREAM = "document/dde/BestPractice/阶段3-4治理组合模板/flows/lineage-query-upstream.json";
    private static final String DOWNSTREAM = "document/dde/BestPractice/阶段3-4治理组合模板/flows/impact-analyze-downstream.json";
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
