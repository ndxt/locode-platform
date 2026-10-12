package net.locode.platform.workflow.integration;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.dao.UserTaskListDao;
import net.locode.platform.workflow.dto.UserTask;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

/**
 * UserTaskListDao 5 个 list 方法在 H2（MODE=MySQL）上的端到端查询测试。
 *
 * <p>本测试是 Phase 4 项1（UserTaskListDao 重构）的安全网：在重构前先验证 5 个方法的
 * 投影列映射与关键 where 过滤行为，重构后同样的断言必须保持通过。</p>
 *
 * <p>覆盖语义不变式：
 * <ul>
 *   <li>投影列 → UserTask 字段映射（尤其 Grantor 方法 3 个差异列 USER_CODE/AUTH_DESC/GRANTOR）</li>
 *   <li>各方法的核心 where 过滤（userCode/grantor/dynamic unit+role/unitCode/completed last_updator）</li>
 *   <li>{@code listUserCompletedTask} 走 H2 default 分支（{@code V_FLOW_INST_STATE} 视图 fallback）</li>
 * </ul>
 * </p>
 */
class UserTaskListDaoIntegrationTest {

    private static final String TOP_UNIT = "tu1";
    private static final String APPLICATION_ID = "app1";
    private static final String MODULE_ID = "mod1";
    private static final String FLOW_CODE = "FC1";
    private static final int FLOW_VERSION = 1;

    private UserTaskListDao userTaskListDao;

    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        DriverManagerDataSource database = new DriverManagerDataSource(
            "jdbc:h2:mem:user_task_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(new ClassPathResource("schema.sql")).execute(database);
        userTaskListDao = new UserTaskListDao();
        userTaskListDao.setDataSource(database);
        jdbcTemplate = new JdbcTemplate(database);
        seed();
    }

    @AfterEach
    void closeDatabase() {
        if (jdbcTemplate != null) jdbcTemplate.execute("shutdown");
    }

    private void seed() {
        // 流程定义（listUserCompletedTask 的 join 需要）
        jdbcTemplate.update("insert into f_flow_define (FLOW_CODE, flow_version, FLOW_NAME, APPLICATION_ID, MODULE_ID, TOP_UNIT) "
            + "values (?, ?, ?, ?, ?, ?)", FLOW_CODE, FLOW_VERSION, "测试流程", APPLICATION_ID, MODULE_ID, TOP_UNIT);

        // 流程实例：fi1/fi2 进行中(N)，fi3 已结束(F)
        insertInstance("fi1", "N", "creator1", "申请A", "tagA", "2026-07-01 09:00:00");
        insertInstance("fi2", "N", "creator2", "申请B", "tagB", "2026-07-02 09:00:00");
        insertInstance("fi3", "F", "creator1", "申请C", "tagC", "2026-06-01 09:00:00");

        // 节点定义
        jdbcTemplate.update("insert into f_flow_node_info (NODE_ID, FLOW_CODE, flow_version, NODE_CODE, NODE_NAME, "
            + "STAGE_CODE, NODE_TYPE, MODULE_ID, OPT_CODE, Time_Limit, ROLE_TYPE) "
            + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            "ni1", FLOW_CODE, FLOW_VERSION, "NA", "节点A", "S1", "L", MODULE_ID, "optA", "24", "R1");
        jdbcTemplate.update("insert into f_flow_node_info (NODE_ID, FLOW_CODE, flow_version, NODE_CODE, NODE_NAME, "
            + "STAGE_CODE, MODULE_ID, OPT_CODE) values (?, ?, ?, ?, ?, ?, ?, ?)",
            "ni2", FLOW_CODE, FLOW_VERSION, "NB", "节点B", "S2", MODULE_ID, "optB");

        // 节点实例
        insertNodeInstance("ninst1", "fi1", "ni1", "N", "S", "uStatic1", "unit1", "role1", "R1", null, "2026-07-10 10:00:00");
        insertNodeInstance("ninst2", "fi2", "ni1", "N", "S", "uStatic2", "unit2", "role1", null, null, "2026-07-11 10:00:00");
        // 委托：user_code = 委托人 grantor1（join 条件 g.GRANTOR = b.user_code）
        insertNodeInstance("ninst3", "fi1", "ni2", "N", null, "grantor1", "unitG", "role1", null, null, "2026-07-12 10:00:00");
        // 动态分配：task_assigned=D，按 unit+role 匹配
        insertNodeInstance("ninst4", "fi2", "ni2", "N", "D", null, "unitDyn", "roleDyn", null, null, "2026-07-13 10:00:00");
        // 单位任务候选
        insertNodeInstance("ninst5", "fi1", "ni1", "N", null, "uUnit", "unit1", null, null, null, "2026-07-14 10:00:00");
        // 已办：node_state=C，last_updator=uComplete，属已结实例 fi3
        insertNodeInstance("ninst6", "fi3", "ni1", "C", null, "uComplete", null, null, null, "uComplete", "2026-06-05 10:00:00");

        // 委托关系：MODULE_ID 分支匹配（fi1.MODULE_ID = mod1）
        jdbcTemplate.update("insert into f_role_relegate (RELEGATE_ID, GRANTOR, GRANTEE, RELEGATE_STATUS, RELEGATE_TIME, "
            + "EXPIRE_TIME, MODULE_ID, TOP_UNIT) values (?, ?, ?, ?, ?, ?, ?, ?)",
            "rel1", "grantor1", "grantee1", "T", "2020-01-01 00:00:00", null, MODULE_ID, TOP_UNIT);
    }

