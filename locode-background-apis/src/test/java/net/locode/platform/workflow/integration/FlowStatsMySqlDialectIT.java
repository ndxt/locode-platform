package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.FlowEventDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.po.FlowEventInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowQueryService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * R5-4 多方言验证的 MySQL 侧：统计时间分组表达式（date_format）与事件乐观认领 SQL
 * 在真实 MySQL（专用测试库）上的端到端执行验证。H2 侧验证见
 * {@link FlowStatsAndEventClaimIntegrationTest}。
 *
 * <p>测试使用独立租户与唯一 ID 前缀，结束前清理数据；建表使用 IF NOT EXISTS，
 * 可重复执行。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class,
    properties = {
        "framework.jdbc.driver=com.mysql.cj.jdbc.Driver",
        "framework.jdbc.url=jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC",
        "framework.jdbc.username=root",
        "framework.jdbc.password=iIl1o0O",
        "spring.sql.init.mode=never"
    })
@ActiveProfiles("test")
class FlowStatsMySqlDialectIT {

    private static final String TENANT = "t-mysql-stats";

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private FlowEventDao flowEventDao;

    @Autowired
    private FlowQueryService flowQueryService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeAll
    static void setUp() {
        // 数据源由 properties 指向专用 MySQL 测试库；表由首个用例按需创建
    }

    private void ensureTable(String tableName, String ddl) {
        Integer exists = jdbcTemplate.queryForObject(
            "select count(*) from information_schema.tables where table_schema=database() and table_name=?",
            Integer.class, tableName);
        if (exists == null || exists == 0) {
            jdbcTemplate.execute(ddl);
        }
    }

