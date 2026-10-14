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
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * 流程业务档同步模板（locode-platform-core/src/test/resources/workflow/business-integration/flows/flow-info-sync-demo.json）
 * 的流程级集成测试。
 *
 * <p>加载 demo flow JSON（defineData 模拟 createFlow 输出 → sqlWrite(merge upsert 到
 * biz_flow_info) → sqlRun(从 biz_flow_task 同库聚合刷新 CURRENT_NODES)），真实 MySQL test 库
 * 建业务表执行，验证：实例粒度 upsert 落档（含业务类型/标题/摘要等业务字段）、当前环节
 * 快照只聚合活动态待办行、重复执行幂等（一流程一行）。</p>
 *
 * <p>本 demo 无平台侧组件依赖（defineData/sqlWrite/sqlRun），全部走真实库。</p>
 */
class FlowBizInfoSyncDemoTest extends DdeMysqlIntegrationTestBase {

    private static final String INFO_TABLE = "biz_flow_info_test";
    private static final String TODO_TABLE = "biz_flow_task_test";
    private static final String FLOW_INST_ID = "FI-INFO-001";

    private static final String[] FLOW_ROOTS = {
        "locode-platform-core/src/test/resources/workflow/business-integration/flows/",
        "../locode-platform-core/src/test/resources/workflow/business-integration/flows/",
        "../../locode-platform-core/src/test/resources/workflow/business-integration/flows/"
    };

    private BizOptFlowImpl bizOptFlow;

    @BeforeEach
    void setUpInfoSyncFlow() throws Exception {
        createTables();
        bizOptFlow = new BizOptFlowImpl();
        inject(bizOptFlow, "messageSource", messageSource());
        bizOptFlow.init();

        MessageSource ms = messageSource();

        Object defineData = Class.forName(
            "net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation").getDeclaredConstructor().newInstance();
        inject(defineData, "messageSource", ms);
        bizOptFlow.registerOperation("defineData", (net.locode.platform.dde.engine.BizOperation) defineData);

        WriteSqlOperation sqlWrite = new WriteSqlOperation();
        inject(sqlWrite, "metaDataCache", singleTableCache(infoTableMeta(), dataService()));
        inject(sqlWrite, "messageSource", ms);
        bizOptFlow.registerOperation("sqlWrite", sqlWrite);

        RunSqlOperation sqlRun = new RunSqlOperation();
        inject(sqlRun, "metaDataCache", singleTableCache(infoTableMeta(), dataService()));
        inject(sqlRun, "messageSource", ms);
        bizOptFlow.registerOperation("sqlRun", sqlRun);
    }

    @AfterEach
    void cleanTables() {
        execSql("DROP TABLE IF EXISTS " + INFO_TABLE);
        execSql("DROP TABLE IF EXISTS " + TODO_TABLE);
    }

    @Test
    void upsertFlowInfoAndAggregateCurrentNodes() throws Exception {
        // 预置待办行：2 活动（部门经理审批/财务复核）+ 1 关闭（发起申请）
        insertTodoRow("NI-A", "N", "部门经理审批");
        insertTodoRow("NI-B", "N", "财务复核");
        insertTodoRow("NI-C", "C", "发起申请");

        DataOptResult result = runFlow("BATCH-1");

        assertFalse(result.hasErrors(), () -> "同步流程不应有错误: " + result);
        Map<String, Object> row = queryInfoRow();
        assertEquals(FLOW_INST_ID, row.get("FLOW_INST_ID"));
        assertEquals("leave", row.get("BIZ_TYPE"), "业务类型应取 flowOptTag");
        assertEquals("LV-2026-001", row.get("BIZ_ID"), "业务单据主键应取 flowOptId");
        assertEquals("张三的请假申请", row.get("BIZ_TITLE"), "业务标题应取 flowOptName");
        assertEquals("N", row.get("INST_STATE"), "实例状态应映射");
        assertEquals("u001", row.get("CREATE_USER"), "发起人应映射");
        assertEquals("BATCH-1", row.get("SYNC_BATCH"), "批次号应写入");
        JSONObject extJson = JSONObject.parseObject((String) row.get("BIZ_EXT_JSON"));
        assertEquals(3, extJson.getIntValue("leaveDays"), "业务摘要 JSON 应原样落库");
        // CURRENT_NODES 只聚合活动态待办行（发起申请已关闭不出现；group_concat 顺序不保证，按无序比较）
        java.util.Set<String> currentNodes = new java.util.TreeSet<>(
            java.util.Arrays.asList(String.valueOf(row.get("CURRENT_NODES")).split("、")));
        assertEquals(new java.util.TreeSet<>(java.util.Arrays.asList("部门经理审批", "财务复核")),
            currentNodes, "当前环节应为活动节点名去重串");
    }

    @Test
    void rerunUpsertIsIdempotentOneRowPerFlow() throws Exception {
        insertTodoRow("NI-A", "N", "部门经理审批");

        assertFalse(runFlow("BATCH-1").hasErrors());
        assertFalse(runFlow("BATCH-2").hasErrors(), "重复执行应成功");

        assertEquals(1, countInfoRows(), "幂等：一流程一行");
        assertEquals("BATCH-2", queryInfoRow().get("SYNC_BATCH"), "批次号应刷新为最新");
    }

    // ==== 设施 ====