    private void insertInstance(String flowInstId, String instState, String creator,
                                String flowOptName, String flowOptTag, String createTime) {
        jdbcTemplate.update("insert into f_flow_instance (FLOW_INST_ID, flow_version, FLOW_CODE, INST_STATE, USER_CODE, "
            + "APPLICATION_ID, MODULE_ID, TOP_UNIT, FLOW_Opt_Name, FLOW_Opt_Tag, CREATE_TIME) "
            + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            flowInstId, FLOW_VERSION, FLOW_CODE, instState, creator, APPLICATION_ID, MODULE_ID, TOP_UNIT,
            flowOptName, flowOptTag, createTime);
    }

    private void insertNodeInstance(String nodeInstId, String flowInstId, String nodeId, String nodeState,
                                    String taskAssigned, String userCode, String unitCode, String roleCode,
                                    String roleType, String lastUpdator, String createTime) {
        jdbcTemplate.update("insert into f_flow_node_instance (NODE_INST_ID, FLOW_INST_ID, NODE_ID, NODE_STATE, "
            + "TASK_ASSIGNED, USER_CODE, UNIT_CODE, ROLE_CODE, ROLE_TYPE, last_updator, CREATE_TIME) "
            + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            nodeInstId, flowInstId, nodeId, nodeState, taskAssigned, userCode, unitCode, roleCode, roleType,
            lastUpdator, createTime);
    }

    private static UserTask find(Collection<UserTask> tasks, String nodeInstId) {
        return tasks.stream().filter(t -> nodeInstId.equals(t.getNodeInstId())).findFirst().orElse(null);
    }

    private static Set<String> nodeInstIds(List<UserTask> tasks) {
        return tasks.stream().map(UserTask::getNodeInstId).collect(Collectors.toSet());
    }

    private static Map<String, Object> personalTaskFilter(String userCode) {
        Map<String, Object> filter = new HashMap<>();
        filter.put("userCode", userCode);
        filter.put("topUnit", TOP_UNIT);
        filter.put("applicationId", APPLICATION_ID);
        return filter;
    }

    private static UserUnit membership(String userCode, String unitCode, String station) {
        UserUnit userUnit = new UserUnit();
        userUnit.setUserCode(userCode);
        userUnit.setTopUnit(TOP_UNIT);
        userUnit.setUnitCode(unitCode);
        userUnit.setUserStation(station);
        return userUnit;
    }

    // ---- listUserStaticTask：投影 + userCode 过滤 ----

