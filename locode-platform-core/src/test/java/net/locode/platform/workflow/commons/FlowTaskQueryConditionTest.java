package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 任务查询条件不变式测试：
 * 1. topUnit 不可由调用方注入（applyTrustTenant 强制覆盖、空值拒绝）；
 * 2. 仅白名单内的过滤键被保留，未知键（含潜在 SQL 注入键）被丢弃。
 */
class FlowTaskQueryConditionTest {

    @Test
    void applyTrustTenantOverwritesInjectedTopUnitAndRejectsBlank() {
        Map<String, Object> src = new HashMap<>();
        src.put("topUnit", "evil-tenant"); // 模拟调用方注入
        src.put("userCode", "u1");
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(src);

        condition.applyTrustTenant("trusted-tenant", "app1");
        assertEquals("trusted-tenant", condition.requireTopUnit(), "可信租户必须覆盖注入值");

        Map<String, Object> filter = condition.toFilterMap();
        assertEquals("trusted-tenant", filter.get("topUnit"));
        assertEquals("app1", filter.get("applicationId"));
        assertEquals("u1", filter.get("userCode"));

        FlowTaskQueryCondition blank = FlowTaskQueryCondition.fromMap(new HashMap<>());
        assertThrows(ObjectException.class, () -> blank.applyTrustTenant("  ", null),
            "空租户必须拒绝");
    }

    @Test
    void fromMapDropsUnknownKeysAndKeepsWhitelisted() {
        Map<String, Object> src = new HashMap<>();
        src.put("topUnit", "t1");
        src.put("flowCode", "FLOW_A");
        src.put("nodeCode", "n1");
        src.put("beginTime", "2026-01-01");
        // 未知/潜在危险键
        src.put("password", "secret");
        src.put("orderBy; drop table--", "x");
        src.put("flowState", "N"); // 实例查询的键，任务查询不接受

        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(src);
        condition.requireTopUnit();
        Map<String, Object> filter = condition.toFilterMap();

        assertEquals("t1", filter.get("topUnit"));
        assertEquals("FLOW_A", filter.get("flowCode"));
        assertEquals("n1", filter.get("nodeCode"));
        assertFalse(filter.containsKey("password"), "未知键必须被丢弃");
        assertFalse(filter.containsKey("flowState"), "实例查询键不应进入任务查询");
    }

    @Test
    void requireTopUnitAndToFilterMapRejectMissingTenant() {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(Map.of("flowCode", "FLOW_A"));
        assertThrows(ObjectException.class, condition::requireTopUnit,
            "无租户查询必须拒绝");
        assertThrows(ObjectException.class, condition::toFilterMap,
            "无租户产出过滤 Map 必须拒绝");
    }

    @Test
    void toFilterMapReturnsDefensiveCopy() {
        Map<String, Object> src = new HashMap<>();
        src.put("topUnit", "t1");
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(src);
        Map<String, Object> filter = condition.toFilterMap();

        filter.put("topUnit", "tampered");
        assertEquals("t1", condition.requireTopUnit(),
            "外部修改返回的 Map 不应影响条件对象内部的租户");
    }
}
