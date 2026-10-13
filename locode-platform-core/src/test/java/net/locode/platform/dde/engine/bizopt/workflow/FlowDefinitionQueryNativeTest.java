package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.impl.FlowExecutionServiceImpl;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** Isolated native H2 tables and real definition DAO reads; never connects to application data. */
class FlowDefinitionQueryNativeTest {
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private FlowInfoDao definitions;
    private ModuleInfoDao modules;
    private FlowQueryOperation operation;
    private DataOptContext context;

    @BeforeEach void setup() {
        database = new SingleConnectionDataSource("jdbc:h2:mem:definition_query_" + UUID.randomUUID()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(database);
        for (Class<?> type : List.of(FlowInfo.class, NodeInfo.class, FlowTransition.class, ModuleInfo.class)) {
            createTable(type);
        }
        definitions = new FlowInfoDao(); definitions.setDataSource(database);
        modules = new ModuleInfoDao(); modules.setDataSource(database);
        operation = new FlowQueryOperation();
        ReflectionTestUtils.setField(operation, "flowInfoDao", definitions);
        ReflectionTestUtils.setField(operation, "moduleInfoDao", modules);
        context = new DataOptContext(Locale.CHINA);
        OptApiInfo api = new OptApiInfo(); api.setApplicationId("app"); api.setTopUnit("tenant"); api.setModuleId("common");
        context.setOptApiInfo(api);
        jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE) values('common','app','C')");
        insertDefinition(0, "A", "draft-id");
        insertDefinition(1, "C", "old-id");
        insertDefinition(2, "B", "current-id");
    }

    @AfterEach void close() { if (database != null) database.destroy(); }

    @Test void latestNativeSnapshotChangesVersionAndGeneratedIdsAfterPublication() throws Exception {
        JSONObject before = query(true, null);
        assertSnapshot(before, 2, "current-id");
        jdbc.update("update F_FLOW_DEFINE set FLOW_STATE='C' where FLOW_CODE='f1' and FLOW_VERSION=2");
        insertDefinition(3, "B", "republished-id");
        JSONObject after = query(true, null);
        assertSnapshot(after, 3, "republished-id");
        Assertions.assertNotEquals(before.getJSONObject("definition").getString("firstNodeId"),
            after.getJSONObject("definition").getString("firstNodeId"));
    }

    @Test void defaultSummaryWorksWithoutNodeOrTransitionTables() throws Exception {
        jdbc.execute("drop table F_FLOW_NODE_INFO");
        jdbc.execute("drop table F_FLOW_TRANSITION");
        JSONObject summary = query(false, null);
        Assertions.assertEquals(2, summary.getIntValue("flowVersion"));
        Assertions.assertFalse(summary.containsKey("definition"));
        Assertions.assertFalse(summary.containsKey("flowJsonDesc"));
    }

    @Test void disabledLatestDoesNotFallBackToAnOlderEnabledVersion() {
        jdbc.update("update F_FLOW_DEFINE set FLOW_STATE='B' where FLOW_VERSION=1");
        jdbc.update("update F_FLOW_DEFINE set FLOW_STATE='D' where FLOW_VERSION=2");
        Assertions.assertThrows(ObjectException.class, () -> query(true, null));
    }

    @Test void nativeSnapshotRejectsForeignTenantApplicationAndModule() {
        for (String column : List.of("TOP_UNIT", "APPLICATION_ID", "MODULE_ID")) {
            String original = jdbc.queryForObject("select " + column + " from F_FLOW_DEFINE where FLOW_VERSION=2", String.class);
            jdbc.update("update F_FLOW_DEFINE set " + column + "='foreign' where FLOW_VERSION=2");
            Assertions.assertThrows(ObjectException.class, () -> query(true, null), column);
            jdbc.update("update F_FLOW_DEFINE set " + column + "=? where FLOW_VERSION=2", original);
        }
    }

    @Test void explicitVersionNeverSwitchesToNewerNodeIds() throws Exception {
        insertDefinition(3, "B", "newest-id");
        assertSnapshot(query(true, 2), 2, "current-id");
    }

    @Test void concurrentPublicationRejectsPinnedOldVersionBeforeInstanceWrite() throws Exception {
        JSONObject snapshot = query(true, null);
        int selected = snapshot.getIntValue("flowVersion");
        jdbc.update("update F_FLOW_DEFINE set FLOW_STATE='C' where FLOW_VERSION=2");
        insertDefinition(3, "B", "newest-id");
        FlowExecutionServiceImpl engine = new FlowExecutionServiceImpl();
        FlowInstanceDao instances = Mockito.mock(FlowInstanceDao.class);
        ReflectionTestUtils.setField(engine, "flowInfoDao", definitions);
        ReflectionTestUtils.setField(engine, "flowInstanceDao", instances);
        ReflectionTestUtils.setField(engine, "moduleInfoDao", modules);
        CreateFlowOptions options = CreateFlowOptions.create().flow("f1").version(selected);
        Assertions.assertThrows(ObjectException.class, () -> engine.createInstance(options,
            WorkflowExecutionContext.builder().topUnit("tenant").applicationId("app").moduleId("common").build()));
        Assertions.assertEquals(selected, options.getFlowVersion());
        Mockito.verify(instances, Mockito.never()).saveNewObject(Mockito.any(FlowInstance.class));
        assertSnapshot(query(true, null), 3, "newest-id");
    }

