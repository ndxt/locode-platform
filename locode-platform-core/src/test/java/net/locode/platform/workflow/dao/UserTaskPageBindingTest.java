package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import jakarta.persistence.Column;
import jakarta.persistence.Table;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.impl.FlowRuntimeQueryServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Exercises native task SQL and node-list projection against a private database. */
class UserTaskPageBindingTest {
    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private UserTaskListDao tasks;
    private FlowRuntimeQueryServiceImpl runtime;

    @BeforeEach
    void setUp() {
        source = new SingleConnectionDataSource("jdbc:h2:mem:task_binding_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(source);
        for (Class<?> type : List.of(FlowInstance.class, NodeInfo.class, NodeInstance.class, RoleRelegate.class)) {
            createTable(type);
        }
        tasks = new UserTaskListDao();
        tasks.setDataSource(source);
        NodeInstanceDao nodes = new NodeInstanceDao();
        nodes.setDataSource(source);
        runtime = new FlowRuntimeQueryServiceImpl();
        ReflectionTestUtils.setField(runtime, "nodeInstanceDao", nodes);
        insertTask("flow", "node", "tenant", "handler");
        insertTask("other-flow", "other-node", "other-tenant", "handler");
    }

    @AfterEach
    void tearDown() {
        source.destroy();
    }

    @Test
    void staticTasksAndNodeListsShareCompleteBindingWithoutPageAndExposeBusinessIdentity() {
        for (String operation : new String[]{null, "", "NO", "business-page"}) {
            jdbc.update("update f_flow_node_info set OPT_CODE=? where NODE_ID='node'", operation);

            List<UserTask> rows = tasks.listUserStaticTask(filter(), new PageDesc());
            Assertions.assertEquals(1, rows.size(), "tenant filter must remain effective");
            UserTask task = rows.get(0);
            NodeInstance node = runtime.listFlowInstNodes("flow").get(0);
            Assertions.assertEquals("business-flow", task.getFlowOptId());
            Assertions.assertEquals("business-flow", node.getFlowOptId());
            Assertions.assertEquals("node", task.getNodeInstId());
            Assertions.assertEquals("handler", task.getUserCode());
            Assertions.assertEquals("flow", task.getFlowInstId());
            Assertions.assertEquals(operation, task.getOptApiId());
            Assertions.assertEquals(task.getOptParamsJson(), node.getOptParamsJson());
            Assertions.assertEquals(operation, task.getOptParamsJson().get("pageId"));
            Assertions.assertEquals(3, task.getOptParamsJson().getJSONArray("params").size());
            Assertions.assertTrue(task.getOptParamsJson().getJSONObject("extension").containsKey("nullable"));
            Assertions.assertEquals("", task.getOptParamsJson().getJSONArray("params")
                    .getJSONObject(0).get("expr"));
            Assertions.assertEquals(task.getOptParamsJson(), tasks.getNodeTaskInfo("node").getOptParamsJson());
            Assertions.assertEquals(task.getOptParamsJson(),
                    tasks.listUnitTask(filter(), new PageDesc()).get(0).getOptParamsJson());
        }
    }

    @Test
    void dynamicDelegatedAndCombinedTasksRetainBindingAndEffectiveOperator() {
        jdbc.update("update f_flow_node_instance set TASK_ASSIGNED='D', USER_CODE=null where NODE_INST_ID='node'");
        UserUnit unit = new UserUnit();
        unit.setUnitCode("unit");
        unit.setUserStation("role");
        // H2 cannot infer an untyped bound projection inside the existing pagination wrapper.
        List<UserTask> dynamic = tasks.listUserDynamicTask(List.of(unit), filter(), null);
        Assertions.assertEquals(1, dynamic.size());
        Assertions.assertEquals("handler", dynamic.get(0).getUserCode());
        Assertions.assertEquals("business-flow", dynamic.get(0).getFlowOptId());
        Assertions.assertEquals("value", dynamic.get(0).getOptParamsJson().getJSONObject("extension").get("key"));
        Assertions.assertEquals(dynamic.get(0).getOptParamsJson(),
                tasks.listUserAllTask(List.of(unit), filter(), new PageDesc()).get(0).getOptParamsJson());

        jdbc.update("update f_flow_node_instance set TASK_ASSIGNED='S', USER_CODE='owner' where NODE_INST_ID='node'");
        jdbc.update("insert into f_role_relegate (GRANTOR,GRANTEE,TOP_UNIT,MODULE_ID,RELEGATE_STATUS,RELEGATE_TIME)"
                + " values ('owner','handler','tenant','business-module','T','2026-01-01 00:00:00')");
        List<UserTask> delegated = tasks.listUserGrantorTask(filter(), new PageDesc());
        Assertions.assertEquals(1, delegated.size());
        Assertions.assertEquals("handler", delegated.get(0).getUserCode());
        Assertions.assertEquals("owner", delegated.get(0).getGrantor());
        Assertions.assertEquals("business-flow", delegated.get(0).getFlowOptId());
        Assertions.assertEquals(delegated.get(0).getOptParamsJson(),
                tasks.listUserStaticAndGrantorTask(filter(), new PageDesc()).get(0).getOptParamsJson());
    }

    @Test
    void copiedOperatorTasksKeepIndependentCompleteConfiguration() {
        UserTask original = tasks.getNodeTaskInfo("node");
        UserTask copy = new UserTask();
        copy.copy(original);
        Assertions.assertEquals(original.getFlowOptId(), copy.getFlowOptId());
        Assertions.assertEquals(original.getOptParamsJson(), copy.getOptParamsJson());
        copy.getOptParamsJson().getJSONObject("extension").put("key", "changed");
        Assertions.assertEquals("value", original.getOptParamsJson().getJSONObject("extension").get("key"));
    }

    private Map<String, Object> filter() {
        return new HashMap<>(Map.of("topUnit", "tenant", "applicationId", "app", "userCode", "handler",
                "unitCode", "unit"));
    }

    private void insertTask(String flowId, String nodeId, String tenant, String userCode) {
        jdbc.update("insert into f_flow_instance (FLOW_INST_ID,FLOW_CODE,FLOW_VERSION,FLOW_OPT_ID,FLOW_OPT_NAME,"
                        + "APPLICATION_ID,MODULE_ID,TOP_UNIT,INST_STATE,USER_CODE,CREATE_TIME) values (?,?,?,?,?,?,?,?,?,?,?)",
                flowId, "flow-code", 1, "business-" + flowId, "Business", "app", "business-module", tenant,
                "N", "creator", new Date());
        jdbc.update("insert into f_flow_node_info (NODE_ID,NODE_NAME,NODE_TYPE,FLOW_CODE,APPLICATION_ID,MODULE_ID,"
                        + "OPT_CODE,OPT_PARAM) values (?,?,?,?,?,?,?,?)",
                nodeId, "Review", "C", "flow-code", "app", "node-module", "NO", """
                {"viewPageId":"view-page","mode":"form","extension":{"key":"value","nullable":null},
                 "params":[{"name":"empty","from":"const","expr":"","hint":null},
                           {"name":"","expr":""},null]}
                """);
        jdbc.update("insert into f_flow_node_instance (NODE_INST_ID,FLOW_INST_ID,NODE_ID,NODE_STATE,TASK_ASSIGNED,"
                        + "USER_CODE,UNIT_CODE,ROLE_CODE,CREATE_TIME) values (?,?,?,?,?,?,?,?,?)",
                nodeId, flowId, nodeId, "N", "S", userCode, "unit", "role", new Date());
    }

    private void createTable(Class<?> type) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) {
                continue;
            }
            String sqlType = Date.class.isAssignableFrom(field.getType()) ? "timestamp"
                    : field.getType() == Integer.class ? "int" : "varchar(4096)";
            columns.add(column.name() + " " + sqlType);
        }
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
