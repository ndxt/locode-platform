package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.engine.bizopt.hub.SqlAnalyzeOperation;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** M3.2 SQL-only 血缘组合真实库验收：矩阵、逐源×目标边和重跑幂等。 */
@Tag("middle-platform")
class Stage34LineageCompositionIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String PROJECT_ID = "dde-m3-2-project";
    private static final String PREFIX = "dde_m32_";
    private static final String FLOW = "locode-platform-core/src/test/resources/dde/governance/flows/lineage-collect-sql-normalized.json";
    private DataService project;
    private MetaDataCache cache;
    private BizOptFlowImpl flow;

    @BeforeEach
    void setup() throws Exception {
        project = newDataService(PROJECT_ID, 20);
        project.setTopUnit("system");
        cleanup();
        executeScript(project, "locode-platform-core/src/test/resources/dde/governance/sql/stage3-4-project-tables.sql", Map.of());
        executeScript(project, "locode-platform-core/src/test/resources/dde/governance/fixtures/stage3-4-fixture.sql",
            Map.of("businessDatabaseId", PROJECT_ID));
        clearRunRows();
        cache = buildCache();
        flow = buildFlow();
    }

    @AfterEach
    void cleanupAfter() {
        cleanup();
    }

    @Test
    void sqlMatrixProducesStableNormalizedEdgesAndWarnings() throws Exception {
        Map<String, String> values = Map.ofEntries(
            Map.entry("projectDatabaseId", PROJECT_ID), Map.entry("definitionStatus", "M3_MATRIX"),
            Map.entry("lineageEdgeTableId", PREFIX + "lineage_edge"),
            Map.entry("lineageRunId", "m32-matrix-1"), Map.entry("jobRunId", "job-m32-1"),
            Map.entry("pageNo", "1"), Map.entry("pageSize", "20"),
            Map.entry("maxDefinitions", "20"), Map.entry("maxSourcesPerDefinition", "10"),
            Map.entry("maxTargetsPerDefinition", "10"), Map.entry("batchSize", "20"),
            Map.entry("maxSummaryObjects", "50"), Map.entry("maxSummaryColumns", "200"),
            Map.entry("dialect", "mysql"), Map.entry("defaultSchema", "test"),
            Map.entry("observedAt", "2026-08-11 09:00:00"));
        DataOptResult result = run(values);
        assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData()));
        int edges = countWhere("lineage_run_id='m32-matrix-1' and evidence_type='SQL_ANALYSIS_NORMALIZED'");
        assertEquals(5, edges, "SQL 矩阵应产生 5 条可证明的规范化边（含多源 INSERT 拆边）, actual=" + edges
            + ", result=" + JSON.toJSONString(result.getResultData()));
        int hashed = countWhere("lineage_run_id='m32-matrix-1' and evidence_type='SQL_ANALYSIS_NORMALIZED' and char_length(edge_id)=64");
        assertEquals(edges, hashed, "edge_id 长度不一致 edges=" + edges + ", hashed=" + hashed
            + ", result=" + JSON.toJSONString(result.getResultData()));
        int warnings = countWhere("lineage_run_id='m32-matrix-1' and evidence_type='SQL_ANALYSIS_NORMALIZED'"
            + " and warning_text='TABLE_LEVEL_ONLY_COLUMN_MAPPING_UNPROVEN'");
        assertEquals(edges, warnings, "所有表级边都必须明确字段映射未证明");
        assertEquals(1, countWhere("lineage_run_id='m32-matrix-1' and source_object like '%fixture_order_item%'"
            + " and target_object like '%fixture_report%'"),
            "多源 INSERT 的第二个 source 必须独立落边: " + edgeObjects());
        assertEquals(4, countWhere("lineage_run_id='m32-matrix-1' and target_object like '%fixture_report%'"),
            "同一目标的不同 SQL 证据边不能被错误合并");
        DataOptResult rerun = run(values);
        assertFalse(rerun.hasErrors(), () -> String.valueOf(rerun.getResultData()));
        assertEquals(edges, countWhere("lineage_run_id='m32-matrix-1' and evidence_type='SQL_ANALYSIS_NORMALIZED'"));
    }

    @Test
    void summaryByteGateTruncatesWideSqlWhileEdgesStayBounded() throws Exception {
        // 摘要字节门（P1-4）：用小阈值 maxSummaryObjects=1 验证超限降级语义。
        // def-insert-multi-1 有 2 个 source 表（orders、order_item），超过阈值时该 def 的 2 条边
        // JSON 摘要降级为 null、记录原始 source_count=2 并置 summary_truncated=1；单源 def 不截断、
        // JSON 正常。边级血缘（单值 source_object/target_object）始终完整，总边数仍为 5，
        // 不受摘要门影响。maxSummaryColumns=200 足够大，避免列数干扰 source 截断断言。
        Map<String, String> values = Map.ofEntries(
            Map.entry("projectDatabaseId", PROJECT_ID), Map.entry("definitionStatus", "M3_MATRIX"),
            Map.entry("lineageEdgeTableId", PREFIX + "lineage_edge"),
            Map.entry("lineageRunId", "m32-trunc-1"), Map.entry("jobRunId", "job-m32-1"),
            Map.entry("pageNo", "1"), Map.entry("pageSize", "20"),
            Map.entry("maxDefinitions", "20"), Map.entry("maxSourcesPerDefinition", "10"),
            Map.entry("maxTargetsPerDefinition", "10"), Map.entry("batchSize", "20"),
            Map.entry("maxSummaryObjects", "1"), Map.entry("maxSummaryColumns", "200"),
            Map.entry("dialect", "mysql"), Map.entry("defaultSchema", "test"),
            Map.entry("observedAt", "2026-08-11 09:00:00"));
        DataOptResult result = run(values);
        assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData()));

        final String cond = "lineage_run_id='m32-trunc-1' and evidence_type='SQL_ANALYSIS_NORMALIZED'";
        // 多源 INSERT(def-insert-multi-1, 2 sources)产生 2 条边，均触发摘要截断
        int truncated = countWhere(cond + " and summary_truncated=1");
        assertEquals(2, truncated, "多源 def 的 2 条边应触发摘要截断, actual=" + truncated
            + ", result=" + JSON.toJSONString(result.getResultData()));
        assertEquals(2, countWhere(cond + " and summary_truncated=1 and source_objects_json is null"),
            "截断边的 source 摘要应降级为 null: " + edgeObjects("m32-trunc-1"));
        assertEquals(2, countWhere(cond + " and summary_truncated=1 and source_count=2"),
            "截断边应记录原始 source 计数 2");
        assertEquals(truncated, countWhere(cond + " and summary_truncated=1"
            + " and warning_text like '%LINEAGE_SUMMARY_TRUNCATED%'"),
            "截断边 warning 必须含截断原因");
        // 单源 def 的 3 条边不截断，JSON 摘要正常保留
        int intact = countWhere(cond + " and summary_truncated=0");
        assertEquals(3, intact, "单源 def 的 3 条边不应截断, actual=" + intact);
        assertEquals(intact, countWhere(cond + " and summary_truncated=0 and source_objects_json is not null"),
            "未截断边的 source 摘要应正常保留");
        assertEquals(intact, countWhere(cond + " and summary_truncated=0 and columns_json is not null"),
            "未截断边的 columns 摘要应正常保留");
        // 边级血缘不受摘要门影响，总边数仍为 5
        assertEquals(5, countWhere(cond),
            "摘要门不影响边展开，总边数应仍为 5: " + edgeObjects("m32-trunc-1"));
    }

    @Test
    void loopResourceBoundAbortsOversizedSourceList() throws Exception {
        // 循环资源边界（P1-4）：maxSourcesPerDefinition 是展开硬上限，超出时由死循环保护中止，
        // 不静默截断。def-insert-multi-1 有 2 个 source，maxSourcesPerDefinition=1 触发保护错误。
        // 该硬边界与摘要字节门（优雅降级 null）互补：循环层防失控、摘要层防 JSON 膨胀，
        // 两者在 flow 中分层生效。
        Map<String, String> values = Map.ofEntries(
            Map.entry("projectDatabaseId", PROJECT_ID), Map.entry("definitionStatus", "M3_MATRIX"),
            Map.entry("lineageEdgeTableId", PREFIX + "lineage_edge"),
            Map.entry("lineageRunId", "m32-loopcap-1"), Map.entry("jobRunId", "job-m32-1"),
            Map.entry("pageNo", "1"), Map.entry("pageSize", "20"),
            Map.entry("maxDefinitions", "20"), Map.entry("maxSourcesPerDefinition", "1"),
            Map.entry("maxTargetsPerDefinition", "10"), Map.entry("batchSize", "20"),
            Map.entry("maxSummaryObjects", "50"), Map.entry("maxSummaryColumns", "200"),
            Map.entry("dialect", "mysql"), Map.entry("defaultSchema", "test"),
            Map.entry("observedAt", "2026-08-11 09:00:00"));
        com.centit.support.common.ObjectException ex = assertThrows(
            com.centit.support.common.ObjectException.class, () -> run(values));
        assertTrue(ex.getMessage().contains("循环"),
            "超出 maxSourcesPerDefinition 应触发循环超限保护: " + ex.getMessage());
    }

    private DataOptResult run(Map<String, String> values) throws Exception {
        String text = Files.readString(resolveRepoPath(FLOW)).replace("dmp_", PREFIX);
        for (Map.Entry<String, String> entry : values.entrySet()) {
            text = text.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("m32-lineage-normalized");
        api.setOptName("M3.2 normalized lineage");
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
        DefineDataOperation define = new DefineDataOperation();
        inject(define, "messageSource", messageSource());
        result.registerOperation("defineData", define);
        result.registerOperation("map", new MapDataOperation());
        QuerySqlOperation query = new QuerySqlOperation();
        inject(query, "metaDataCache", cache);
        inject(query, "messageSource", messageSource());
        result.registerOperation("sqlQuery", query);
        WriteSqlOperation write = new WriteSqlOperation();
        inject(write, "metaDataCache", cache);
        inject(write, "messageSource", messageSource());
        result.registerOperation("sqlWrite", write);
        result.registerOperation("sqlAnalyze", new SqlAnalyzeOperation(messageSource()));
        return result;
    }

    private MetaDataCache buildCache() throws SQLException {
        Map<String, MetaTable> tables = new HashMap<>();
        for (String name : List.of(PREFIX + "lineage_edge", PREFIX + "sql_definition")) {
            tables.put(name, readMetaTable(name));
        }
        return new MetaDataCache() {
            public DataService getDataService(String id) { return project; }
            public MetaTable getTableInfo(String id) { return tables.get(id); }
            public MetaTable getTableInfoWithRelations(String id) { return tables.get(id); }
            public MetaTable getTableInfoWithParents(String id) { return tables.get(id); }
            public MetaTable getTableInfoAll(String id) { return tables.get(id); }
            public void evictTableInfo(String id) { }
            public void evictDataService(String id) { }
            public void evictAll() { }
            public void evictDataServiceMetadata(String serviceId) { }
        };
    }

    private void executeScript(DataService service, String path, Map<String, String> values)
        throws Exception {
        String text = Files.readString(resolveRepoPath(path)).replace("dmp_", PREFIX);
        for (Map.Entry<String, String> entry : values.entrySet()) {
            text = text.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        StringBuilder current = new StringBuilder();
        try (Connection connection = net.locode.platform.resource.transaction.AbstractDBConnectPools.getDbcpConnect(service);
             Statement statement = connection.createStatement()) {
            for (String line : text.split("\\R")) {
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("--")) continue;
                current.append(line).append('\n');
                if (trimmed.endsWith(";")) {
                    statement.execute(current.substring(0, current.length() - 1));
                    current.setLength(0);
                }
            }
            connection.commit();
        }
    }

    private MetaTable readMetaTable(String name) throws SQLException {
        MetaTable table = new MetaTable();
        table.setTableId(name); table.setTableName(name); table.setServiceId(PROJECT_ID);
        try (Connection connection = net.locode.platform.resource.transaction.AbstractDBConnectPools.getDbcpConnect(project)) {
            try (ResultSet rs = connection.getMetaData().getColumns(connection.getCatalog(), null, name, "%")) {
                while (rs.next()) {
                    String type = rs.getString("TYPE_NAME").toUpperCase();
                    String fieldType = type.contains("JSON") || type.contains("CHAR") || type.contains("TEXT")
                        ? com.centit.support.database.utils.FieldType.TEXT : com.centit.support.database.utils.FieldType.STRING;
                    table.addColumn(column(rs.getString("COLUMN_NAME"), fieldType, false, null));
                }
            }
            try (ResultSet rs = connection.getMetaData().getPrimaryKeys(connection.getCatalog(), null, name)) {
                while (rs.next()) {
                    for (net.locode.platform.resource.po.MetaColumn column : table.getColumns()) {
                        if (column.getColumnName().equals(rs.getString("COLUMN_NAME"))) column.setPrimaryKey(true);
                    }
                }
            }
        }
        return table;
    }

    private int countWhere(String condition) throws SQLException {
        try (Connection connection = net.locode.platform.resource.transaction.AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement();
             ResultSet rs = statement.executeQuery("select count(*) from " + PREFIX + "lineage_edge where " + condition)) {
            rs.next(); return rs.getInt(1);
        }
    }

    private String edgeObjects() throws SQLException {
        return edgeObjects("m32-matrix-1");
    }

    private String edgeObjects(String runId) throws SQLException {
        try (Connection connection = net.locode.platform.resource.transaction.AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement();
             ResultSet rs = statement.executeQuery("select source_object,target_object from " + PREFIX
                 + "lineage_edge where lineage_run_id='" + runId + "'")) {
            StringBuilder result = new StringBuilder();
            while (rs.next()) result.append('[').append(rs.getString(1)).append(" -> ")
                .append(rs.getString(2)).append(']');
            return result.toString();
        }
    }

    private void clearRunRows() throws SQLException {
        try (Connection connection = net.locode.platform.resource.transaction.AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            // Fixture rows are intentionally separate from the run under test; clear all
            // prior generated rows so repeated local invocations cannot mask idempotency.
            statement.executeUpdate("delete from " + PREFIX + "lineage_edge where evidence_type='SQL_ANALYSIS_NORMALIZED'");
            connection.commit();
        }
    }


    private void cleanup() {
        if (project == null) return;
        for (String name : List.of("fixture_dashboard", "fixture_report", "fixture_order_item", "fixture_orders",
            "fixture_quality_rows", "sql_definition", "lineage_edge", "meta_scan_run", "meta_scan_issue",
            "meta_object_snapshot", "meta_relation", "meta_index", "meta_index_column", "meta_column",
            "meta_table", "quality_rule", "quality_run", "quality_result", "quality_issue")) {
            try (Connection connection = net.locode.platform.resource.transaction.AbstractDBConnectPools.getDbcpConnect(project);
                 Statement statement = connection.createStatement()) {
                try { statement.execute("drop view if exists " + PREFIX + name); } catch (Exception ignored) { }
                try { statement.execute("drop table if exists " + PREFIX + name); } catch (Exception ignored) { }
                connection.commit();
            } catch (Exception ignored) { }
        }
    }

    private static Path resolveRepoPath(String relative) {
        Path path = Path.of(relative);
        if (Files.exists(path)) return path;
        return Path.of("../", relative);
    }
}
