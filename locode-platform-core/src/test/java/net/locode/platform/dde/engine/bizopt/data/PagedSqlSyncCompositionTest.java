package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** One real Gateway execution owns all pages and merges; the host never loops over pages. */
class PagedSqlSyncCompositionTest {
    private DataService service;
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private BizOptFlowImpl engine;
    private final List<List<Integer>> readPages = new ArrayList<>();

    @BeforeEach
    void setUp() throws Exception {
        service = new DataService();
        service.setServiceId("paged-sync-" + UUID.randomUUID());
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        database = new SingleConnectionDataSource(service.getServiceUrl(), "sa", "", true);
        jdbc = new JdbcTemplate(database);
        jdbc.execute("create table paged_sync_source(id int primary key, name varchar(100), updated_at timestamp)");
        jdbc.execute("create table paged_sync_target(id int primary key, name varchar(100), updated_at timestamp)");
        for (int id = 1; id <= 6; id++) {
            jdbc.update("insert into paged_sync_source values(?,?,?)", id, "row-" + id,
                Timestamp.valueOf("2026-10-25 00:00:00"));
        }

        MetaTable target = new MetaTable();
        target.setTableId("paged-sync-target");
        target.setTableName("paged_sync_target");
        target.setTableLabelName("Paged sync target");
        target.setServiceId(service.getServiceId());
        column(target, "id", FieldType.INTEGER, true);
        column(target, "name", FieldType.STRING, false);
        column(target, "updated_at", FieldType.DATETIME, false);
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService("paged-sync-source")).thenReturn(service);
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        Mockito.when(cache.getTableInfoWithRelations("paged-sync-target")).thenReturn(target);

        var messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        QuerySqlOperation query = Mockito.spy(new QuerySqlOperation());
        ReflectionTestUtils.setField(query, "metaDataCache", cache);
        ReflectionTestUtils.setField(query, "messageSource", messages);
        Mockito.doAnswer(invocation -> {
            ResponseData result = (ResponseData) invocation.callRealMethod();
            OptNode node = invocation.getArgument(1);
            if ("read".equals(node.getId())) {
                BizModel model = invocation.getArgument(0);
                JSONArray rows = Assertions.assertInstanceOf(JSONArray.class, model.getDataSet("read"));
                readPages.add(rows.toJavaList(JSONObject.class).stream().map(row -> row.getIntValue("id")).toList());
                for (JSONObject row : rows.toJavaList(JSONObject.class)) {
                    Assertions.assertTrue(row.containsKey("updatedAt"));
                    Assertions.assertFalse(row.containsKey("updated_at"));
                }
            }
            return result;
        }).when(query).runOpt(Mockito.any(), Mockito.any(), Mockito.any());
        WriteSqlOperation write = new WriteSqlOperation();
        ReflectionTestUtils.setField(write, "metaDataCache", cache);
        ReflectionTestUtils.setField(write, "messageSource", messages);
        engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("sqlQuery", query);
        engine.registerOperation("sqlWrite", write);
    }

    @AfterEach
    void close() {
        if (service != null) AbstractDBConnectPools.delDataSource(service);
        if (jdbc != null) jdbc.execute("shutdown");
        if (database != null) database.destroy();
    }

    @Test
    void oneInvocationReadsThreePagesAndMergeRerunUpdatesWithoutDuplicates() throws Exception {
        run(graph());
        Assertions.assertEquals(List.of(List.of(1, 2), List.of(3, 4), List.of(5, 6)), readPages);
        Assertions.assertEquals(jdbc.queryForList("select * from paged_sync_source order by id"),
            jdbc.queryForList("select * from paged_sync_target order by id"));

        jdbc.update("update paged_sync_source set name='changed',updated_at=? where id=3",
            Timestamp.valueOf("2026-10-25 01:00:00"));
        readPages.clear();
        JSONObject rerun = graph();
        JSONObject mapping = rerun.getJSONArray("nodes").getJSONObject(4).getJSONObject("callParams")
            .getJSONObject("fieldMap");
        mapping.remove("updatedAt");
        mapping.put("updated_at", "updatedAt");
        run(rerun);
        Assertions.assertEquals(List.of(List.of(1, 2), List.of(3, 4), List.of(5, 6)), readPages);
        Assertions.assertEquals(6, jdbc.queryForObject("select count(*) from paged_sync_target", Integer.class));
        Assertions.assertEquals(jdbc.queryForList("select * from paged_sync_source order by id"),
            jdbc.queryForList("select * from paged_sync_target order by id"));
    }

    @Test
    void emptySourceRunsNoPageOrMerge() throws Exception {
        jdbc.update("delete from paged_sync_source");
        run(graph());
        Assertions.assertTrue(readPages.isEmpty());
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from paged_sync_target", Integer.class));
    }

    @Test
    void missingAndEmptyFieldMapsFailBeforeAnyWriteInsteadOfImplicitSameNameMapping() throws Exception {
        for (boolean missing : List.of(true, false)) {
            JSONObject graph = graph();
            JSONObject params = graph.getJSONArray("nodes").getJSONObject(4).getJSONObject("callParams");
            if (missing) params.remove("fieldMap");
            else params.put("fieldMap", new JSONObject());
            ObjectException failure = Assertions.assertThrows(ObjectException.class, () -> run(graph));
            Assertions.assertTrue(failure.getMessage().contains("fieldMap"));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from paged_sync_target", Integer.class));
        }
    }

    private void run(JSONObject graph) throws Exception {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("paged-sync-contract");
        api.setOptName("Paged sync contract");
        api.setTopUnit("isolated-test");
        api.setExitWhenError(true);
        api.setLogLevel(1);
        api.setDataOptDescJson(graph);
        DataOptResult result = engine.run(api, new DataOptContext(Locale.CHINA));
        Assertions.assertFalse(result.hasErrors());
    }

    private JSONObject graph() throws Exception {
        try (var stream = getClass().getResourceAsStream("/dde/integration/flows/full-table-sync-paged.json")) {
            Assertions.assertNotNull(stream);
            return JSON.parseObject(new String(stream.readAllBytes(), StandardCharsets.UTF_8));
        }
    }

    private static void column(MetaTable table, String name, String type, boolean primaryKey) {
        MetaColumn column = new MetaColumn();
        column.setColumnName(name);
        column.setFieldType(type);
        column.setPrimaryKey(primaryKey);
        table.addColumn(column);
    }
}
