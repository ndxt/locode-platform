package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.bizopt.data.DdeMysqlIntegrationTestBase;
import net.locode.platform.dde.engine.bizopt.data.RunSqlOperation;
import net.locode.platform.dde.engine.bizopt.data.WriteSqlOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowViewService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 待办同步模板（locode-platform-core/src/test/resources/workflow/business-integration/flows/todo-sync-demo.json）
 * 的流程级集成测试。
 *
 * <p>加载 demo flow JSON（defineData 模拟流程操作输出 → viewFlow(lastUpdateNode) →
 * sqlWrite(merge upsert) → sqlRun(孤儿收敛置 F)），真实 MySQL test 库建业务待办表执行，
 * 验证对账语义三场景：全量同步含关闭态、SYNC_BATCH 孤儿收敛、同批次幂等；
 * 并验证 OPT_PARAMS 列落 optParamsJson（页面绑定 + 审批摘要）的 JSON 字符串。</p>
 *
 * <p>viewFlow 依赖的 FlowRuntimeQueryService 用 Mockito stub（平台库不在本测试连库范围），
 * sqlWrite/sqlRun 走真实库。</p>
 */
class TodoSyncFlowDemoTest extends DdeMysqlIntegrationTestBase {

    private static final String FLOW_TABLE = "biz_flow_task_test";
    private static final String FLOW_INST_ID = "FI-SYNC-001";

    private static final String[] FLOW_ROOTS = {
        "locode-platform-core/src/test/resources/workflow/business-integration/flows/",
        "../locode-platform-core/src/test/resources/workflow/business-integration/flows/",
        "../../locode-platform-core/src/test/resources/workflow/business-integration/flows/"
    };

    private BizOptFlowImpl bizOptFlow;
    private FlowRuntimeQueryService runtimeQueryService;

    @BeforeEach
    void setUpSyncFlow() throws Exception {
        createTodoTable();
        bizOptFlow = new BizOptFlowImpl();
        inject(bizOptFlow, "messageSource", messageSource());
        bizOptFlow.init();

        MessageSource ms = messageSource();

        // ---- viewFlow 组件：stub 平台侧查询（引擎真库不在本测试范围），落库走真实 test 库 ----
        runtimeQueryService = mock(FlowRuntimeQueryService.class);
        FlowInstance flowInstance = new FlowInstance();
        flowInstance.setFlowInstId(FLOW_INST_ID);
        flowInstance.setTopUnit("system");
        when(runtimeQueryService.getFlowInstById(FLOW_INST_ID)).thenReturn(flowInstance);
        ViewFlowOperation viewFlow = new ViewFlowOperation();
        inject(viewFlow, "flowRuntimeQueryService", runtimeQueryService);
        inject(viewFlow, "flowViewService", mock(FlowViewService.class));
        inject(viewFlow, "messageSource", ms);
        bizOptFlow.registerOperation("viewFlow", viewFlow);

        // ---- defineData / sqlWrite / sqlRun（results 为引擎内建节点） ----
        Object defineData = Class.forName(
            "net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation").getDeclaredConstructor().newInstance();
        inject(defineData, "messageSource", ms);
        bizOptFlow.registerOperation("defineData", (net.locode.platform.dde.engine.BizOperation) defineData);

        WriteSqlOperation sqlWrite = new WriteSqlOperation();
        inject(sqlWrite, "metaDataCache", singleTableCache(todoTableMeta(), dataService()));
        inject(sqlWrite, "messageSource", ms);
        bizOptFlow.registerOperation("sqlWrite", sqlWrite);

        RunSqlOperation sqlRun = new RunSqlOperation();
        inject(sqlRun, "metaDataCache", singleTableCache(todoTableMeta(), dataService()));
        inject(sqlRun, "messageSource", ms);
        bizOptFlow.registerOperation("sqlRun", sqlRun);
    }

    @AfterEach
    void cleanTodoTable() {
        execSql("DROP TABLE IF EXISTS " + FLOW_TABLE);
    }

