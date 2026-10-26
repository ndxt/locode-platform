package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.bizopt.hub.SchemaInspectOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.Types;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/** Runs the actual index/FK collector fixtures, JDBC inspection and merge writes in private H2. */
class MetadataDetailCollectorCompositionTest {
    private DataService service;
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private BizOptFlowImpl engine;
    private JSONObject inspected;
    private String catalog;

    @BeforeEach
    void setUp() throws Exception {
        service = new DataService();
        service.setServiceId(UUID.randomUUID().toString().replace("-", ""));
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setTopUnit("system");
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        database = new SingleConnectionDataSource(service.getServiceUrl(), "sa", "", true);
        jdbc = new JdbcTemplate(database);
        jdbc.execute("create table source_parent(id int primary key, alternate_id int unique)");
        jdbc.execute("create table source_child(id int primary key, parent_id int, alternate_id int, "
            + "constraint fk_parent foreign key(parent_id) references source_parent(id), "
            + "constraint fk_alternate foreign key(alternate_id) references source_parent(alternate_id))");
        jdbc.execute("create index child_compound_index on source_child(parent_id, alternate_id)");
        String projectSql = resource("sql/stage3-4-project-tables.sql");
        for (String suffix : List.of("meta_index", "meta_index_column", "meta_relation")) {
            var ddl = Pattern.compile("CREATE TABLE IF NOT EXISTS dmp_" + suffix
                + " \\(.*?\\n\\);", Pattern.DOTALL).matcher(projectSql);
            Assertions.assertTrue(ddl.find(), suffix);
            jdbc.execute(ddl.group().replace("dmp_", "collector_"));
        }
        jdbc.update("insert into collector_meta_index(source_id,object_key,index_name,is_unique) "
            + "values('fixture-source','previous-object','previous-index',0)");
        jdbc.update("insert into collector_meta_relation(relation_id,source_id,relation_key,relation_type,status) "
            + "values('previous-relation','fixture-source','previous-key','FOREIGN_KEY','OBSERVED')");

        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        try (Connection connection = database.getConnection()) {
            catalog = connection.getCatalog();
            for (String suffix : List.of("meta_index", "meta_index_column", "meta_relation")) {
                String tableName = "collector_" + suffix;
                MetaTable table = readTable(connection.getMetaData(), tableName);
                Mockito.when(cache.getTableInfoWithRelations(tableName)).thenReturn(table);
            }
        }
        var messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        SchemaInspectOperation inspect = new SchemaInspectOperation(cache, messages);
        WriteSqlOperation write = new WriteSqlOperation();
        ReflectionTestUtils.setField(write, "metaDataCache", cache);
        ReflectionTestUtils.setField(write, "messageSource", messages);
        engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("map", new MapDataOperation());
        engine.registerOperation("schemaInspect", (model, node, context) -> {
            var response = inspect.runOpt(model, node, context);
            inspected = JSON.parseObject(JSON.toJSONString(model.getDataSet("inspect")));
            return response;
        });
        engine.registerOperation("sqlWrite", write);
    }

    @AfterEach
    void close() {
        if (service != null) AbstractDBConnectPools.delDataSource(service);
        if (jdbc != null) jdbc.execute("shutdown");
        if (database != null) database.destroy();
    }

