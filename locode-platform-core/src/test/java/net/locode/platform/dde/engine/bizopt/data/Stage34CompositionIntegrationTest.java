package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.bizopt.hub.SchemaInspectOperation;
import net.locode.platform.dde.engine.bizopt.hub.SqlAnalyzeOperation;
import net.locode.platform.dde.engine.bizopt.logic.CheckRuleOperation;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.StatisticOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

/**
 * 阶段 3/4 组合模板的真实 MySQL 验收基线。
 *
 * <p>测试只注册既有 DDE 原语，不注册 metadataSync/lineageCollect/lineageQuery/
 * impactAnalyze/qualityJob 新类型。每次测试把项目表和脱敏 fixture 改写到独立前缀，
 * 再用流程 JSON 驱动 BizOptFlowImpl；因此失败可以区分为模板/原语问题，而不是固定表协议。
 * API/nodeGraph 血缘和 JobRun abort 仍由文档验收矩阵单独裁决。</p>
 */
@Tag("middle-platform")
class Stage34CompositionIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String SOURCE_SERVICE_ID = "dde-acc-stage34-source";
    private static final String PROJECT_SERVICE_ID = "dde-acc-stage34-project";
    private static final String TABLE_PREFIX = "dde_acc_stage34_";
    private static final String FIXTURE_TABLE_PREFIX = TABLE_PREFIX + "fixture_";
    private static final String FLOW_ROOT = "locode-platform-core/src/test/resources/dde/governance/flows/";
    private static final String PROJECT_SQL =
        "locode-platform-core/src/test/resources/dde/governance/sql/stage3-4-project-tables.sql";
    private static final String FIXTURE_SQL =
        "locode-platform-core/src/test/resources/dde/governance/fixtures/stage3-4-fixture.sql";

    private DataService sourceService;
    private DataService projectService;
    private MetaDataCache metaDataCache;
    private BizOptFlowImpl flow;

    @BeforeEach
    void setUpStage34Fixture() throws Exception {
        sourceService = newDataService(SOURCE_SERVICE_ID, 20);
        projectService = newDataService(PROJECT_SERVICE_ID, 20);
        sourceService.setTopUnit("system");
        projectService.setTopUnit("system");
        dropStage34Tables();
        executeScript(projectService, PROJECT_SQL, Map.of());
        executeScript(projectService, FIXTURE_SQL, Map.of("businessDatabaseId", PROJECT_SERVICE_ID));
        metaDataCache = buildMetaDataCache();
        flow = buildFlow();
    }

    @AfterEach
    void tearDownStage34Fixture() {
        try {
            dropStage34Tables();
        } finally {
            // 父类随后关闭连接池；这里不吞掉连接池关闭异常。
        }
    }

    @Test
    void metadataLineageAndBoundedRecursiveQueriesCompose() throws Exception {
        DataOptResult tableResult = runTemplate("metadata-sync-table.json", map(
            "sourceDatabaseId", SOURCE_SERVICE_ID,
            "catalog", mysqlCatalog(sourceService),
            // MySQL exposes the database as catalog; schema must be SQL NULL rather than "%".
            "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%",
            "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-1",
            "jobRunId", "job-stage34-1",
            "maxObjects", "20",
            "maxDetailsPerObject", "50",
            "batchSize", "20",
            "observedAt", "2026-08-08 09:00:00",
            "startedAt", "2026-08-08 08:59:00",
            "finishedAt", "2026-08-08 09:00:00",
            "scanRunTableId", TABLE_PREFIX + "meta_scan_run",
            "metaTableTableId", TABLE_PREFIX + "meta_table"));
        assertNoFlowErrors(tableResult);
        assertTrue(countStage34Rows(TABLE_PREFIX + "meta_table") >= 4,
            "完整 schemaInspect 应写入 fixture 表目录");
        assertEquals(1, countStage34Rows(TABLE_PREFIX + "meta_scan_run"));
        assertEquals(1, scalarInt("select total_known from " + TABLE_PREFIX
            + "meta_scan_run where scan_run_id = 'scan-stage34-1'"));
        assertEquals(0, scalarInt("select truncated from " + TABLE_PREFIX
            + "meta_scan_run where scan_run_id = 'scan-stage34-1'"));
        assertEquals(0, scalarInt("select count(*) from " + TABLE_PREFIX
            + "meta_scan_run where scan_run_id = 'scan-stage34-1' and schema_name is not null"));

        DataOptResult columnResult = runTemplate("metadata-sync-column.json", map(
            "sourceDatabaseId", SOURCE_SERVICE_ID,
            "catalog", mysqlCatalog(sourceService),
            "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%",
            "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-1",
            "maxObjects", "20",
            "maxDetailsPerObject", "50",
            "batchSize", "20",
            "observedAt", "2026-08-08 09:00:00",
            "metaColumnTableId", TABLE_PREFIX + "meta_column"));
        assertNoFlowErrors(columnResult);
        assertTrue(countStage34Rows(TABLE_PREFIX + "meta_column") >= 8,
            "嵌套 tableLoop/columnLoop 应写入列目录");
        assertTrue(countStage34RowsWhere(TABLE_PREFIX + "meta_column", "nullable = 0") > 0);
        assertTrue(countStage34RowsWhere(TABLE_PREFIX + "meta_column", "nullable = 1") > 0);

        DataOptResult collectResult = runTemplate("lineage-collect-sql.json", Map.of(
            "projectDatabaseId", PROJECT_SERVICE_ID,
            "lineageEdgeTableId", TABLE_PREFIX + "lineage_edge",
            "lineageRunId", "lineage-stage34-1",
            "jobRunId", "job-stage34-1",
            "pageNo", "1",
            "pageSize", "20",
            "maxDefinitions", "20",
            "dialect", "mysql",
            "defaultSchema", "test",
            "observedAt", "2026-08-08 09:00:00"));
        assertNoFlowErrors(collectResult);
        assertEquals(3, countStage34RowsWhere(TABLE_PREFIX + "lineage_edge",
            "lineage_run_id = 'lineage-stage34-1'"),
            "每条 SQL 定义应产生一个可审计摘要行");

        DataOptResult upstreamResult = runTemplate("lineage-query-upstream.json", Map.of(
            "projectDatabaseId", PROJECT_SERVICE_ID,
            "startObject", FIXTURE_TABLE_PREFIX + "order_item",
            "maxDepth", "5",
            "maxRows", "50",
            "timeoutSeconds", "10"));
        assertNoFlowErrors(upstreamResult);
        assertTrue(upstreamResult.getResultData() instanceof List<?>);
        assertEquals(3, ((List<?>) upstreamResult.getResultData()).size(),
            "上游环图应按路径去环并返回 3 条有界路径");

        DataOptResult impactResult = runTemplate("impact-analyze-downstream.json", Map.of(
            "projectDatabaseId", PROJECT_SERVICE_ID,
            "startObject", FIXTURE_TABLE_PREFIX + "orders",
            "maxDepth", "5",
            "maxRows", "50",
            "timeoutSeconds", "10"));
        assertNoFlowErrors(impactResult);
        assertTrue(impactResult.getResultData() instanceof Map<?, ?>);
        Object impactRows = ((Map<?, ?>) impactResult.getResultData()).get("query");
        assertTrue(impactRows instanceof List<?>);
        assertEquals(3, ((List<?>) impactRows).size(),
            "下游环图应按路径去环并返回 3 条影响路径");
    }

    @Test
    void boundedQualityTemplateWritesPageSafeIssueDetails() throws Exception {
        DataOptResult result = runTemplate("quality-job-bounded.json", map(
            "projectDatabaseId", PROJECT_SERVICE_ID,
            "businessDatabaseId", PROJECT_SERVICE_ID,
            "targetObject", FIXTURE_TABLE_PREFIX + "quality_rows",
            "qualityRunId", "quality-stage34-1",
            "businessDate", "2026-08-08",
            "pageNo", "1",
            "pageSize", "100",
            "maxRowsPerPage", "100",
            "maxRules", "10",
            "timeoutSeconds", "10",
            "batchSize", "20",
            "qualityIssueTableId", TABLE_PREFIX + "quality_issue",
            "alertReceivers", "test-user",
            "alertSubject", "stage34-test",
            "alertContent", "quality-stage34-1"),
            "select row_id, order_id, amount, updated_at from "
                + FIXTURE_TABLE_PREFIX + "quality_rows order by row_id");
        assertNoFlowErrors(result);
        assertEquals(2, countStage34Rows(TABLE_PREFIX + "quality_issue"),
            "两条规则失败应产生两条独立问题明细");
        assertEquals(2, countStage34RowsWhere(TABLE_PREFIX + "quality_issue",
            "row_locator like '1:%'"), "问题键必须包含页号，避免跨页覆盖");
    }

    @Test
    void metadataDetailsSnapshotsAndRelationsComposeWithIdempotentRerun() throws Exception {
        Map<String, String> common = map(
            "sourceDatabaseId", SOURCE_SERVICE_ID,
            "catalog", mysqlCatalog(sourceService),
            "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%",
            "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-metadata",
            "maxObjects", "20",
            "maxDetailsPerObject", "50",
            "maxIssues", "100",
            "batchSize", "20",
            "observedAt", "2026-08-08 09:00:00",
            "startedAt", "2026-08-08 08:59:00",
            "finishedAt", "2026-08-08 09:00:00",
            "issueTableId", TABLE_PREFIX + "meta_scan_issue",
            "indexTableId", TABLE_PREFIX + "meta_index",
            "indexColumnTableId", TABLE_PREFIX + "meta_index_column",
            "relationTableId", TABLE_PREFIX + "meta_relation",
            "snapshotTableId", TABLE_PREFIX + "meta_object_snapshot");

        DataOptResult indexResult = runTemplate("metadata-sync-index.json", common);
        assertNoFlowErrors(indexResult);
        assertTrue(countStage34Rows(TABLE_PREFIX + "meta_index") >= 5,
            "schemaInspect 的索引摘要应逐表落库");
        assertTrue(countStage34Rows(TABLE_PREFIX + "meta_index_column") >= 5,
            "复合索引必须展开为带顺序的索引列行");
        assertEquals(1, scalarInt("select is_unique from " + TABLE_PREFIX
            + "meta_index where index_name = 'PRIMARY' and object_key like '%fixture_orders%'"));
        assertEquals(1, scalarInt("select ordinal_position from " + TABLE_PREFIX
            + "meta_index_column where index_name = 'idx_fixture_orders_amount_updated' "
            + "and column_name = 'amount'"));
        assertEquals(2, scalarInt("select ordinal_position from " + TABLE_PREFIX
            + "meta_index_column where index_name = 'idx_fixture_orders_amount_updated' "
            + "and column_name = 'updated_at'"));

        DataOptResult relationResult = runTemplate("metadata-sync-relation.json", common);
        assertNoFlowErrors(relationResult);
        assertEquals(1, countStage34RowsWhere(TABLE_PREFIX + "meta_relation",
            "relation_type = 'FOREIGN_KEY' and constraint_name = 'fk_fixture_item_order'"));
        assertNoFlowErrors(runTemplate("metadata-sync-relation.json", common));
        assertEquals(1, countStage34RowsWhere(TABLE_PREFIX + "meta_relation",
            "relation_type = 'FOREIGN_KEY' and constraint_name = 'fk_fixture_item_order'"),
            "relation_id 的稳定摘要主键应保证重复采集不增加关系行");

        DataOptResult snapshotResult = runTemplate("metadata-snapshot.json", common);
        assertNoFlowErrors(snapshotResult);
        int snapshotCount = countStage34Rows(TABLE_PREFIX + "meta_object_snapshot");
        assertTrue(snapshotCount >= 5, "每个对象应有不可变快照");
        assertEquals(snapshotCount, scalarInt("select count(*) from " + TABLE_PREFIX
            + "meta_object_snapshot where char_length(structure_hash) = 64"));
        String firstHash = scalarString("select structure_hash from " + TABLE_PREFIX
            + "meta_object_snapshot order by object_key limit 1");
        // 同一 scanRunId 重跑：PRIMARY/UNIQUE 业务键 merge，不应生成重复快照或改变 hash。
        DataOptResult rerun = runTemplate("metadata-snapshot.json", common);
        assertNoFlowErrors(rerun);
        assertEquals(snapshotCount, countStage34Rows(TABLE_PREFIX + "meta_object_snapshot"));
        assertEquals(firstHash, scalarString("select structure_hash from " + TABLE_PREFIX
            + "meta_object_snapshot order by object_key limit 1"));
    }

    @Test
    void metadataDetailTruncationIsAuditedWithoutPublishingCurrentDirectory() throws Exception {
        Map<String, String> values = map(
            "sourceDatabaseId", SOURCE_SERVICE_ID,
            "catalog", mysqlCatalog(sourceService),
            "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%",
            "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-partial",
            "maxObjects", "20",
            "maxDetailsPerObject", "1",
            "maxIssues", "100",
            "batchSize", "20",
            "observedAt", "2026-08-08 10:00:00",
            "issueTableId", TABLE_PREFIX + "meta_scan_issue");
        DataOptResult complete = runTemplate("metadata-sync-table.json", map(
            "sourceDatabaseId", SOURCE_SERVICE_ID, "catalog", mysqlCatalog(sourceService), "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%", "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-current", "jobRunId", "job-stage34-current",
            "maxObjects", "20", "maxDetailsPerObject", "50", "batchSize", "20",
            "observedAt", "2026-08-08 09:00:00", "startedAt", "2026-08-08 08:59:00",
            "finishedAt", "2026-08-08 09:00:00", "scanRunTableId", TABLE_PREFIX + "meta_scan_run",
            "metaTableTableId", TABLE_PREFIX + "meta_table"));
        assertNoFlowErrors(complete);
        int currentCount = countStage34Rows(TABLE_PREFIX + "meta_table");

        DataOptResult issues = runTemplate("metadata-scan-issues.json", values);
        assertNoFlowErrors(issues);
        assertTrue(countStage34Rows(TABLE_PREFIX + "meta_scan_issue") > 0,
            "明细上限触发时必须逐对象/逐类落问题明细");
        assertTrue(countStage34RowsWhere(TABLE_PREFIX + "meta_scan_issue",
            "issue_type = 'TRUNCATED' and detail_json is not null") > 0);
        // 问题 flow 只审计，不得绕过 metadata-sync-table 的完整性发布门。
        assertEquals(currentCount, countStage34Rows(TABLE_PREFIX + "meta_table"));
    }

    @Test
    void partialMetadataScanDoesNotReplaceCompleteDirectory() throws Exception {
        Map<String, String> completeValues = map(
            "sourceDatabaseId", SOURCE_SERVICE_ID, "catalog", mysqlCatalog(sourceService), "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%", "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-full-before-partial", "jobRunId", "job-stage34-full",
            "maxObjects", "20", "maxDetailsPerObject", "50", "batchSize", "20",
            "observedAt", "2026-08-08 09:00:00", "startedAt", "2026-08-08 08:59:00",
            "finishedAt", "2026-08-08 09:00:00", "scanRunTableId", TABLE_PREFIX + "meta_scan_run",
            "metaTableTableId", TABLE_PREFIX + "meta_table");
        assertNoFlowErrors(runTemplate("metadata-sync-table.json", completeValues));
        int before = countStage34Rows(TABLE_PREFIX + "meta_table");
        Map<String, String> partialValues = new HashMap<>(completeValues);
        partialValues.put("scanRunId", "scan-stage34-partial-object");
        partialValues.put("jobRunId", "job-stage34-partial");
        partialValues.put("maxObjects", "1");
        DataOptResult partial = runTemplate("metadata-sync-table.json", partialValues);
        assertNoFlowErrors(partial);
        assertEquals(1, scalarInt("select truncated from " + TABLE_PREFIX
            + "meta_scan_run where scan_run_id = 'scan-stage34-partial-object'"));
        assertEquals(before, countStage34Rows(TABLE_PREFIX + "meta_table"),
            "PARTIAL 扫描不得覆盖完整 CURRENT 目录");
    }

    @Test
    void completeScanRetiresOnlyObjectsAbsentFromLatestCompleteScan() throws Exception {
        String retiredTable = TABLE_PREFIX + "fixture_retire_me";
        executeDdl(projectService, "CREATE TABLE " + retiredTable
            + " (id BIGINT PRIMARY KEY, note VARCHAR(32))");
        Map<String, String> baseline = map(
            "sourceDatabaseId", SOURCE_SERVICE_ID, "catalog", mysqlCatalog(sourceService), "schema", "null",
            "objectName", FIXTURE_TABLE_PREFIX + "%", "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-retire-before", "jobRunId", "job-stage34-retire-before",
            "maxObjects", "30", "maxDetailsPerObject", "50", "batchSize", "20",
            "observedAt", "2026-08-08 11:00:00", "startedAt", "2026-08-08 10:59:00",
            "finishedAt", "2026-08-08 11:00:00", "scanRunTableId", TABLE_PREFIX + "meta_scan_run",
            "metaTableTableId", TABLE_PREFIX + "meta_table");
        assertNoFlowErrors(runTemplate("metadata-sync-table.json", baseline));
        String retiredObjectKey = scalarString("select object_key from " + TABLE_PREFIX
            + "meta_table where object_name = '" + retiredTable + "'");
        assertEquals("CURRENT", scalarString("select catalog_status from " + TABLE_PREFIX
            + "meta_table where object_key = '" + retiredObjectKey + "'"));

        executeDdl(projectService, "DROP TABLE " + retiredTable);
        Map<String, String> latest = new HashMap<>(baseline);
        latest.put("scanRunId", "scan-stage34-retire-after");
        latest.put("jobRunId", "job-stage34-retire-after");
        latest.put("observedAt", "2026-08-08 11:05:00");
        latest.put("startedAt", "2026-08-08 11:04:00");
        latest.put("finishedAt", "2026-08-08 11:05:00");
        assertNoFlowErrors(runTemplate("metadata-sync-table.json", latest));
        assertEquals("SUCCEEDED", scalarString("select status from " + TABLE_PREFIX
            + "meta_scan_run where scan_run_id = 'scan-stage34-retire-after'"));

        Map<String, String> retire = map(
            "projectDatabaseId", PROJECT_SERVICE_ID, "sourceId", "fixture-source",
            "scanRunId", "scan-stage34-retire-after", "metaTableTableId", TABLE_PREFIX + "meta_table",
            "maxRetireRows", "100", "batchSize", "20", "timeoutSeconds", "10",
            "observedAt", "2026-08-08 11:06:00");
        assertNoFlowErrors(runTemplate("metadata-retire-diff.json", retire));
        assertEquals("RETIRED", scalarString("select catalog_status from " + TABLE_PREFIX
            + "meta_table where object_key = '" + retiredObjectKey + "'"));
        assertTrue(countStage34RowsWhere(TABLE_PREFIX + "meta_table",
            "catalog_status = 'CURRENT' and object_name like '%fixture_orders%'") > 0,
            "最新完整扫描仍发现的对象必须保持 CURRENT");

        // 同一完整扫描重跑只更新同一行，不产生重复对象或重复退休副作用。
        assertNoFlowErrors(runTemplate("metadata-retire-diff.json", retire));
        assertEquals(1, countStage34RowsWhere(TABLE_PREFIX + "meta_table",
            "object_key = '" + retiredObjectKey + "'"));

        // PARTIAL 扫描不满足退休门，即使它没有返回已退休对象，也不能扩大差集。
        Map<String, String> partial = new HashMap<>(latest);
        partial.put("scanRunId", "scan-stage34-retire-partial");
        partial.put("jobRunId", "job-stage34-retire-partial");
        partial.put("maxObjects", "1");
        partial.put("observedAt", "2026-08-08 11:10:00");
        partial.put("startedAt", "2026-08-08 11:09:00");
        partial.put("finishedAt", "2026-08-08 11:10:00");
        assertNoFlowErrors(runTemplate("metadata-sync-table.json", partial));
        assertEquals(1, scalarInt("select truncated from " + TABLE_PREFIX
            + "meta_scan_run where scan_run_id = 'scan-stage34-retire-partial'"));
        Map<String, String> partialRetire = new HashMap<>(retire);
        partialRetire.put("scanRunId", "scan-stage34-retire-partial");
        partialRetire.put("observedAt", "2026-08-08 11:11:00");
        assertNoFlowErrors(runTemplate("metadata-retire-diff.json", partialRetire));
        assertTrue(countStage34RowsWhere(TABLE_PREFIX + "meta_table",
            "catalog_status = 'CURRENT' and object_name like '%fixture_orders%'") > 0,
            "PARTIAL 扫描不得把未返回对象批量标记 RETIRED");
    }

    private DataOptResult runTemplate(String flowFile, Map<String, String> values) throws Exception {
        return runTemplate(flowFile, values, null);
    }

    private DataOptResult runTemplate(String flowFile, Map<String, String> values,
                                      String validatedBusinessQuery) throws Exception {
        Map<String, String> allValues = new HashMap<>(values);
        if (validatedBusinessQuery != null) {
            allValues.put("validatedBusinessQuery", validatedBusinessQuery);
        }
        String flowText = Files.readString(resolveRepoPath(FLOW_ROOT + flowFile))
            .replace("dmp_", TABLE_PREFIX);
        for (Map.Entry<String, String> entry : allValues.entrySet()) {
            flowText = flowText.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        // The fixture uses MySQL's catalog/database semantics: an omitted schema is JSON null,
        // not the literal string "null".
        flowText = flowText.replace("\"schema\":\"null\"", "\"schema\":null")
            .replace("\"schema_name\":\"null\"", "\"schema_name\":null");
        JSONObject flowJson = JSON.parseObject(flowText);
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("stage34-" + flowFile);
        apiInfo.setOptName("Stage34: " + flowFile);
        apiInfo.setTopUnit("system");
        apiInfo.setDataOptDescJson(flowJson);
        apiInfo.setExitWhenError(true);
        apiInfo.setLogLevel(1);
        return flow.run(apiInfo, context());
    }

    private BizOptFlowImpl buildFlow() {
        BizOptFlowImpl result = new BizOptFlowImpl();
        inject(result, "messageSource", messageSource());
        result.init();

        DefineDataOperation defineData = new DefineDataOperation();
        inject(defineData, "messageSource", messageSource());
        result.registerOperation("defineData", defineData);
        result.registerOperation("map", new MapDataOperation());
        result.registerOperation("stat", new StatisticOperation());

        QuerySqlOperation query = new QuerySqlOperation();
        inject(query, "metaDataCache", metaDataCache);
        inject(query, "messageSource", messageSource());
        result.registerOperation("sqlQuery", query);

        WriteSqlOperation write = new WriteSqlOperation();
        inject(write, "metaDataCache", metaDataCache);
        inject(write, "messageSource", messageSource());
        result.registerOperation("sqlWrite", write);

        result.registerOperation("schemaInspect",
            new SchemaInspectOperation(metaDataCache, messageSource()));
        result.registerOperation("sqlAnalyze", new SqlAnalyzeOperation(messageSource()));

        CheckRuleOperation check = new CheckRuleOperation();
        inject(check, "dataCheckRuleManager", mock(DataCheckRuleManager.class));
        inject(check, "metaDataCache", metaDataCache);
        result.registerOperation("check", check);

        // 本测试只验证 notice 分支是否不改变数据流；真实通知渠道由项目运行环境单独验收。
        BizOperation noticeStub = (model, node, context) -> ResponseData.successResponse;
        result.registerOperation("notice", noticeStub);
        return result;
    }

    private MetaDataCache buildMetaDataCache() throws SQLException {
        Map<String, MetaTable> tables = new HashMap<>();
        for (String tableName : projectTableNames()) {
            tables.put(tableName, readMetaTable(tableName));
        }
        return new MetaDataCache() {
            @Override public DataService getDataService(String serviceId) {
                if (SOURCE_SERVICE_ID.equals(serviceId)) return sourceService;
                if (PROJECT_SERVICE_ID.equals(serviceId)) return projectService;
                return projectService;
            }
            @Override public MetaTable getTableInfo(String tableId) { return tables.get(tableId); }
            @Override public MetaTable getTableInfoWithRelations(String tableId) { return tables.get(tableId); }
            @Override public MetaTable getTableInfoWithParents(String tableId) { return tables.get(tableId); }
            @Override public MetaTable getTableInfoAll(String tableId) { return tables.get(tableId); }
            @Override public void evictTableInfo(String tableId) { }
            @Override public void evictDataService(String serviceId) { }
            @Override public void evictAll() { }
            @Override public void evictDataServiceMetadata(String serviceId) { }
        };
    }

    private MetaTable readMetaTable(String tableName) throws SQLException {
        MetaTable table = new MetaTable();
        table.setTableId(tableName);
        table.setTableName(tableName);
        table.setTableLabelName(tableName);
        table.setServiceId(PROJECT_SERVICE_ID);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(projectService)) {
            DatabaseMetaData metadata = connection.getMetaData();
            List<String> primaryKeys = new ArrayList<>();
            try (ResultSet result = metadata.getPrimaryKeys(connection.getCatalog(), null, tableName)) {
                while (result.next()) primaryKeys.add(result.getString("COLUMN_NAME"));
            }
            try (ResultSet result = metadata.getColumns(connection.getCatalog(), null, tableName, "%")) {
                while (result.next()) {
                    String fieldName = result.getString("COLUMN_NAME");
                    MetaColumn column = column(fieldName,
                        fieldType(result.getInt("DATA_TYPE"), result.getString("TYPE_NAME")),
                        primaryKeys.contains(fieldName), null);
                    table.addColumn(column);
                }
            }
        }
        return table;
    }

    private static String fieldType(int jdbcType, String typeName) {
        String upper = typeName == null ? "" : typeName.toUpperCase(Locale.ROOT);
        if (upper.contains("JSON") || upper.contains("CHAR") || upper.contains("TEXT")
            || upper.contains("CLOB")) return FieldType.TEXT;
        return switch (jdbcType) {
            case java.sql.Types.BIGINT -> FieldType.LONG;
            case java.sql.Types.INTEGER, java.sql.Types.SMALLINT,
                 // centit-persistence's FieldType maps TINYINT to INTEGER; keep numeric
                 // flags on the 1/0 path instead of feeding a Java Boolean to sqlWrite.
                 java.sql.Types.TINYINT -> FieldType.INTEGER;
            case java.sql.Types.DECIMAL, java.sql.Types.NUMERIC -> FieldType.NUMBER;
            case java.sql.Types.DATE, java.sql.Types.TIME,
                 java.sql.Types.TIMESTAMP -> FieldType.DATETIME;
            default -> FieldType.STRING;
        };
    }

    private List<String> projectTableNames() {
        return List.of(
            TABLE_PREFIX + "meta_scan_run", TABLE_PREFIX + "meta_table",
            TABLE_PREFIX + "meta_column", TABLE_PREFIX + "meta_scan_issue",
            TABLE_PREFIX + "meta_object_snapshot", TABLE_PREFIX + "meta_index",
            TABLE_PREFIX + "meta_index_column", TABLE_PREFIX + "meta_relation",
            TABLE_PREFIX + "meta_lineage_edge", TABLE_PREFIX + "lineage_edge",
            TABLE_PREFIX + "quality_issue", TABLE_PREFIX + "quality_rule",
            TABLE_PREFIX + "quality_run", TABLE_PREFIX + "quality_result");
    }

    private void executeScript(DataService service, String path, Map<String, String> values)
        throws IOException, SQLException {
        String text = Files.readString(resolveRepoPath(path)).replace("dmp_", TABLE_PREFIX);
        for (Map.Entry<String, String> entry : values.entrySet()) {
            text = text.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        List<String> statements = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String line : text.split("\\R")) {
            String trimmed = line.trim();
            if (trimmed.startsWith("--") || trimmed.isEmpty()) continue;
            current.append(line).append('\n');
            if (trimmed.endsWith(";")) {
                statements.add(current.substring(0, current.length() - 1));
                current.setLength(0);
            }
        }
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(service);
             Statement statement = connection.createStatement()) {
            for (String sql : statements) statement.execute(sql);
            connection.commit();
        }
    }

    private void dropStage34Tables() {
        List<String> names = new ArrayList<>();
        names.addAll(List.of(
            "fixture_dashboard", "fixture_report", "fixture_order_item", "fixture_orders", "fixture_retire_me",
            "fixture_quality_rows", "meta_scan_run", "meta_scan_issue", "meta_object_snapshot",
            "meta_relation", "meta_index", "meta_index_column", "meta_column", "meta_table", "sql_definition",
            "lineage_edge", "quality_rule", "quality_run", "quality_result", "quality_issue"));
        for (String suffix : names) {
            try {
                executeDdl(projectService, "DROP TABLE IF EXISTS " + TABLE_PREFIX + suffix);
            } catch (Exception ignored) {
                // setup failure is reported by the test; cleanup must remain best effort.
            }
        }
    }

    private static Path resolveRepoPath(String relativePath) {
        for (String prefix : List.of("", "../", "../../")) {
            Path candidate = Path.of(prefix + relativePath);
            if (Files.exists(candidate)) return candidate;
        }
        throw new IllegalStateException("找不到仓库文件: " + relativePath);
    }

    private void executeDdl(DataService service, String sql) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(service);
             Statement statement = connection.createStatement()) {
            statement.execute(sql);
            connection.commit();
        }
    }

    private int countStage34Rows(String table) throws SQLException {
        return countStage34RowsWhere(table, "1=1");
    }

    private int countStage34RowsWhere(String table, String condition) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(projectService);
             Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(
                 "select count(*) from " + table + " where " + condition)) {
            result.next();
            return result.getInt(1);
        }
    }

    private int scalarInt(String sql) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(projectService);
             Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(sql)) {
            if (!result.next()) {
                throw new AssertionError("查询无结果: " + sql);
            }
            return result.getInt(1);
        }
    }

    private String scalarString(String sql) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(projectService);
             Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(sql)) {
            if (!result.next()) {
                throw new AssertionError("查询无结果: " + sql);
            }
            return result.getString(1);
        }
    }

    private static void assertNoFlowErrors(DataOptResult result) {
        assertFalse(result.hasErrors(), () -> "阶段3/4组合 flow 不应有错误: " + result.getResultData());
    }

    private static Map<String, String> map(String... pairs) {
        if ((pairs.length & 1) != 0) {
            throw new IllegalArgumentException("pairs must contain key/value pairs");
        }
        Map<String, String> result = new HashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            result.put(pairs[i], pairs[i + 1]);
        }
        return result;
    }
}
