package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.bizopt.data.DdeMysqlIntegrationTestBase;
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

import static org.junit.jupiter.api.Assertions.*;

/**
 * 操作流水写入模板（locode-platform-core/src/test/resources/workflow/business-integration/flows/flow-opt-log-demo.json）
 * 的流程级集成测试。
 *
 * <p>加载 demo flow JSON（defineData 模拟流程操作事件 → sqlWrite(insert append) 到
 * biz_flow_opt_log），真实 MySQL test 库建流水表执行，验证：节点级操作全字段落库
 * （含 runToken/prevNodeInstId 的 git 式分支维度与 OPT_PARAMS JSON 快照）、实例级
 * 操作可空列落 NULL、LOG_ID 自增主键、append-only 逐次追加。</p>
 *
 * <p>本 demo 无平台侧组件依赖（defineData/sqlWrite），全部走真实库。</p>
 */
class FlowOptLogDemoTest extends DdeMysqlIntegrationTestBase {

    private static final String LOG_TABLE = "biz_flow_opt_log_test";
    private static final String FLOW_INST_ID = "FI-LOG-001";

    private static final String[] FLOW_ROOTS = {
        "locode-platform-core/src/test/resources/workflow/business-integration/flows/",
        "../locode-platform-core/src/test/resources/workflow/business-integration/flows/",
        "../../locode-platform-core/src/test/resources/workflow/business-integration/flows/"
    };

    private BizOptFlowImpl bizOptFlow;

    @BeforeEach
    void setUpOptLogFlow() throws Exception {
        createLogTable();
        bizOptFlow = new BizOptFlowImpl();
        inject(bizOptFlow, "messageSource", messageSource());
        bizOptFlow.init();

        MessageSource ms = messageSource();

        Object defineData = Class.forName(
            "net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation").getDeclaredConstructor().newInstance();
        inject(defineData, "messageSource", ms);
        bizOptFlow.registerOperation("defineData", (net.locode.platform.dde.engine.BizOperation) defineData);

        WriteSqlOperation sqlWrite = new WriteSqlOperation();
        inject(sqlWrite, "metaDataCache", singleTableCache(logTableMeta(), dataService()));
        inject(sqlWrite, "messageSource", ms);
        bizOptFlow.registerOperation("sqlWrite", sqlWrite);
    }

    @AfterEach
    void cleanLogTable() {
        execSql("DROP TABLE IF EXISTS " + LOG_TABLE);
    }

    @Test
    void appendNodeLevelOperationWithBranchDimensions() throws Exception {
        DataOptResult result = runFlow(nodeLevelEvent("agree", "同意，材料齐全"));

        assertFalse(result.hasErrors(), () -> "写入流程不应有错误: " + result);
        Map<String, Object> row = queryLogRow(1);
        assertEquals(FLOW_INST_ID, row.get("FLOW_INST_ID"));
        assertEquals("NI-LOG-1", row.get("NODE_INST_ID"), "节点级操作应带节点实例");
        assertEquals("approveMgr", row.get("NODE_CODE"));
        assertEquals("部门经理审批", row.get("NODE_NAME"));
        assertEquals("T", row.get("RUN_TOKEN"), "运行令牌（时序图分支维度）应落库");
        assertEquals("NI-LOG-0", row.get("PREV_NODE_INST_ID"), "前序节点（父引用）应落库");
        assertEquals("agree", row.get("OPT_TYPE"));
        assertEquals("u002", row.get("OPT_USER"));
        assertEquals("同意，材料齐全", row.get("OPT_CONTENT"), "操作内容（审批意见）应落库");
        assertEquals("agree", row.get("OPT_RESULT_TAG"), "操作结果定性标记应落库");
        JSONObject optParams = JSONObject.parseObject((String) row.get("OPT_PARAMS"));
        assertEquals("T.0", optParams.getString("token"), "操作参数快照 JSON 应可解析");
    }

    @Test
    void appendInstanceLevelOperationWithNullNodeColumns() throws Exception {
        DataOptResult result = runFlow(instanceLevelEvent());

        assertFalse(result.hasErrors(), () -> "写入流程不应有错误: " + result);
        Map<String, Object> row = queryLogRow(1);
        assertEquals("stopFlow", row.get("OPT_TYPE"));
        assertEquals("admin", row.get("OPT_USER"));
        assertNull(row.get("NODE_INST_ID"), "实例级操作节点列应为 NULL");
        assertNull(row.get("NODE_CODE"));
        assertNull(row.get("NODE_NAME"));
        assertNull(row.get("RUN_TOKEN"));
        assertNull(row.get("PREV_NODE_INST_ID"));
        assertNull(row.get("OPT_CONTENT"), "未填管理原因应为 NULL");
        assertNull(row.get("OPT_RESULT_TAG"), "未填结果标记应为 NULL");
    }

    @Test
    void appendOnlyRowsAccumulate() throws Exception {
        assertFalse(runFlow(instanceLevelEvent()).hasErrors());
        assertFalse(runFlow(nodeLevelEvent("agree", "第一次审批")).hasErrors());
        assertFalse(runFlow(nodeLevelEvent("reject", "驳回补充材料")).hasErrors());

        assertEquals(3, countLogRows(), "流水应逐次追加不覆盖");
        // 自增 LOG_ID 递增（即时间序，可直接作时序图排序键）
        long id1 = ((Number) queryLogRow(1).get("LOG_ID")).longValue();
        long id3 = ((Number) queryLogRow(3).get("LOG_ID")).longValue();
        assertEquals(2, id3 - id1, "自增 LOG_ID 应随追加递增");
    }