    @ParameterizedTest
    @CsvSource({"index,1,100", "relation,1,100", "index,100,1", "relation,100,1"})
    void partialCollectorsReportTheirScopeAndKeepPreviouslyObservedRows(
        String kind, int maxDetails, int maxFlatDetails) throws Exception {
        run(kind, 100, 100, "complete");
        int before = rows(kind);
        List<Map<String, Object>> previous = previousRows(kind);
        DataOptResult partial = run(kind, maxDetails, maxFlatDetails, "partial");
        JSONObject summary = inspected.getJSONObject("summary");
        Assertions.assertTrue(inspected.getBooleanValue("flatTruncated")
            || summary.getIntValue("objectDetailTruncated") > 0, inspected::toJSONString);
        Assertions.assertEquals(before, rows(kind), "partial merge must not remove unobserved rows");
        Assertions.assertEquals(previous, previousRows(kind));
        JSONObject result = JSONObject.from(Assertions.assertInstanceOf(Map.class, partial.getResultData()));
        Assertions.assertEquals("PARTIAL", result.getString("status"),
            () -> JSON.toJSONString(partial.getResultData()));
        Assertions.assertEquals("partial", result.getString("scanRunId"));
        Assertions.assertEquals(service.getServiceId(), result.getJSONObject("scope").getString("databaseId"));
        Assertions.assertEquals("source_%", result.getJSONObject("scope").getString("objectName"));
        Assertions.assertEquals(inspected.get("summary"), JSON.parseObject(JSON.toJSONString(result.get("summary"))));
        Assertions.assertEquals(inspected.get("truncated"), result.get("truncated"));
        Assertions.assertEquals(inspected.get("flatTruncated"), result.get("flatTruncated"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"index", "relation"})
    void completeCollectorsKeepStableRowsAndExposeCompleteScope(String kind) throws Exception {
        DataOptResult first = run(kind, 100, 100, "complete");
        JSONObject firstInspection = inspected;
        Assertions.assertFalse(inspected.getBooleanValue("truncated"));
        Assertions.assertEquals(0, inspected.getJSONObject("summary").getIntValue("objectDetailTruncated"));
        int count = rows(kind);
        Assertions.assertTrue(count > 1);
        run(kind, 100, 100, "complete");
        Assertions.assertEquals(count, rows(kind));
        Assertions.assertEquals(1, previousRows(kind).size());
        if ("index".equals(kind)) {
            Assertions.assertEquals(List.of("parent_id", "alternate_id"), jdbc.queryForList(
                "select column_name from collector_meta_index_column "
                    + "where index_name='child_compound_index' order by ordinal_position", String.class));
        } else {
            Assertions.assertEquals(2, jdbc.queryForObject(
                "select count(*) from collector_meta_relation where constraint_name in ('fk_parent','fk_alternate')",
                Integer.class));
        }
        JSONObject result = JSONObject.from(Assertions.assertInstanceOf(Map.class, first.getResultData()));
        Assertions.assertEquals("SUCCEEDED", result.getString("status"));
        Assertions.assertEquals(catalog, result.getJSONObject("scope").getString("catalog"));
        Assertions.assertEquals(firstInspection.get("summary"), JSON.parseObject(JSON.toJSONString(result.get("summary"))));
    }

    private DataOptResult run(String kind, int maxDetails, int maxFlatDetails, String scanRunId) throws Exception {
        String body = resource("flows/metadata-sync-" + kind + ".json");
        Map<String, String> values = new LinkedHashMap<>();
        values.put("sourceDatabaseId", service.getServiceId());
        values.put("catalog", catalog);
        values.put("schema", "public");
        values.put("objectName", "source_%");
        values.put("sourceId", "fixture-source");
        values.put("scanRunId", scanRunId);
        values.put("maxObjects", "20");
        values.put("maxDetailsPerObject", String.valueOf(maxDetails));
        values.put("maxFlatDetails", String.valueOf(maxFlatDetails));
        values.put("batchSize", "20");
        values.put("observedAt", "2026-10-26 00:00:00");
        values.put("indexTableId", "collector_meta_index");
        values.put("indexColumnTableId", "collector_meta_index_column");
        values.put("relationTableId", "collector_meta_relation");
        for (Map.Entry<String, String> entry : values.entrySet()) {
            body = body.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        Assertions.assertFalse(body.contains("{{"));
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("n03-" + kind);
        api.setTopUnit("system");
        api.setDataOptDescJson(JSON.parseObject(body));
        api.setExitWhenError(true);
        DataOptResult result = engine.run(api, new DataOptContext(Locale.CHINA));
        Assertions.assertFalse(result.hasErrors(), () -> JSON.toJSONString(result));
        return result;
    }

    private MetaTable readTable(DatabaseMetaData metadata, String tableName) throws Exception {
        MetaTable table = new MetaTable();
        table.setTableId(tableName);
        table.setTableName(tableName);
        table.setTableLabelName(tableName);
        table.setServiceId(service.getServiceId());
        Set<String> primaryKeys = new HashSet<>();
        try (ResultSet keys = metadata.getPrimaryKeys(catalog, "public", tableName)) {
            while (keys.next()) primaryKeys.add(keys.getString("COLUMN_NAME"));
        }
        try (ResultSet fields = metadata.getColumns(catalog, "public", tableName, "%")) {
            while (fields.next()) {
                MetaColumn column = new MetaColumn();
                column.setColumnName(fields.getString("COLUMN_NAME"));
                column.setPrimaryKey(primaryKeys.contains(column.getColumnName()));
                column.setFieldType(switch (fields.getInt("DATA_TYPE")) {
                    case Types.TINYINT, Types.SMALLINT, Types.INTEGER -> FieldType.INTEGER;
                    case Types.NUMERIC, Types.DECIMAL -> FieldType.NUMBER;
                    case Types.TIMESTAMP -> FieldType.DATETIME;
                    default -> FieldType.STRING;
                });
                table.addColumn(column);
            }
        }
        return table;
    }

    private int rows(String kind) {
        return jdbc.queryForObject("select count(*) from collector_meta_" + kind, Integer.class);
    }

    private List<Map<String, Object>> previousRows(String kind) {
        String condition = "index".equals(kind) ? "object_key='previous-object'" : "relation_id='previous-relation'";
        return jdbc.queryForList("select * from collector_meta_" + kind + " where " + condition);
    }

    private String resource(String relative) throws Exception {
        try (var stream = getClass().getResourceAsStream("/dde/governance/" + relative)) {
            Assertions.assertNotNull(stream, relative);
            return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
