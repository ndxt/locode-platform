package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.dde.engine.bizopt.data.RunSqlOperation;
import net.locode.platform.dde.engine.bizopt.data.WriteSqlOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowViewService;
import net.locode.platform.workflow.service.impl.FlowRuntimeQueryServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.util.*;

/** Real native node queries and DDE/SQL graphs against private H2 only. No configured application DB. */
class TodoSyncFlowDemoTest {
    private static final String TODO_TABLE = "biz_flow_task_test";
    private static final String FLOW_INST_ID = "FI-SYNC-001";
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private DataService service;
    private BizOptFlowImpl engine;
    private FlowRuntimeQueryServiceImpl runtimeQueries;

    @BeforeEach
    void setup() throws Exception {
        service = new DataService();
        service.setServiceId("todo-sync-" + UUID.randomUUID());
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        database = new SingleConnectionDataSource(service.getServiceUrl(), "sa", "", true);
        jdbc = new JdbcTemplate(database);
        createNativeTable(NodeInstance.class);
        createNativeTable(NodeInfo.class);
        createNativeTable(FlowInstance.class);
        jdbc.update("insert into F_FLOW_INSTANCE(FLOW_INST_ID,FLOW_OPT_ID) values (?,?)",
            FLOW_INST_ID, "business-1");
        jdbc.execute("create table " + TODO_TABLE + " (NODE_INST_ID varchar(32) primary key,"
            + " FLOW_INST_ID varchar(32),"
            + " NODE_NAME varchar(200), USER_CODE varchar(32), UNIT_CODE varchar(32),"
            + " ROLE_TYPE varchar(10), ROLE_CODE varchar(100), TASK_ASSIGNED varchar(1),"
            + " GRANTOR varchar(32), NODE_STATE varchar(1), CREATE_TIME timestamp,"
            + " DEADLINE_TIME timestamp, TIMER_STATUS varchar(1), OPT_PARAMS varchar(4096),"
            + " SYNC_BATCH varchar(64), BUSINESS_NOTE varchar(200))");
        jdbc.update("insert into F_FLOW_NODE_INFO(NODE_ID,NODE_CODE,NODE_NAME,OPT_CODE,OPT_PARAM)"
            + " values('definition','review','Review','page-approve',?)",
            "{\"viewPageId\":\"page-view\",\"mode\":\"form\",\"approve\":{\"mode\":\"S\",\"reject\":\"end\"}}");
        NodeInstanceDao nodes = new NodeInstanceDao();
        nodes.setDataSource(database);
        runtimeQueries = Mockito.spy(new FlowRuntimeQueryServiceImpl());
        ReflectionTestUtils.setField(runtimeQueries, "nodeInstanceDao", nodes);
        FlowInstance instance = new FlowInstance();
        instance.setFlowInstId(FLOW_INST_ID);
        instance.setTopUnit("system");
        Mockito.doReturn(instance).when(runtimeQueries).getFlowInstById(FLOW_INST_ID);

        var messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        ViewFlowOperation view = new ViewFlowOperation();
        ReflectionTestUtils.setField(view, "flowRuntimeQueryService", runtimeQueries);
        ReflectionTestUtils.setField(view, "flowViewService", Mockito.mock(FlowViewService.class));
        ReflectionTestUtils.setField(view, "messageSource", messages);
        engine.registerOperation("viewFlow", view);
        var define = (net.locode.platform.dde.engine.BizOperation) Class.forName(
            "net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation").getDeclaredConstructor().newInstance();
        ReflectionTestUtils.setField(define, "messageSource", messages);
        engine.registerOperation("defineData", define);

        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        MetaTable metadata = todoMetadata();
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        Mockito.when(cache.getTableInfo(TODO_TABLE)).thenReturn(metadata);
        Mockito.when(cache.getTableInfoAll(TODO_TABLE)).thenReturn(metadata);
        Mockito.when(cache.getTableInfoWithRelations(TODO_TABLE)).thenReturn(metadata);
        Mockito.when(cache.getTableInfoWithParents(TODO_TABLE)).thenReturn(metadata);
        WriteSqlOperation write = new WriteSqlOperation();
        ReflectionTestUtils.setField(write, "metaDataCache", cache);
        ReflectionTestUtils.setField(write, "messageSource", messages);
        engine.registerOperation("sqlWrite", write);
        RunSqlOperation run = new RunSqlOperation();
        ReflectionTestUtils.setField(run, "metaDataCache", cache);
        ReflectionTestUtils.setField(run, "messageSource", messages);
        engine.registerOperation("sqlRun", run);
    }

    @AfterEach
    void close() {
        if (service != null) AbstractDBConnectPools.delDataSource(service);
        if (jdbc != null) jdbc.execute("shutdown");
        if (database != null) database.destroy();
    }