    private String ensureFlowInstanceTable() {
        ensureTable("f_flow_instance",
            "CREATE TABLE f_flow_instance (" +
                " FLOW_INST_ID varchar(32) NOT NULL," +
                " flow_version bigint NOT NULL," +
                " FLOW_CODE varchar(32) NOT NULL," +
                " FLOW_OPT_NAME varchar(1000) DEFAULT NULL," +
                " FLOW_OPT_ID varchar(200) DEFAULT NULL," +
                " FLOW_OPT_TAG varchar(500) DEFAULT NULL," +
                " INST_STATE varchar(1) DEFAULT NULL," +
                " IS_SUB_INST varchar(1) DEFAULT NULL," +
                " PRE_INST_ID varchar(32) DEFAULT NULL," +
                " PRE_NODE_INST_ID varchar(32) DEFAULT NULL," +
                " UNIT_CODE varchar(32) DEFAULT NULL," +
                " USER_CODE varchar(32) DEFAULT NULL," +
                " FLOW_GROUP_ID varchar(32) DEFAULT NULL," +
                " APPLICATION_ID varchar(32) DEFAULT NULL," +
                " MODULE_ID varchar(32) DEFAULT NULL," +
                " TOP_UNIT varchar(32) DEFAULT NULL," +
                " CREATE_TIME datetime DEFAULT NULL," +
                " LAST_UPDATE_TIME datetime DEFAULT NULL," +
                " last_updator varchar(32) DEFAULT NULL," +
                " DEADLINE_TIME datetime DEFAULT NULL," +
                " WARNING_TIME datetime DEFAULT NULL," +
                " TIMER_STATUS varchar(1) DEFAULT NULL," +
                " PRIMARY KEY (FLOW_INST_ID)" +
                ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        return "f_flow_instance";
    }

    @Test
    void statsGroupByDateAndEventClaimWorkOnRealMySql() {
        ensureFlowInstanceTable();
        ensureTable("f_flow_event_info",
            "CREATE TABLE f_flow_event_info (" +
                " FLOW_EVENT_ID varchar(32) NOT NULL," +
                " FLOW_INST_ID varchar(32) NOT NULL," +
                " SENDER_USER varchar(32) DEFAULT NULL," +
                " EVENT_NAME varchar(64) NOT NULL," +
                " EVENT_PARAM varchar(2000) DEFAULT NULL," +
                " RECEIVE_TIME datetime DEFAULT NULL," +
                " OPT_TIME datetime DEFAULT NULL," +
                " OPT_STATE varchar(1) NOT NULL," +
                " OPT_RESULT varchar(2000) DEFAULT NULL," +
                " PRIMARY KEY (FLOW_EVENT_ID)" +
                ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        saveInstance("mysql-fi-001", "2025-01-15");
        saveInstance("mysql-fi-002", "2025-01-20");
        saveInstance("mysql-fi-003", "2026-03-01");

        // MySQL 方言：date_format(CREATE_TIME, '%Y') 分组
        WorkflowStatsCondition yearCondition = new WorkflowStatsCondition();
        yearCondition.setQuery(WorkflowQueryCondition.fromMap(null));
        yearCondition.setGroupBy(List.of("createYear"));
        yearCondition.applyTrustTenant(TENANT, null);
        JSONArray yearResult = flowQueryService.statFlowInstances(yearCondition);
        assertEquals(2, yearResult.size(), "按年分组应得 2025/2026 两组");
        String y2025 = groupTotal(yearResult, "2025");
        String y2026 = groupTotal(yearResult, "2026");
        assertTrue(y2025 != null && y2025.endsWith("2"), "2025 应为 2 条，实际 " + y2025);
        assertTrue(y2026 != null && y2026.endsWith("1"), "2026 应为 1 条，实际 " + y2026);

        WorkflowStatsCondition monthCondition = new WorkflowStatsCondition();
        monthCondition.setQuery(WorkflowQueryCondition.fromMap(null));
        monthCondition.setGroupBy(List.of("createMonth"));
        monthCondition.applyTrustTenant(TENANT, null);
        JSONArray monthResult = flowQueryService.statFlowInstances(monthCondition);
        String jan = groupTotal(monthResult, "2025-01");
        assertTrue(jan != null && jan.endsWith("2"), "2025-01 应为 2 条，实际 " + jan);

        // 事件乐观认领 SQL 在 MySQL 上执行（N→P 抢占、二次认领 0、超时复位、再认领）
        FlowEventInfo event = new FlowEventInfo();
        event.setFlowEventId("mysql-claim-evt-001");
        event.setFlowInstId("mysql-fi-001");
        event.setEventName("claimTest");
        flowEventDao.saveNewObject(event);
        assertEquals(1, flowEventDao.claimEvent(event), "首次认领应成功");
        assertEquals(0, flowEventDao.claimEvent(event), "二次认领应返回 0");
        assertEquals(1, flowEventDao.recoverStaleClaims(
                new java.util.Date(System.currentTimeMillis() + 60_000)),
            "认领超时应复位");
        assertEquals(1, flowEventDao.claimEvent(event), "复位后应可重新认领");
    }

    private void saveInstance(String flowInstId, String createDate) {
        FlowInstance inst = new FlowInstance();
        inst.setFlowInstId(flowInstId);
        inst.setFlowCode("FLOW_M");
        inst.setFlowVersion(1);
        inst.setInstState("N");
        inst.setTopUnit(TENANT);
        inst.setCreateTime(java.sql.Timestamp.valueOf(createDate + " 10:00:00"));
        flowInstanceDao.saveNewObject(inst);
    }

    private String groupTotal(JSONArray result, String groupValue) {
        for (int i = 0; i < result.size(); i++) {
            Object year = firstNonNull(result.getJSONObject(i), "CREATE_YEAR", "createYear");
            Object month = firstNonNull(result.getJSONObject(i), "CREATE_MONTH", "createMonth");
            if (groupValue.equals(String.valueOf(year)) || groupValue.equals(String.valueOf(month))) {
                return String.valueOf(result.getJSONObject(i).get("total"));
            }
        }
        return null;
    }

    private Object firstNonNull(com.alibaba.fastjson2.JSONObject obj, String... keys) {
        for (String key : keys) {
            Object value = obj.get(key);
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    @AfterAll
    static void tearDown() {
        // 数据清理在同类 tearDown() 实例方法中执行（AfterAll 为静态，无法注入 jdbcTemplate）
    }

    @org.junit.jupiter.api.AfterEach
    void cleanData() {
        jdbcTemplate.update("delete from f_flow_event_info where FLOW_INST_ID like 'mysql-fi-%'");
        jdbcTemplate.update("delete from f_flow_instance where TOP_UNIT=?", TENANT);
    }
}
