package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.engine.bizopt.logic.CheckRuleOperation;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.StatisticOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.io.IOException;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

/** M4.1：质量问题、逐规则报告、零失败补行和现有 results:error 门禁真实库验收。 */
class Stage34QualityCompositionIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String PROJECT_ID = "dde-m4-1-project";
    private static final String PREFIX = "dde_m41_";
    private static final String QUALITY = "document/dde/BestPractice/阶段3-4治理组合模板/flows/quality-job-bounded.json";
    private static final String REPORT = "document/dde/BestPractice/阶段3-4治理组合模板/flows/quality-report-merge.json";
    private static final String ABORT = "document/dde/BestPractice/阶段3-4治理组合模板/flows/quality-abort-gate.json";
    private DataService project;
    private MetaDataCache cache;
    private BizOptFlowImpl flow;

    @BeforeEach
    void setup() throws Exception {
        project = newDataService(PROJECT_ID, 20);
        project.setTopUnit("system");
        cleanup();
        executeScript("document/dde/BestPractice/阶段3-4治理组合模板/sql/stage3-4-project-tables.sql", Map.of());
        executeScript("document/dde/BestPractice/阶段3-4治理组合模板/fixtures/stage3-4-fixture.sql",
            Map.of("businessDatabaseId", PROJECT_ID));
        addPassingRule();
        cache = buildCache();
        flow = buildFlow();
    }

    @AfterEach
    void teardown() { cleanup(); }

    @Test
    void pagedQualityIssuesAndRuleReportAreIdempotentAndIncludeZeroFailureRule() throws Exception {
        String reportTemplate = Files.readString(resolve(REPORT));
        assertTrue(reportTemplate.contains("cast(:checkedRows as unsigned)"));
        assertTrue(reportTemplate.contains("\"checkedRows\":\"{{checkedRows}}\""));
        assertFalse(reportTemplate.contains("{{checkedRows}} as checked_rows"));

        Map<String, String> common = new HashMap<>();
        common.put("projectDatabaseId", PROJECT_ID);
        common.put("businessDatabaseId", PROJECT_ID);
        common.put("targetObject", PREFIX + "fixture_quality_rows");
        common.put("qualityRunId", "quality-m41-1");
        common.put("businessDate", "2026-08-11");
        common.put("pageSize", "2");
        common.put("maxRowsPerPage", "2");
        common.put("maxRules", "10");
        common.put("timeoutSeconds", "10");
        common.put("batchSize", "20");
        common.put("qualityIssueTableId", PREFIX + "quality_issue");
        common.put("alertReceivers", "test-user");
        common.put("alertSubject", "m41-test");
        common.put("alertContent", "quality-m41-1");
        common.put("validatedBusinessQuery", "select row_id, order_id, amount, updated_at from "
            + PREFIX + "fixture_quality_rows order by row_id");

        common.put("pageNo", "1");
        assertOk(run(QUALITY, common));
        common.put("pageNo", "2");
        assertOk(run(QUALITY, common));
        // 同页重跑不得增加问题明细。
        assertOk(run(QUALITY, common));
        assertEquals(2, count("quality_issue where quality_run_id='quality-m41-1'"));

        Map<String, String> report = new HashMap<>();
        report.put("projectDatabaseId", PROJECT_ID);
        report.put("qualityRunId", "quality-m41-1");
        report.put("targetObject", PREFIX + "fixture_quality_rows");
        report.put("checkedRows", "3");
        report.put("maxRules", "10");
        report.put("timeoutSeconds", "10");
        report.put("batchSize", "20");
        report.put("qualityResultTableId", PREFIX + "quality_result");
        assertOk(run(REPORT, report));
        assertEquals(3, count("quality_result where quality_run_id='quality-m41-1'"),
            "报告必须包含零失败规则");
        assertEquals(1, count("quality_result where quality_run_id='quality-m41-1' and failed_rows=0"));
        assertOk(run(REPORT, report));
        assertEquals(3, count("quality_result where quality_run_id='quality-m41-1'"), "报告 merge 必须幂等");
    }

    @Test
    void existingResultsErrorGateReturnsFailureAndSuccessForEmptyRun() throws Exception {
        insertFailureReport("quality-m41-1");
        Map<String, String> abort = new HashMap<>();
        abort.put("projectDatabaseId", PROJECT_ID);
        abort.put("qualityRunId", "quality-m41-1");
        abort.put("timeoutSeconds", "10");
        DataOptResult failed = run(ABORT, abort);
        assertTrue(failed.hasErrors(), "强规则失败应进入现有 results:error 错误列表");
        assertEquals(DataOptResult.RETURN_CODE_AND_MESSAGE, failed.getResultType());
        assertTrue(String.valueOf(failed.getResultData()).contains("QUALITY_ABORT"));

        abort.put("qualityRunId", "quality-m41-empty");
        DataOptResult success = run(ABORT, abort);
        assertFalse(success.hasErrors(), () -> String.valueOf(success.getResultData()));
    }

    @Test
    void largeRuleSetBoundedPageRecordsResourceBaseline() throws Exception {
        seedLargeQualityData(100_000, 64);
        Map<String, String> values = new HashMap<>();
        values.put("projectDatabaseId", PROJECT_ID);
        values.put("businessDatabaseId", PROJECT_ID);
        values.put("targetObject", PREFIX + "fixture_quality_large");
        values.put("pageNo", "1");
        values.put("pageSize", "1000");
        values.put("maxRowsPerPage", "1000");
        values.put("maxRules", "64");
        values.put("timeoutSeconds", "30");
        values.put("validatedBusinessQuery", "select row_id, amount from " + PREFIX
            + "fixture_quality_large order by row_id");
        long before = PerformanceSampler.memoryAfterGc();
        long started = System.nanoTime();
        DataOptResult result = run("document/dde/BestPractice/阶段3-4治理组合模板/flows/quality-job-large-baseline.json", values);
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        long after = PerformanceSampler.memoryAfterGc();
        assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData()));
        assertInstanceOf(Map.class, result.getResultData());
        Map<?, ?> summary = (Map<?, ?>) result.getResultData();
        assertEquals("1000", String.valueOf(summary.get("checkedRows")), "资源基线必须实际检查一整页 1000 行");
        assertEquals("64", String.valueOf(summary.get("ruleCount")), "资源基线必须实际装载 64 条规则");
        assertEquals("0", String.valueOf(summary.get("failedRows")), "全部非负样本应零失败");
        assertTrue(elapsedMs < 30_000, "100K/64 规则页应在 30s 内结束，实际 " + elapsedMs + "ms");
        System.out.println("[M4.1 large rule baseline] elapsedMs=" + elapsedMs
            + " memDeltaKB=" + ((after - before) / 1024) + " result=" + result.getResultData());
    }

    private void insertFailureReport(String runId) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            statement.execute("insert into " + PREFIX + "quality_result(result_id, quality_run_id, rule_id, target_object, checked_rows, passed_rows, failed_rows, pass_rate, score, severity, fail_action) values "
                + "('" + runId + "-amount-non-negative','" + runId + "','amount-non-negative','" + PREFIX + "fixture_quality_rows',3,2,1,0.6667,66.67,'STRONG','ABORT')");
            connection.commit();
        }
    }

    private DataOptResult run(String file, Map<String, String> values) throws Exception {
        String text = Files.readString(resolve(file)).replace("dmp_", PREFIX);
        for (Map.Entry<String, String> entry : values.entrySet()) {
            text = text.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("m41-" + file);
        api.setOptName("M4.1 quality");
        api.setTopUnit("system");
        api.setDataOptDescJson(JSON.parseObject(text));
        api.setExitWhenError(true);
        api.setLogLevel(1);
        return flow.run(api, context());
    }

    private void addPassingRule() throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            statement.execute("insert into " + PREFIX + "quality_rule(rule_id, rule_code, target_object, check_field, rule_formula, severity, fail_action, status) values "
                + "('amount-floor','AMOUNT_FLOOR','" + PREFIX + "fixture_quality_rows','amount','checkValue >= -10','WEAK','ALERT','ACTIVE')");
            connection.commit();
        }
    }

    private void seedLargeQualityData(int rows, int rules) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project);
             Statement statement = connection.createStatement()) {
            statement.execute("create table " + PREFIX + "fixture_quality_large (row_id bigint primary key, amount decimal(18,2) not null)");
            StringBuilder insert = new StringBuilder("insert into " + PREFIX
                + "fixture_quality_large(row_id,amount) values ");
            int batchRows = 0;
            for (int i = 1; i <= rows; i++) {
                if (batchRows > 0) insert.append(',');
                insert.append('(').append(i).append(',').append(i % 100).append(')');
                batchRows++;
                if (i % 1000 == 0) {
                    statement.execute(insert.toString());
                    insert.setLength(0);
                    insert.append("insert into ").append(PREFIX)
                        .append("fixture_quality_large(row_id,amount) values ");
                    batchRows = 0;
                }
            }
            if (!insert.toString().endsWith("values ")) statement.execute(insert.toString());
            for (int i = 1; i <= rules; i++) {
                statement.execute("insert into " + PREFIX
                    + "quality_rule(rule_id,rule_code,target_object,check_field,rule_formula,severity,fail_action,status) values ('large-"
                    + i + "','LARGE_" + i + "','" + PREFIX + "fixture_quality_large','amount','checkValue >= 0','WEAK','ALERT','ACTIVE')");
            }
            connection.commit();
        }
    }

    private void executeScript(String file, Map<String, String> values) throws IOException, SQLException {
        String text = Files.readString(resolve(file)).replace("dmp_", PREFIX);
        for (Map.Entry<String, String> entry : values.entrySet()) text = text.replace("{{" + entry.getKey() + "}}", entry.getValue());
        StringBuilder current = new StringBuilder();
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project); Statement statement = connection.createStatement()) {
            for (String line : text.split("\\R")) {
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("--")) continue;
                current.append(line).append('\n');
                if (trimmed.endsWith(";")) { statement.execute(current.substring(0, current.length() - 1)); current.setLength(0); }
            }
            connection.commit();
        }
    }

    private BizOptFlowImpl buildFlow() {
        BizOptFlowImpl result = new BizOptFlowImpl();
        inject(result, "messageSource", messageSource());
        result.init();
        DefineDataOperation define = new DefineDataOperation(); inject(define, "messageSource", messageSource());
        result.registerOperation("defineData", define);
        result.registerOperation("map", new MapDataOperation());
        result.registerOperation("stat", new StatisticOperation());
        QuerySqlOperation query = new QuerySqlOperation(); inject(query, "metaDataCache", cache); inject(query, "messageSource", messageSource());
        result.registerOperation("sqlQuery", query);
        WriteSqlOperation write = new WriteSqlOperation(); inject(write, "metaDataCache", cache); inject(write, "messageSource", messageSource());
        result.registerOperation("sqlWrite", write);
        CheckRuleOperation check = new CheckRuleOperation(); inject(check, "dataCheckRuleManager", mock(DataCheckRuleManager.class)); inject(check, "metaDataCache", cache);
        result.registerOperation("check", check);
        result.registerOperation("notice", (model, node, context) -> ResponseData.successResponse);
        return result;
    }

    private MetaDataCache buildCache() throws SQLException {
        Map<String, MetaTable> tables = new HashMap<>();
        for (String name : List.of(PREFIX + "quality_rule", PREFIX + "quality_issue", PREFIX + "quality_result")) tables.put(name, readMetaTable(name));
        return new MetaDataCache() {
            public DataService getDataService(String id) { return project; }
            public MetaTable getTableInfo(String id) { return tables.get(id); }
            public MetaTable getTableInfoWithRelations(String id) { return tables.get(id); }
            public MetaTable getTableInfoWithParents(String id) { return tables.get(id); }
            public MetaTable getTableInfoAll(String id) { return tables.get(id); }
            public void evictTableInfo(String id) { }
            public void evictDataService(String id) { }
            public void evictAll() { }
        };
    }

    private MetaTable readMetaTable(String name) throws SQLException {
        MetaTable table = new MetaTable(); table.setTableId(name); table.setTableName(name); table.setServiceId(PROJECT_ID);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project); ResultSet rs = connection.getMetaData().getColumns("test", null, name, "%")) {
            while (rs.next()) {
                String type = rs.getString("TYPE_NAME").toUpperCase();
                table.addColumn(column(rs.getString("COLUMN_NAME"), type.contains("CHAR") || type.contains("TEXT") || type.contains("JSON") ? com.centit.support.database.utils.FieldType.TEXT : com.centit.support.database.utils.FieldType.STRING, false, null));
            }
        }
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project); ResultSet rs = connection.getMetaData().getPrimaryKeys("test", null, name)) {
            while (rs.next()) for (var c : table.getColumns()) if (c.getColumnName().equals(rs.getString("COLUMN_NAME"))) c.setPrimaryKey(true);
        }
        return table;
    }

    private int count(String suffix) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project); Statement statement = connection.createStatement(); ResultSet rs = statement.executeQuery("select count(*) from " + PREFIX + suffix)) { rs.next(); return rs.getInt(1); }
    }

    private void cleanup() {
        if (project == null) return;
        for (String n : List.of("fixture_quality_rows", "fixture_quality_large", "fixture_dashboard", "fixture_report", "fixture_order_item", "fixture_orders", "quality_issue", "quality_result", "quality_run", "quality_rule", "lineage_edge", "sql_definition", "meta_scan_run", "meta_scan_issue", "meta_object_snapshot", "meta_relation", "meta_index_column", "meta_index", "meta_column", "meta_table")) {
            try (Connection connection = AbstractDBConnectPools.getDbcpConnect(project); Statement statement = connection.createStatement()) { statement.execute("drop table if exists " + PREFIX + n); connection.commit(); } catch (Exception ignored) { }
        }
    }

    private static void assertOk(DataOptResult result) { assertFalse(result.hasErrors(), () -> String.valueOf(result.getResultData())); }
    private static Path resolve(String relative) { Path p = Path.of(relative); return Files.exists(p) ? p : Path.of("../", relative); }
}