    @Test
    void fullSyncUpsertsActiveAndClosedRows() throws Exception {
        // 平台侧 3 行变动：2 活动 + 1 关闭（关闭态随 upsert 同步关闭本地）
        when(runtimeQueryService.listRecentlyUpdatedNodes(eq(FLOW_INST_ID), any()))
            .thenReturn(List.of(
                node("NI-1", "N", "u1"),
                node("NI-2", "N", "u2"),
                node("NI-3", "C", "u1")));

        DataOptResult result = runFlow("BATCH-1");

        assertFalse(result.hasErrors(), () -> "同步流程不应有错误: " + result);
        assertEquals(3, countTodoRows(null), "应 upsert 3 行");
        assertEquals("N", queryField("NI-1", "NODE_STATE"), "NI-1 应为活动态");
        assertEquals("N", queryField("NI-2", "NODE_STATE"), "NI-2 应为活动态");
        assertEquals("C", queryField("NI-3", "NODE_STATE"), "NI-3 关闭态应随 upsert 同步到本地");
        assertEquals("u1", queryField("NI-1", "USER_CODE"), "办理人应映射");
        assertEquals("BATCH-1", queryField("NI-1", "SYNC_BATCH"), "批次号应写入");
        // OPT_PARAMS：行内 optParamsJson（JSONObject）经 TEXT 列 castObjectToString → JSON 字符串
        String optParams = queryField("NI-1", "OPT_PARAMS");
        JSONObject optParamsJson = JSONObject.parseObject(optParams);
        assertEquals("page-approve", optParamsJson.getString("viewPageId"), "页面绑定应随行落库");
        assertEquals("同意，材料齐全", optParamsJson.getJSONObject("approveSummary").getString("comment"),
            "审批摘要应随行落库");
    }

    @Test
    void staleActiveRowOutsideInputIsClosed() throws Exception {
        // 预置 1 行上一批次的旧活动行（平台侧窗口外已关闭，不在本次输入中）
        execSql(String.format(
            "INSERT INTO %s (NODE_INST_ID, FLOW_INST_ID, NODE_STATE, USER_CODE, SYNC_BATCH) "
                + "VALUES ('NI-OLD', '%s', 'N', 'u9', 'BATCH-0')", FLOW_TABLE, FLOW_INST_ID));

        when(runtimeQueryService.listRecentlyUpdatedNodes(eq(FLOW_INST_ID), any()))
            .thenReturn(List.of(node("NI-1", "N", "u1")));

        DataOptResult result = runFlow("BATCH-1");

        assertFalse(result.hasErrors(), () -> "同步流程不应有错误: " + result);
        assertEquals("N", queryField("NI-1", "NODE_STATE"), "本批输入行应保持活动");
        assertEquals("F", queryField("NI-OLD", "NODE_STATE"), "窗口外旧活动行应被收敛置 F（不物理删除）");
        assertEquals(2, countTodoRows(null), "不应物理删除任何行");
    }

    @Test
    void rerunSameBatchIsIdempotent() throws Exception {
        when(runtimeQueryService.listRecentlyUpdatedNodes(eq(FLOW_INST_ID), any()))
            .thenReturn(List.of(node("NI-1", "N", "u1"), node("NI-2", "C", "u2")));

        assertFalse(runFlow("BATCH-1").hasErrors());
        assertFalse(runFlow("BATCH-1").hasErrors(), "同批次重复执行应成功");

        assertEquals(2, countTodoRows(null), "幂等：仍 2 行");
        assertEquals("N", queryField("NI-1", "NODE_STATE"));
        assertEquals("C", queryField("NI-2", "NODE_STATE"));
    }

    // ==== 设施 ====

    private MetaTable todoTableMeta() {
        // 与建表 SQL 同构的元数据（tableId=测试表名，供 sqlWrite/sqlRun 元数据校验）
        return metaTable(FLOW_TABLE, FLOW_TABLE, dataService().getServiceId(),
            column("NODE_INST_ID", FieldType.STRING, true, null),
            column("FLOW_INST_ID", FieldType.STRING, false, null),
            column("FLOW_CODE", FieldType.STRING, false, null),
            column("NODE_CODE", FieldType.STRING, false, null),
            column("NODE_NAME", FieldType.STRING, false, null),
            column("USER_CODE", FieldType.STRING, false, null),
            column("UNIT_CODE", FieldType.STRING, false, null),
            column("ROLE_TYPE", FieldType.STRING, false, null),
            column("ROLE_CODE", FieldType.STRING, false, null),
            column("TASK_ASSIGNED", FieldType.STRING, false, null),
            column("GRANTOR", FieldType.STRING, false, null),
            column("NODE_STATE", FieldType.STRING, false, null),
            column("CREATE_TIME", FieldType.DATETIME, false, null),
            column("DEADLINE_TIME", FieldType.DATETIME, false, null),
            column("TIMER_STATUS", FieldType.STRING, false, null),
            column("OPT_PARAMS", FieldType.TEXT, false, null),
            column("SYNC_BATCH", FieldType.STRING, false, null));
    }