    @Test
    void listUserStaticTask_returnsAssignedStaticTasksWithFullProjection() {
        List<UserTask> tasks = userTaskListDao.listUserStaticTask(java.util.Collections.emptyMap(), null);

        // 进行中实例 fi1/fi2 上、task_assigned=S 的静态任务：ninst1、ninst2（fi3 已结排除）
        assertEquals(Set.of("ninst1", "ninst2"), nodeInstIds(tasks));

        UserTask t1 = find(tasks, "ninst1");
        assertNotNull(t1);
        assertEquals("fi1", t1.getFlowInstId());
        assertEquals(FLOW_CODE, t1.getFlowCode());
        assertEquals(String.valueOf(FLOW_VERSION), t1.getFlowVersion());
        assertEquals("申请A", t1.getFlowOptName());
        assertEquals("tagA", t1.getFlowOptTag());
        assertEquals("uStatic1", t1.getUserCode());
        assertEquals("引擎分配", t1.getAuthDesc());
        assertEquals("NA", t1.getNodeCode());
        assertEquals("节点A", t1.getNodeName());
        assertEquals("S1", t1.getStageCode());
        assertEquals("unit1", t1.getUnitCode());
        assertEquals("role1", t1.getRoleCode());
        assertEquals("creator1", t1.getCreatorCode());
        assertEquals("24", t1.getPromiseTime());
        assertEquals("N", t1.getInstState());
    }

    @Test
    void listUserStaticTask_userCodeFilterNarrowsResults() {
        List<UserTask> tasks = userTaskListDao.listUserStaticTask(
            java.util.Collections.singletonMap("userCode", "uStatic2"), null);

        assertEquals(Set.of("ninst2"), nodeInstIds(tasks));
        assertEquals("uStatic2", tasks.get(0).getUserCode());
    }

    // ---- listUserGrantorTask：3 个差异列 USER_CODE(g.GRANTEE)/AUTH_DESC/GRANTOR(g.GRANTOR) ----

    @Test
    void listUserGrantorTask_mapsGranteeAsUserCodeAndDelegationColumns() {
        List<UserTask> tasks = userTaskListDao.listUserGrantorTask(java.util.Collections.emptyMap(), null);

        assertEquals(Set.of("ninst3"), nodeInstIds(tasks));
        UserTask t = tasks.get(0);
        assertEquals("fi1", t.getFlowInstId());
        // 关键差异列：USER_CODE 来自 g.GRANTEE，AUTH_DESC='权限委托'，GRANTOR 来自 g.GRANTOR
        assertEquals("grantee1", t.getUserCode());
        assertEquals("权限委托", t.getAuthDesc());
        assertEquals("grantor1", t.getGrantor());
        assertEquals("creator1", t.getCreatorCode());
        assertEquals("NB", t.getNodeCode());
    }

    @Test
    void listUserGrantorTask_grantorFilterNarrowsResults() {
        // grantee 视角过滤
        List<UserTask> byGrantee = userTaskListDao.listUserGrantorTask(
            java.util.Collections.singletonMap("userCode", "grantee1"), null);
        assertEquals(Set.of("ninst3"), nodeInstIds(byGrantee));

        List<UserTask> byOtherUser = userTaskListDao.listUserGrantorTask(
            personalTaskFilter("other-user"), null);
        assertTrue(byOtherUser == null || byOtherUser.isEmpty());

        // 不存在的 grantor 过滤
        List<UserTask> none = userTaskListDao.listUserGrantorTask(
            java.util.Collections.singletonMap("grantor", "nobody"), null);
        assertTrue(none == null || none.isEmpty());
    }

    // ---- listUserDynamicTask：task_assigned=D + 动态 unit/role 匹配 ----

    @Test
    void listUserDynamicTask_matchesByUnitAndStation() {
        UserUnit uu = membership("dynamic-user", "unitDyn", "roleDyn");

        List<UserTask> tasks = userTaskListDao.listUserDynamicTask(
            List.of(uu), personalTaskFilter("dynamic-user"), null);

        assertEquals(Set.of("ninst4"), nodeInstIds(tasks));
        UserTask t = tasks.get(0);
        assertEquals("fi2", t.getFlowInstId());
        assertEquals("引擎分配", t.getAuthDesc());
        assertEquals("unitDyn", t.getUnitCode());
        assertEquals("roleDyn", t.getRoleCode());
        assertEquals("dynamic-user", t.getUserCode());
        assertNull(jdbcTemplate.queryForObject(
            "select USER_CODE from f_flow_node_instance where NODE_INST_ID = 'ninst4'", String.class));
    }