    @Test
    void completeSnapshotKeepsActiveNodesOutsideIncrementalWindowAndParallelBranches() throws Exception {
        nativeNode("old-active", "N", "u1", 60);
        nativeNode("new-branch", "N", "u2", 1);
        localNode("old-active", "N");
        jdbc.update("update " + TODO_TABLE + " set BUSINESS_NOTE='preserve business extension' where NODE_INST_ID='old-active'");
        Assertions.assertEquals(List.of("new-branch"), runtimeQueries.listRecentlyUpdatedNodes(FLOW_INST_ID, "30m")
            .stream().map(NodeInstance::getNodeInstId).toList());
        Assertions.assertEquals(2, runtimeQueries.listFlowInstNodes(FLOW_INST_ID).size());
        success("todo-sync-demo.json", "B1");
        Assertions.assertEquals(FLOW_INST_ID, field("old-active", "FLOW_INST_ID"));
        Assertions.assertEquals("Review", field("old-active", "NODE_NAME"));
        Assertions.assertEquals("u1", field("old-active", "USER_CODE"));
        Assertions.assertEquals("u2", field("new-branch", "USER_CODE"));
        Assertions.assertEquals("S", field("old-active", "TASK_ASSIGNED"));
        Assertions.assertEquals("N", field("old-active", "NODE_STATE"));
        Assertions.assertEquals("N", field("new-branch", "NODE_STATE"));
        Assertions.assertEquals("B1", field("old-active", "SYNC_BATCH"));
        Assertions.assertEquals("preserve business extension", field("old-active", "BUSINESS_NOTE"));
        JSONObject binding = JSON.parseObject(field("old-active", "OPT_PARAMS"));
        Assertions.assertEquals("page-view", binding.getString("viewPageId"));
        Assertions.assertEquals(2, binding.getJSONObject("approveSummary").getIntValue("pendingCount"));
    }

    @Test
    void completeSnapshotUpsertsExplicitClosedStateAndConvergesActuallyAbsentLocalRow() throws Exception {
        nativeNode("closed", "C", "u1", 60);
        localNode("closed", "N");
        localNode("absent", "N");
        jdbc.update("update " + TODO_TABLE + " set SYNC_BATCH=null where NODE_INST_ID='absent'");
        success("todo-sync-demo.json", "B1");
        Assertions.assertEquals("C", field("closed", "NODE_STATE"));
        Assertions.assertEquals("F", field("absent", "NODE_STATE"));
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from " + TODO_TABLE, Integer.class));
    }

    @Test
    void incrementalUpdateNeverClosesAnUnchangedActiveNodeOutsideWindow() throws Exception {
        nativeNode("old-active", "N", "u1", 60);
        nativeNode("changed", "C", "u2", 1);
        localNode("old-active", "N");
        localNode("changed", "N");
        success("todo-increment-sync-demo.json", "B1");
        Assertions.assertEquals("N", field("old-active", "NODE_STATE"));
        Assertions.assertEquals("B0", field("old-active", "SYNC_BATCH"));
        Assertions.assertEquals("C", field("changed", "NODE_STATE"));
    }

    @Test
    void emptyIncrementDoesNotCloseAnyLocalNode() throws Exception {
        nativeNode("old-active", "N", "u1", 60);
        localNode("old-active", "N");
        success("todo-increment-sync-demo.json", "B1");
        Assertions.assertEquals("N", field("old-active", "NODE_STATE"));
        Assertions.assertEquals("B0", field("old-active", "SYNC_BATCH"));
    }

    @Test
    void closureOutsideIncrementalWindowIsRepairedOnlyByCompleteSnapshot() throws Exception {
        nativeNode("old-closed", "C", "u1", 60);
        localNode("old-closed", "N");
        success("todo-increment-sync-demo.json", "B1");
        Assertions.assertEquals("N", field("old-closed", "NODE_STATE"));
        success("todo-sync-demo.json", "B2");
        Assertions.assertEquals("C", field("old-closed", "NODE_STATE"));
    }

    @Test
    void failedNativeSnapshotNeverRunsUpsertOrMissingRowClosure() throws Exception {
        localNode("old-active", "N");
        jdbc.execute("drop table F_FLOW_NODE_INFO");
        Assertions.assertThrows(ObjectException.class, () -> run("todo-sync-demo.json", "B1"),
            "A failed source is not an empty full snapshot");
        Assertions.assertEquals("N", field("old-active", "NODE_STATE"));
        Assertions.assertEquals("B0", field("old-active", "SYNC_BATCH"));
    }