    // ==== 设施 ====

    private MetaTable logTableMeta() {
        // 与建表 SQL 同构的元数据（LOG_ID 主键自增——insert 不映射该列）
        return metaTable(LOG_TABLE, LOG_TABLE, dataService().getServiceId(),
            column("LOG_ID", FieldType.LONG, true, null),
            column("FLOW_INST_ID", FieldType.STRING, false, null),
            column("NODE_INST_ID", FieldType.STRING, false, null),
            column("NODE_CODE", FieldType.STRING, false, null),
            column("NODE_NAME", FieldType.STRING, false, null),
            column("RUN_TOKEN", FieldType.STRING, false, null),
            column("PREV_NODE_INST_ID", FieldType.STRING, false, null),
            column("OPT_TYPE", FieldType.STRING, false, null),
            column("OPT_USER", FieldType.STRING, false, null),
            column("OPT_UNIT", FieldType.STRING, false, null),
            column("OPT_TIME", FieldType.DATETIME, false, null),
            column("OPT_CONTENT", FieldType.STRING, false, null),
            column("OPT_RESULT_TAG", FieldType.STRING, false, null),
            column("OPT_PARAMS", FieldType.TEXT, false, null));
    }

    private JSONObject nodeLevelEvent(String optType, String optContent) {
        JSONObject event = baseEvent(optType);
        event.put("nodeInstId", "NI-LOG-1");
        event.put("nodeCode", "approveMgr");
        event.put("nodeName", "部门经理审批");
        event.put("runToken", "T");
        event.put("prevNodeInstId", "NI-LOG-0");
        event.put("optContent", optContent);
        event.put("optResultTag", optType);
        // 操作参数快照以对象形态传入（字符串形态会被模板引擎 mapTemplateString 处理变形）
        JSONObject optParams = new JSONObject();
        optParams.put("token", "T.0");
        event.put("optParams", optParams);
        return event;
    }

    private JSONObject instanceLevelEvent() {
        // 实例级操作：不带任何节点维度字段（缺省即 NULL）
        JSONObject event = baseEvent("stopFlow");
        event.put("optUser", "admin");
        return event;
    }

    private JSONObject baseEvent(String optType) {
        JSONObject event = new JSONObject();
        event.put("flowInstId", FLOW_INST_ID);
        event.put("optType", optType);
        event.put("optUser", "u002");
        event.put("optUnit", "D001");
        event.put("optTime", "2026-08-28 10:30:00");
        return event;
    }

    private DataOptResult runFlow(JSONObject event) throws Exception {
        String flowJson = new String(Files.readAllBytes(locateFlow()), java.nio.charset.StandardCharsets.UTF_8);
        flowJson = flowJson.replace("{{logTableId}}", LOG_TABLE);

        JSONObject apiDef = JSON.parseObject(flowJson);
        // demo 的 defineData 模板变量替换为测试事件（真实接入由上游流程操作节点输出 + 业务上下文拼装）
        findNode(apiDef, "optEvent").getJSONObject("callParams").put("jsonValue", event);

        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("flow-opt-log-test");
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
            Path p = Paths.get(root, "flow-opt-log-demo.json");
            if (Files.exists(p)) {
                return p;
            }
        }
        throw new IllegalStateException("flow-opt-log-demo.json not found");
    }

    private void createLogTable() throws Exception {
        execSql("CREATE TABLE IF NOT EXISTS " + LOG_TABLE + " (" +
            " LOG_ID bigint NOT NULL AUTO_INCREMENT," +
            " FLOW_INST_ID varchar(32) NOT NULL," +
            " NODE_INST_ID varchar(32) NULL," +
            " NODE_CODE varchar(100) NULL," +
            " NODE_NAME varchar(200) NULL," +
            " RUN_TOKEN varchar(64) NULL," +
            " PREV_NODE_INST_ID varchar(32) NULL," +
            " OPT_TYPE varchar(32) NOT NULL," +
            " OPT_USER varchar(32) NOT NULL," +
            " OPT_UNIT varchar(32) NULL," +
            " OPT_TIME datetime NOT NULL," +
            " OPT_CONTENT varchar(1000) NULL," +
            " OPT_RESULT_TAG varchar(32) NULL," +
            " OPT_PARAMS text NULL," +
            " PRIMARY KEY (LOG_ID)" +
            ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        // Reset identity as well: a previous interrupted run may have left this test table.
        execSql("TRUNCATE TABLE " + LOG_TABLE);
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

    private int countLogRows() {
        String sql = "SELECT COUNT(*) FROM " + LOG_TABLE;
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(sql)) {
            rs.next();
            return rs.getInt(1);
        } catch (Exception e) {
            throw new IllegalStateException("SQL 查询失败: " + sql, e);
        }
    }

    private Map<String, Object> queryLogRow(long logId) {
        String sql = "SELECT * FROM " + LOG_TABLE + " WHERE LOG_ID = " + logId;
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery(sql)) {
            java.util.List<Map<String, Object>> rows = new java.util.ArrayList<>();
            int columnCount = rs.getMetaData().getColumnCount();
            while (rs.next()) {
                Map<String, Object> row = new java.util.HashMap<>();
                for (int i = 1; i <= columnCount; i++) {
                    row.put(rs.getMetaData().getColumnLabel(i), rs.getObject(i));
                }
                rows.add(row);
            }
            assertEquals(1, rows.size(), "应命中一行: LOG_ID=" + logId);
            return rows.get(0);
        } catch (Exception e) {
            throw new IllegalStateException("SQL 查询失败: " + sql, e);
        }
    }
}
