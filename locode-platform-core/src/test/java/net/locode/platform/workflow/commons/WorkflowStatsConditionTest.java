package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * 工作流统计条件不变式测试（分组白名单 + 租户派生）。
 */
class WorkflowStatsConditionTest {

    @Test
    void normalizedGroupByDedupesKeepsOrderAndEnforcesWhitelist() {
        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.setGroupBy(List.of("state", "flowCode", "state"));
        assertEquals(List.of("state", "flowCode"),
            condition.normalizedGroupBy(WorkflowQueryType.FLOW), "去重并保留首次顺序");

        // nodeCode 不在 FLOW 白名单
        condition.setGroupBy(List.of("nodeCode"));
        assertThrows(ObjectException.class,
            () -> condition.normalizedGroupBy(WorkflowQueryType.FLOW),
            "FLOW 分组不允许 nodeCode");

        // nodeCode 在 NODE 白名单
        assertEquals(List.of("nodeCode"),
            condition.normalizedGroupBy(WorkflowQueryType.NODE));
    }

    @Test
    void applyTrustTenantDelegatesToInnerQuery() {
        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.applyTrustTenant("t1", "app1");
        assertEquals("t1", condition.getQuery().getTopUnit());
        assertEquals("app1", condition.getQuery().getApplicationId());
    }
}
