package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 工作流查询条件不变式测试（不变式 1：topUnit 不可由调用方注入；查询字段映射稳定）。
 */
class WorkflowQueryConditionTest {

    @Test
    void applyTrustTenantOverwritesInjectedTopUnitAndRejectsBlank() {
        WorkflowQueryCondition condition = new WorkflowQueryCondition();
        condition.setTopUnit("evil-tenant"); // 模拟调用方注入
        condition.applyTrustTenant("trusted-tenant", "app1");
        assertEquals("trusted-tenant", condition.getTopUnit(), "可信租户必须覆盖注入值");
        assertEquals("app1", condition.getApplicationId());

        WorkflowQueryCondition blank = new WorkflowQueryCondition();
        assertThrows(ObjectException.class, () -> blank.applyTrustTenant("  ", null),
            "空租户必须拒绝");
    }

    @Test
    void fromMapParsesStateNodeListAliasAndTimeFallback() {
        Map<String, Object> src = new HashMap<>();
        src.put("topUnit", "t1");
        src.put("state", "N");
        src.put("nodeNames_in", List.of("n1", "n2")); // _in 别名
        src.put("beginTime", new Date());
        WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(src);

        assertEquals("N", condition.getState());
        assertEquals(List.of("n1", "n2"), condition.getNodeNames());

        Map<String, Object> filter = condition.toFilterMap(WorkflowQueryType.FLOW);
        assertEquals("N", filter.get("instState"), "FLOW 查询 state 映射为 instState");
        assertNotNull(filter.get("createTimeBeg"), "beginTime 应作为 createTimeBeg 兜底");
        assertEquals("t1", filter.get("topUnit"));
    }

    @Test
    void toFilterMapMapsStatePerQueryTypeAndRequiresTopUnit() {
        WorkflowQueryCondition condition = new WorkflowQueryCondition();
        condition.setTopUnit("t1");
        condition.setState("P");

        Map<String, Object> flowFilter = condition.toFilterMap(WorkflowQueryType.FLOW);
        assertEquals("P", flowFilter.get("instState"));

        Map<String, Object> nodeFilter = condition.toFilterMap(WorkflowQueryType.NODE);
        assertEquals("P", nodeFilter.get("nodeState"), "NODE 查询 state 映射为 nodeState");

        WorkflowQueryCondition noTenant = new WorkflowQueryCondition();
        noTenant.setState("N");
        assertThrows(ObjectException.class, () -> noTenant.toFilterMap(WorkflowQueryType.FLOW),
            "无租户查询必须拒绝");
    }
}
