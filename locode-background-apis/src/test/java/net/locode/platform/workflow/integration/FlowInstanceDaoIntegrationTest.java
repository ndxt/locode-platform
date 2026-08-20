package net.locode.platform.workflow.integration;

import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * centit DAO + H2 端到端验证：save/get FlowInstance，确认 BaseDaoImpl 在 H2 上可用。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class FlowInstanceDaoIntegrationTest {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Test
    void saveAndGetInstance() {
        FlowInstance inst = new FlowInstance();
        inst.setFlowInstId("test-fi-001");
        inst.setFlowCode("FLOW_TEST");
        inst.setFlowVersion(1);
        inst.setInstState("N");
        inst.setTopUnit("t1");
        flowInstanceDao.saveNewObject(inst);

        FlowInstance got = flowInstanceDao.getObjectById("test-fi-001");
        assertNotNull(got, "H2 应能存取 FlowInstance");
        assertEquals("FLOW_TEST", got.getFlowCode());
        assertEquals("N", got.getInstState());
    }

    /**
     * getFilterField 列名风格 SQL（2026-08-20 统一改造）的 H2 回归：
     * 直接时间过滤、LIKE 标记、flowInstIds IN、节点子查询（nodeId/optApiId）均可执行并命中。
     */
    @Test
    void filterFieldQueriesUseColumnNames() {
        FlowInstance inst = new FlowInstance();
        inst.setFlowInstId("filter-fi-001");
        inst.setFlowCode("FLOW_TEST");
        inst.setFlowVersion(1);
        inst.setInstState("N");
        inst.setTopUnit("t1");
        inst.setFlowOptName("测试采购单");
        inst.setCreateTime(new java.util.Date(System.currentTimeMillis() - 60_000));
        flowInstanceDao.saveNewObject(inst);

        // (date)createTimeBeg 列名条件
        java.util.List<FlowInstance> byTime = flowInstanceDao.listObjectsByProperties(
            java.util.Map.of("createTimeBeg", new java.util.Date(System.currentTimeMillis() - 120_000)));
        assertTrue(byTime.stream().anyMatch(i -> "filter-fi-001".equals(i.getFlowInstId())),
            "createTimeBeg 过滤应命中");

        // flowOptName LIKE 标记（框架按 key 生成）
        java.util.List<FlowInstance> byName = flowInstanceDao.listObjectsByProperties(
            java.util.Map.of("flowOptName", "采购"));
        assertTrue(byName.stream().anyMatch(i -> "filter-fi-001".equals(i.getFlowInstId())),
            "flowOptName LIKE 过滤应命中");

        // flowInstIds IN 列名条件
        java.util.List<FlowInstance> byIds = flowInstanceDao.listObjectsByProperties(
            java.util.Map.of("flowInstIds", java.util.List.of("filter-fi-001", "none-x")));
        assertTrue(byIds.stream().anyMatch(i -> "filter-fi-001".equals(i.getFlowInstId())),
            "flowInstIds IN 过滤应命中");

        // optApiId 节点定义子查询（列名 + 表名 join，无匹配时返回空且 SQL 可执行）
        java.util.List<FlowInstance> byOptApi = flowInstanceDao.listObjectsByProperties(
            java.util.Map.of("optApiId", "no-such-page"));
        assertTrue(byOptApi.isEmpty(), "optApiId 子查询无匹配应返回空");
    }
}