    private MetaTable infoTableMeta() {
        // 与建表 SQL 同构的元数据（tableId=测试表名，供 sqlWrite/sqlRun 元数据校验）
        return metaTable(INFO_TABLE, INFO_TABLE, dataService().getServiceId(),
            column("FLOW_INST_ID", FieldType.STRING, true, null),
            column("FLOW_CODE", FieldType.STRING, false, null),
            column("BIZ_TYPE", FieldType.STRING, false, null),
            column("BIZ_ID", FieldType.STRING, false, null),
            column("BIZ_TITLE", FieldType.STRING, false, null),
            column("BIZ_EXT_JSON", FieldType.TEXT, false, null),
            column("INST_STATE", FieldType.STRING, false, null),
            column("CREATE_USER", FieldType.STRING, false, null),
            column("CREATE_UNIT", FieldType.STRING, false, null),
            column("CREATE_TIME", FieldType.DATETIME, false, null),
            column("CURRENT_NODES", FieldType.STRING, false, null),
            column("FINISH_TIME", FieldType.DATETIME, false, null),
            column("LAST_UPDATE_TIME", FieldType.DATETIME, false, null),
            column("SYNC_BATCH", FieldType.STRING, false, null));
    }

    private DataOptResult runFlow(String syncBatch) throws Exception {
        String flowJson = new String(Files.readAllBytes(locateFlow()), java.nio.charset.StandardCharsets.UTF_8);
        flowJson = flowJson.replace("{{infoTableId}}", INFO_TABLE)
            .replace("{{infoTable}}", INFO_TABLE)
            .replace("{{todoTable}}", TODO_TABLE)
            .replace("{{infoServiceId}}", dataService().getServiceId());

        JSONObject apiDef = JSON.parseObject(flowJson);
        // demo 的 defineData 模板变量直接补值（真实接入由 createFlow 节点输出 + 业务表单字段；
        // JSON 类字段以对象形态传入——字符串形态会被模板引擎 mapTemplateString 处理变形）
        JSONObject template = findNode(apiDef, "flowOp")
            .getJSONObject("callParams").getJSONObject("jsonValue");
        template.put("flowInstId", FLOW_INST_ID);
        template.put("flowCode", "leave-flow");
        template.put("userCode", "u001");
        template.put("unitCode", "D001");
        template.put("createTime", "2026-08-28 09:00:00");
        template.put("flowOptId", "LV-2026-001");
        template.put("flowOptName", "张三的请假申请");
        template.put("flowOptTag", "leave");
        JSONObject extJson = new JSONObject();
        extJson.put("leaveDays", 3);
        extJson.put("leaveType", "事假");
        template.put("bizExtJson", extJson);
        template.put("syncBatch", syncBatch);

        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("flow-info-sync-test");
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
            Path p = Paths.get(root, "flow-info-sync-demo.json");
            if (Files.exists(p)) {
                return p;
            }
        }
        throw new IllegalStateException("flow-info-sync-demo.json not found");
    }

    private void createTables() throws Exception {
        execSql("CREATE TABLE IF NOT EXISTS " + INFO_TABLE + " (" +
            " FLOW_INST_ID varchar(32) NOT NULL," +
            " FLOW_CODE varchar(32) NULL," +
            " BIZ_TYPE varchar(100) NULL," +
            " BIZ_ID varchar(64) NULL," +
            " BIZ_TITLE varchar(500) NULL," +
            " BIZ_EXT_JSON text NULL," +
            " INST_STATE varchar(1) NOT NULL DEFAULT 'N'," +
            " CREATE_USER varchar(32) NULL," +
            " CREATE_UNIT varchar(32) NULL," +
            " CREATE_TIME datetime NULL," +
            " CURRENT_NODES varchar(1000) NULL," +
            " FINISH_TIME datetime NULL," +
            " LAST_UPDATE_TIME datetime NULL," +
            " SYNC_BATCH varchar(64) NULL," +
            " PRIMARY KEY (FLOW_INST_ID)" +
            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        execSql("CREATE TABLE IF NOT EXISTS " + TODO_TABLE + " (" +
            " NODE_INST_ID varchar(32) NOT NULL," +
            " FLOW_INST_ID varchar(32) NOT NULL," +
            " NODE_NAME varchar(200) NULL," +
            " NODE_STATE varchar(1) NOT NULL," +
            " PRIMARY KEY (NODE_INST_ID)" +
            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        execSql("DELETE FROM " + INFO_TABLE);
        execSql("DELETE FROM " + TODO_TABLE);
    }

    private void insertTodoRow(String nodeInstId, String nodeState, String nodeName) {
        execSql(String.format(
            "INSERT INTO %s (NODE_INST_ID, FLOW_INST_ID, NODE_NAME, NODE_STATE) "
                + "VALUES ('%s', '%s', '%s', '%s')",
            TODO_TABLE, nodeInstId, FLOW_INST_ID, nodeName, nodeState));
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

    private int countInfoRows() {
        String sql = "SELECT COUNT(*) FROM " + INFO_TABLE;
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(sql)) {
            rs.next();
            return rs.getInt(1);
        } catch (Exception e) {
            throw new IllegalStateException("SQL 查询失败: " + sql, e);
        }
    }

    private Map<String, Object> queryInfoRow() {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT * FROM " + INFO_TABLE)) {
            java.util.List<Map<String, Object>> rows = new java.util.ArrayList<>();
            int columnCount = rs.getMetaData().getColumnCount();
            while (rs.next()) {
                Map<String, Object> row = new java.util.HashMap<>();
                for (int i = 1; i <= columnCount; i++) {
                    row.put(rs.getMetaData().getColumnLabel(i), rs.getObject(i));
                }
                rows.add(row);
            }
            assertEquals(1, rows.size(), "流程档应只有一行");
            return rows.get(0);
        } catch (Exception e) {
            throw new IllegalStateException("查询流程档失败", e);
        }
    }
}