    @Test
    void listUserDynamicTask_returnsEmptyWhenStationMismatch() {
        UserUnit uu = membership("other-user", "unitDyn", "nonexistent-station");

        List<UserTask> tasks = userTaskListDao.listUserDynamicTask(
            List.of(uu), personalTaskFilter("other-user"), null);
        assertTrue(tasks == null || tasks.isEmpty());
    }

    @Test
    void listUserDynamicTask_returnsEmptyWithoutMembershipOrMatchingUnit() {
        Map<String, Object> filter = personalTaskFilter("other-user");
        assertTrue(userTaskListDao.listUserDynamicTask(List.of(), filter, null).isEmpty());
        assertTrue(userTaskListDao.listUserDynamicTask(
            List.of(membership("other-user", "other-unit", "roleDyn")), filter, null).isEmpty());
    }

    @Test
    void listUserDynamicTask_requiresAQueryUserAndRetainsApplicationAndTenantScope() {
        UserUnit uu = membership("dynamic-user", "unitDyn", "roleDyn");
        assertTrue(userTaskListDao.listUserDynamicTask(List.of(uu), Map.of(), null).isEmpty());
        assertTrue(userTaskListDao.listUserAllTask(List.of(uu), Map.of(), null).isEmpty());

        insertInstance("other-app-flow", "N", "creator2", "Other application", "other", "2026-07-02 09:00:00");
        jdbcTemplate.update("update f_flow_instance set APPLICATION_ID = 'other-app' where FLOW_INST_ID = 'other-app-flow'");
        insertNodeInstance("other-app-task", "other-app-flow", "ni2", "N", "D", null,
            "unitDyn", "roleDyn", null, null, "2026-07-13 10:00:00");
        insertInstance("other-tenant-flow", "N", "creator2", "Other tenant", "other", "2026-07-02 09:00:00");
        jdbcTemplate.update("update f_flow_instance set TOP_UNIT = 'other-tenant' where FLOW_INST_ID = 'other-tenant-flow'");
        insertNodeInstance("other-tenant-task", "other-tenant-flow", "ni2", "N", "D", null,
            "unitDyn", "roleDyn", null, null, "2026-07-13 10:00:00");

        List<UserTask> tasks = userTaskListDao.listUserDynamicTask(
            List.of(uu), personalTaskFilter("dynamic-user"), null);
        assertEquals(Set.of("ninst4"), nodeInstIds(tasks));
        assertEquals("dynamic-user", tasks.get(0).getUserCode());
    }

    @Test
    void listUserDynamicTask_matchesOneOfMultipleMembershipsAndAllowsUnboundUnit() {
        insertNodeInstance("global-dynamic-task", "fi2", "ni2", "N", "D", null,
            null, "roleDyn", null, null, "2026-07-13 11:00:00");
        List<UserUnit> userUnits = List.of(
            membership("dynamic-user", "other-unit", "other-station"),
            membership("dynamic-user", "unitDyn", "roleDyn"));

        List<UserTask> tasks = userTaskListDao.listUserDynamicTask(
            userUnits, personalTaskFilter("dynamic-user"), null);
        assertEquals(Set.of("ninst4", "global-dynamic-task"), nodeInstIds(tasks));
        assertTrue(tasks.stream().allMatch(task -> "dynamic-user".equals(task.getUserCode())));
    }

    // ---- listUnitTask：unitCode(splitforin) 过滤 ----

    @Test
    void listUnitTask_filtersByUnitCodes() {
        List<UserTask> tasks = userTaskListDao.listUnitTask(
            java.util.Collections.singletonMap("unitCode", java.util.List.of("unit1")), null);

        // unit1 上、node_state=N、inst_state=N：ninst1、ninst5
        assertEquals(Set.of("ninst1", "ninst5"), nodeInstIds(tasks));
        UserTask t5 = find(tasks, "ninst5");
        assertNotNull(t5);
        assertEquals("fi1", t5.getFlowInstId());
        assertEquals("unit1", t5.getUnitCode());
    }

