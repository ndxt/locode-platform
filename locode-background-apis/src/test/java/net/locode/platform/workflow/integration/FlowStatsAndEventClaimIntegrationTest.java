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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * R5-4/R5-1 的 H2 真实执行验证：
 *
 * <ul>
 *   <li>统计时间分组表达式（createYear/createMonth/createDay）在 H2 方言
 *       （formatdatetime）下端到端正确分组——多方言映射见
 *       {@code FlowInstanceDao.buildDateGroupExpression}；</li>
 *   <li>定时任务事件乐观认领 SQL（claim N→P、recoverStaleClaims P→N）
 *       在真实数据库上可执行且并发语义正确（二次认领返回 0）。</li>
 * </ul>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class FlowStatsAndEventClaimIntegrationTest {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private FlowEventDao flowEventDao;

    @Autowired
    private FlowQueryService flowQueryService;

    private FlowInstance newFlowInstance(String flowInstId, String flowCode, String state, Date createTime) {
        FlowInstance inst = new FlowInstance();
        inst.setFlowInstId(flowInstId);
        inst.setFlowCode(flowCode);
        inst.setFlowVersion(1);
        inst.setInstState(state);
        inst.setTopUnit("t-stats");
        inst.setCreateTime(createTime);
        return inst;
    }

    @Test
    void statsGroupByDateFieldsWorksOnH2Dialect() {
        // 2025 年 1 月两条、2026 年 3 月一条
        flowInstanceDao.saveNewObject(newFlowInstance("stats-fi-001", "FLOW_S", "N",
            java.sql.Date.valueOf("2025-01-15")));
        flowInstanceDao.saveNewObject(newFlowInstance("stats-fi-002", "FLOW_S", "C",
            java.sql.Date.valueOf("2025-01-20")));
        flowInstanceDao.saveNewObject(newFlowInstance("stats-fi-003", "FLOW_S", "N",
            java.sql.Date.valueOf("2026-03-01")));

        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.setQuery(WorkflowQueryCondition.fromMap(null));
        condition.setGroupBy(List.of("createYear"));
        condition.applyTrustTenant("t-stats", null);
        JSONArray result = flowQueryService.statFlowInstances(condition);

        assertEquals(2, result.size(), "按年分组应得 2025/2026 两组");
        String year2015 = findGroupValue(result, "2025");
        String year2016 = findGroupValue(result, "2026");
        assertTrue(year2015 != null && year2015.endsWith("2"), "2025 年应为 2 条，实际 " + year2015);
        assertTrue(year2016 != null && year2016.endsWith("1"), "2026 年应为 1 条，实际 " + year2016);

        // 按月分组同样验证 formatdatetime 的月份格式
        WorkflowStatsCondition monthCondition = new WorkflowStatsCondition();
        monthCondition.setQuery(WorkflowQueryCondition.fromMap(null));
        monthCondition.setGroupBy(List.of("createMonth"));
        monthCondition.applyTrustTenant("t-stats", null);
        JSONArray monthResult = flowQueryService.statFlowInstances(monthCondition);
        assertEquals(2, monthResult.size());
        String jan = findGroupValue(monthResult, "2025-01");
        assertTrue(jan != null && jan.endsWith("2"), "2025-01 应为 2 条，实际 " + jan);
    }

    private String findGroupValue(JSONArray result, String groupValue) {
        for (int i = 0; i < result.size(); i++) {
            // 列别名大小写因数据库/驱动而异（H2 实测返回驼峰），两种都兼容
            String year = String.valueOf(result.getJSONObject(i).get("CREATE_YEAR") != null
                ? result.getJSONObject(i).get("CREATE_YEAR") : result.getJSONObject(i).get("createYear"));
            Object monthObj = result.getJSONObject(i).get("CREATE_MONTH");
            if (monthObj == null) {
                monthObj = result.getJSONObject(i).get("createMonth");
            }
            if (groupValue.equals(year) || groupValue.equals(String.valueOf(monthObj))) {
                return String.valueOf(result.getJSONObject(i).get("total"));
            }
        }
        return null;
    }

    @Test
    void eventClaimAndRecoverWorksOnRealDatabase() {
        FlowEventInfo event = new FlowEventInfo();
        event.setFlowEventId("claim-evt-001");
        event.setFlowInstId("claim-fi-001");
        event.setEventName("claimTest");
        flowEventDao.saveNewObject(event);

        // 首次认领成功（N→P）
        assertEquals(1, flowEventDao.claimEvent(event), "首个实例认领应成功");
        // 第二次认领同一事件（模拟其他实例并发）必须失败
        assertEquals(0, flowEventDao.claimEvent(event), "已被认领的事件二次认领应返回 0");

        // 认领超时恢复（用未来时刻保证 OPT_TIME 全部早于阈值）→ P 复位为 N
        assertEquals(1, flowEventDao.recoverStaleClaims(new Date(System.currentTimeMillis() + 60_000)),
            "认领超时的事件应被复位");
        // 复位后可再次认领
        assertEquals(1, flowEventDao.claimEvent(event), "复位后应可重新认领");
    }
}