    private NodeInstance node(String nodeInstId, String nodeState, String userCode) {
        NodeInstance nodeInstance = new NodeInstance();
        nodeInstance.setNodeInstId(nodeInstId);
        nodeInstance.setFlowInstId(FLOW_INST_ID);
        nodeInstance.setNodeState(nodeState);
        nodeInstance.setUserCode(userCode);
        nodeInstance.setTaskAssigned("S");
        nodeInstance.setNodeName("节点-" + nodeInstId);
        nodeInstance.setCreateTime(new Date());
        // 模拟 viewFlow 统一出参的 optParamsJson：页面绑定 + 审批摘要
        JSONObject optParamsJson = new JSONObject();
        optParamsJson.put("viewPageId", "page-approve");
        optParamsJson.put("mode", "form");
        JSONObject summary = new JSONObject();
        summary.put("comment", "同意，材料齐全");
        optParamsJson.put("approveSummary", summary);
        nodeInstance.setOptParamsJson(optParamsJson);
        return nodeInstance;
    }

    private DataOptResult runFlow(String syncBatch) throws Exception {
        String flowJson = new String(Files.readAllBytes(locateFlow()), java.nio.charset.StandardCharsets.UTF_8);
        flowJson = flowJson.replace("{{todoTableId}}", FLOW_TABLE)
            .replace("{{todoTable}}", FLOW_TABLE)
            .replace("{{todoServiceId}}", dataService().getServiceId())
            .replace("{{timeSpan}}", "30m");

        JSONObject apiDef = JSON.parseObject(flowJson);
        // demo 的 defineData 模板变量直接补值（真实接入由流程操作节点输出）
        JSONObject template = findNode(apiDef, "flowOp")
            .getJSONObject("callParams").getJSONObject("jsonValue");
        template.put("flowInstId", FLOW_INST_ID);
        template.put("syncBatch", syncBatch);

        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("todo-sync-test");
        apiInfo.setTopUnit("system");
        apiInfo.setDataOptDescJson(apiDef);

        DataOptContext context = new DataOptContext(java.util.Locale.CHINA);
        context.setOptApiInfo(apiInfo);
        return bizOptFlow.run(apiInfo, context);
    }

    private JSONObject findNode(JSONObject apiDef, String nodeId) {
        for (Object n : apiDef.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) n;
            if (nodeId.equals(node.getString("id"))) {
                return node;
            }
        }
        throw new IllegalStateException("node not found: " + nodeId);
    }

    private Path locateFlow() {
        for (String root : FLOW_ROOTS) {
            Path p = Paths.get(root, "todo-sync-demo.json");
            if (Files.exists(p)) {
                return p;
            }
        }
        throw new IllegalStateException("todo-sync-demo.json not found");
    }

    private void createTodoTable() throws Exception {
        execSql("CREATE TABLE IF NOT EXISTS " + FLOW_TABLE + " (" +
            " NODE_INST_ID varchar(32) NOT NULL," +
            " FLOW_INST_ID varchar(32) NOT NULL," +
            " FLOW_CODE varchar(32) NULL," +
            " NODE_CODE varchar(100) NULL," +
            " NODE_NAME varchar(200) NULL," +
            " USER_CODE varchar(32) NULL," +
            " UNIT_CODE varchar(32) NULL," +
            " ROLE_TYPE varchar(10) NULL," +
            " ROLE_CODE varchar(100) NULL," +
            " TASK_ASSIGNED varchar(1) NULL," +
            " GRANTOR varchar(32) NULL," +
            " NODE_STATE varchar(1) NOT NULL," +
            " CREATE_TIME datetime NULL," +
            " DEADLINE_TIME datetime NULL," +
            " TIMER_STATUS varchar(1) NULL," +
            " OPT_PARAMS text NULL," +
            " SYNC_BATCH varchar(64) NULL," +
            " PRIMARY KEY (NODE_INST_ID)," +
            " KEY idx_bft_test_flow (FLOW_INST_ID, NODE_STATE, SYNC_BATCH)" +
            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        execSql("DELETE FROM " + FLOW_TABLE);
    }

    private void execSql(String sql) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            stmt.execute(sql);
            conn.commit();
        } catch (Exception e) {
            throw new IllegalStateException("SQL 执行失败: " + sql, e);
        }
    }

    /** 按 nodeInstId 过滤计数（nodeInstId 为 null 时计全表）；区别于基类 countRows(table)。 */
    private int countTodoRows(String nodeInstId) {
        String sql = "SELECT COUNT(*) FROM " + FLOW_TABLE + (nodeInstId == null ? "" : " WHERE NODE_INST_ID='" + nodeInstId + "'");
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(sql)) {
            rs.next();
            return rs.getInt(1);
        } catch (Exception e) {
            throw new IllegalStateException("SQL 查询失败: " + sql, e);
        }
    }

    private String queryField(String nodeInstId, String field) {
        String sql = "SELECT " + field + " FROM " + FLOW_TABLE + " WHERE NODE_INST_ID='" + nodeInstId + "'";
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        } catch (Exception e) {
            throw new IllegalStateException("SQL 查询失败: " + sql, e);
        }
    }
}