    private JSONObject query(boolean include, Integer version) throws Exception {
        JSONObject params = JSONObject.of("flowCode", "f1");
        if (include) params.put("includeDefinition", true);
        if (version != null) params.put("flowVersion", version);
        OptNode node = new OptNode(JSONObject.of("id", "result", "type", "flowQuery", "callParams",
            JSONObject.of("queryType", "definition", "queryParams", params)));
        BizModel model = new BizModel(); operation.runOpt(model, node, context);
        return ((JSONArray) model.getDataSet("result")).getJSONObject(0);
    }

    private void assertSnapshot(JSONObject entry, int version, String firstId) {
        Assertions.assertEquals(version, entry.getIntValue("flowVersion"));
        Assertions.assertEquals(Boolean.FALSE, entry.getBoolean("deleted"));
        JSONObject definition = entry.getJSONObject("definition");
        Assertions.assertEquals(version, definition.getIntValue("flowVersion"));
        Assertions.assertEquals("app", definition.getString("applicationId"));
        Assertions.assertEquals("tenant", definition.getString("topUnit"));
        Assertions.assertEquals("common", definition.getString("moduleId"));
        Assertions.assertEquals(firstId, definition.getString("firstNodeId"));
        JSONArray nodes = definition.getJSONArray("nodeList"); Assertions.assertEquals(2, nodes.size());
        JSONObject first = nodes.toList(JSONObject.class).stream().filter(n -> firstId.equals(n.getString("nodeId"))).findFirst().orElseThrow();
        Assertions.assertEquals(version, first.getIntValue("flowVersion"));
        Assertions.assertEquals("GW", first.getString("roleType"));
        Assertions.assertEquals("SJSP", first.getString("roleCode"));
        Assertions.assertEquals("D(F)", first.getString("unitExp"));
        Assertions.assertEquals("U(P)", first.getString("powerExp"));
        Assertions.assertEquals("A", first.getString("optType"));
        Assertions.assertEquals("form-page", first.getString("optCode"));
        Assertions.assertEquals("form", first.getJSONObject("optParam").getString("mode"));
        Assertions.assertEquals(3, first.getJSONObject("optParam").getJSONArray("params").size());
        JSONObject route = definition.getJSONArray("transList").getJSONObject(0);
        Assertions.assertEquals(firstId, route.getString("startNodeId"));
        Assertions.assertEquals(firstId + "-end", route.getString("endNodeId"));
        Assertions.assertEquals("_approved == true", route.getString("transCondition"));
        Assertions.assertFalse(definition.containsKey("flowJsonDesc"));
    }

    private void insertDefinition(int version, String state, String firstId) {
        jdbc.update("insert into F_FLOW_DEFINE(FLOW_CODE,FLOW_VERSION,FLOW_STATE,IS_DELETED,TOP_UNIT,APPLICATION_ID,MODULE_ID,FIRST_NODE_ID,FLOW_JSON_DESC) values('f1',?,?,false,'tenant','app','common',?,?)",
            version, state, firstId, "{\"attrs\":{\"flowCode\":\"f1\"}}");
        String binding = "{\"mode\":\"form\",\"params\":[{\"name\":\"djId\",\"from\":\"flow\",\"expr\":\"flowOptId\"},{\"name\":\"flowInstId\",\"from\":\"task\",\"expr\":\"flowInstId\"},{\"name\":\"nodeInstId\",\"from\":\"task\",\"expr\":\"nodeInstId\"}]}";
        jdbc.update("insert into F_FLOW_NODE_INFO(NODE_ID,FLOW_CODE,FLOW_VERSION,NODE_CODE,NODE_TYPE,OPT_TYPE,APPLICATION_ID,MODULE_ID,OPT_CODE,OPT_PARAM,ROLE_TYPE,ROLE_CODE,UNIT_EXP,POWER_EXP) values(?,'f1',?,'start','C','A','app','common','form-page',?,'GW','SJSP','D(F)','U(P)')", firstId, version, binding);
        jdbc.update("insert into F_FLOW_NODE_INFO(NODE_ID,FLOW_CODE,FLOW_VERSION,NODE_CODE,NODE_TYPE) values(?,'f1',?,'end','F')", firstId + "-end", version);
        jdbc.update("insert into F_FLOW_TRANSITION(TRANS_ID,FLOW_CODE,FLOW_VERSION,START_NODE_ID,END_NODE_ID,TRANS_CONDITION) values(?,'f1',?,?,?,'_approved == true')", firstId + "-route", version, firstId, firstId + "-end");
    }

    private void createTable(Class<?> type) {
        List<String> columns = new ArrayList<>(), ids = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == Integer.class ? "INT" : field.getType() == Boolean.class ? "BOOLEAN"
                : java.util.Date.class.isAssignableFrom(field.getType()) ? "TIMESTAMP"
                : field.getType() == JSONObject.class ? "CLOB" : "VARCHAR(1024)";
            columns.add(column.name() + " " + sqlType);
            if (field.getAnnotation(Id.class) != null) ids.add(column.name());
        }
        if (!ids.isEmpty()) columns.add("primary key(" + String.join(",", ids) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + "(" + String.join(",", columns) + ")");
    }
}