    // ---- listUserStaticAndGrantorTask：static union all grantor，验证 union 胶水消费重构后常量 ----

    @Test
    void listUserStaticAndGrantorTask_unionsStaticAndGrantorTasks() {
        List<UserTask> tasks = userTaskListDao.listUserStaticAndGrantorTask(
            java.util.Collections.emptyMap(), new PageDesc());

        // static: ninst1、ninst2；grantor: ninst3（today 由方法内部注入）
        assertEquals(Set.of("ninst1", "ninst2", "ninst3"), nodeInstIds(tasks));
        // 确认两类来源的 AUTH_DESC 差异列都正确
        assertEquals("引擎分配", find(tasks, "ninst1").getAuthDesc());
        assertEquals("权限委托", find(tasks, "ninst3").getAuthDesc());
    }

    // ---- listUserAllTask：static union all grantor union all dynamic ----

    @Test
    void listUserAllTask_unionsStaticGrantorAndDynamic() {
        UserUnit uu = membership("grantee1", "unitDyn", "roleDyn");
        jdbcTemplate.update("update f_flow_node_instance set USER_CODE = 'grantee1' where NODE_INST_ID = 'ninst1'");
        Map<String, Object> filter = personalTaskFilter("grantee1");
        // 查询参数不能覆盖由可信用户机构列表派生的岗位匹配。
        filter.put("userUnitCode0", "unit2");
        filter.put("userStation0", "role1");
        PageDesc page = new PageDesc();

        List<UserTask> tasks = userTaskListDao.listUserAllTask(
            List.of(uu), filter, page);

        assertEquals(Set.of("ninst1", "ninst3", "ninst4"), nodeInstIds(tasks));
        assertTrue(tasks.stream().allMatch(task -> "grantee1".equals(task.getUserCode())));
        assertEquals("grantor1", find(tasks, "ninst3").getGrantor());
        assertEquals("权限委托", find(tasks, "ninst3").getAuthDesc());
        assertEquals(3, page.getTotalRows());
    }

    @Test
    void listUserAllTask_withoutMembershipCannotSeeOtherUsersOrDynamicTasks() {
        List<UserTask> tasks = userTaskListDao.listUserAllTask(
            List.of(), personalTaskFilter("uStatic2"), new PageDesc());
        assertEquals(Set.of("ninst2"), nodeInstIds(tasks));
        assertEquals("uStatic2", tasks.get(0).getUserCode());
    }

    @Test
    void listUserAllTask_doesNotReturnExpiredDelegation() {
        jdbcTemplate.update("update f_role_relegate set EXPIRE_TIME = '2020-01-02 00:00:00' where RELEGATE_ID = 'rel1'");
        List<UserTask> tasks = userTaskListDao.listUserAllTask(
            List.of(membership("grantee1", "unitDyn", "roleDyn")),
            personalTaskFilter("grantee1"), new PageDesc());
        assertEquals(Set.of("ninst4"), nodeInstIds(tasks));
        assertEquals("grantee1", tasks.get(0).getUserCode());
    }

    // ---- listUserCompletedTask：default 分支走 V_FLOW_INST_STATE 视图 ----

    @Test
    void listUserCompletedTask_returnsFinishedInstancesViaView() {
        List<UserTask> tasks = userTaskListDao.listUserCompletedTask(
            java.util.Collections.singletonMap("userCode", "uComplete"), null);

        assertNotNull(tasks);
        assertEquals(1, tasks.size());
        UserTask t = tasks.get(0);
        assertEquals("fi3", t.getFlowInstId());
        assertEquals(FLOW_CODE, t.getFlowCode());
        assertEquals("申请C", t.getFlowOptName());
        // 已办查询投影：USER_CODE 取实例发起人
        assertEquals("creator1", t.getUserCode());
        assertEquals("creator1", t.getCreatorCode());
        // node_name 来自 V_FLOW_INST_STATE 视图（ni1=节点A）
        assertEquals("节点A", t.getNodeName());
    }
}