    @Test
    void emptyCompleteSnapshotReconcilesOnlyTheTargetInstance() throws Exception {
        localNode("missing", "N");
        jdbc.update("insert into " + TODO_TABLE + " (NODE_INST_ID,FLOW_INST_ID,NODE_STATE,SYNC_BATCH)"
            + " values('other-instance','FI-OTHER','N','B0')");
        success("todo-sync-demo.json", "B1");
        Assertions.assertEquals("F", field("missing", "NODE_STATE"));
        Assertions.assertEquals("N", field("other-instance", "NODE_STATE"));
    }

    @Test
    void completeSnapshotRerunDoesNotDuplicateRows() throws Exception {
        nativeNode("active", "N", "u1", 60);
        nativeNode("closed", "C", "u2", 1);
        success("todo-sync-demo.json", "B1");
        success("todo-sync-demo.json", "B1");
        success("todo-sync-demo.json", "B2");
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from " + TODO_TABLE, Integer.class));
        Assertions.assertEquals("N", field("active", "NODE_STATE"));
        Assertions.assertEquals("C", field("closed", "NODE_STATE"));
    }

    private void nativeNode(String id, String state, String user, int minutesAgo) {
        Timestamp update = new Timestamp(System.currentTimeMillis() - minutesAgo * 60_000L);
        jdbc.update("insert into F_FLOW_NODE_INSTANCE(NODE_INST_ID,FLOW_INST_ID,NODE_ID,NODE_STATE,"
            + "USER_CODE,TASK_ASSIGNED,CREATE_TIME,LAST_UPDATE_TIME) values(?,?,'definition',?,?,'S',?,?)",
            id, FLOW_INST_ID, state, user, update, update);
    }

    private void localNode(String id, String state) {
        jdbc.update("insert into " + TODO_TABLE + " (NODE_INST_ID,FLOW_INST_ID,NODE_STATE,SYNC_BATCH) values(?,?,?,'B0')",
            id, FLOW_INST_ID, state);
    }

    private String field(String id, String column) {
        return jdbc.queryForObject("select " + column + " from " + TODO_TABLE + " where NODE_INST_ID=?", String.class, id);
    }

    private void success(String file, String batch) throws Exception {
        DataOptResult result = run(file, batch);
        Assertions.assertFalse(result.hasErrors(), () -> "Unexpected graph failure: " + JSON.toJSONString(result));
    }

    private DataOptResult run(String file, String batch) throws Exception {
        String body;
        try (var input = getClass().getResourceAsStream("/workflow/business-integration/flows/" + file)) {
            Assertions.assertNotNull(input, file);
            body = new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
        body = body.replace("{{todoTableId}}", TODO_TABLE).replace("{{todoTable}}", TODO_TABLE)
            .replace("{{todoServiceId}}", service.getServiceId()).replace("{{timeSpan}}", "30m");
        JSONObject graph = JSON.parseObject(body);
        for (JSONObject node : graph.getJSONArray("nodes").toList(JSONObject.class)) {
            if ("flowOp".equals(node.getString("id"))) {
                JSONObject value = node.getJSONObject("callParams").getJSONObject("jsonValue");
                value.put("flowInstId", FLOW_INST_ID);
                value.put("syncBatch", batch);
            }
        }
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("todo-sync-isolated");
        api.setTopUnit("system");
        api.setDataOptDescJson(graph);
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setOptApiInfo(api);
        return engine.run(api, context);
    }

    private MetaTable todoMetadata() {
        MetaTable table = new MetaTable();
        table.setTableId(TODO_TABLE);
        table.setTableName(TODO_TABLE);
        table.setTableLabelName(TODO_TABLE);
        table.setServiceId(service.getServiceId());
        for (String name : List.of("NODE_INST_ID", "FLOW_INST_ID", "NODE_NAME",
            "USER_CODE", "UNIT_CODE", "ROLE_TYPE", "ROLE_CODE", "TASK_ASSIGNED", "GRANTOR", "NODE_STATE",
            "CREATE_TIME", "DEADLINE_TIME", "TIMER_STATUS", "OPT_PARAMS", "SYNC_BATCH")) {
            MetaColumn column = new MetaColumn();
            column.setColumnName(name);
            column.setFieldType(name.endsWith("TIME") ? FieldType.DATETIME : FieldType.STRING);
            column.setPrimaryKey("NODE_INST_ID".equals(name));
            table.addColumn(column);
        }
        return table;
    }

    private void createNativeTable(Class<?> type) {
        List<String> columns = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            String sqlType = field.getType() == Integer.class ? "int"
                : Date.class.isAssignableFrom(field.getType()) ? "timestamp" : "varchar(4096)";
            columns.add(column.name() + " " + sqlType);
            if (field.getAnnotation(Id.class) != null) ids.add(column.name());
        }
        if (!ids.isEmpty()) columns.add("primary key(" + String.join(",", ids) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + "(" + String.join(",", columns) + ")");
    }
}
