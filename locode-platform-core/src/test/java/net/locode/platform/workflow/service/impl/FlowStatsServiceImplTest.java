package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * FlowStatsService 不变式测试：分组白名单去重 + 过滤条件透传 + DAO 返回 null 时归一为空数组（不变式 6/7）。
 */
@ExtendWith(MockitoExtension.class)
class FlowStatsServiceImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;

    private FlowQueryServiceImpl statsService;

    @BeforeEach
    void setUp() {
        statsService = new FlowQueryServiceImpl();
        ReflectionTestUtils.setField(statsService, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(statsService, "nodeInstanceDao", nodeInstanceDao);
    }

    @Test
    void statFlowInstances_passesFilterAndGroupBy_andReturnsDaoResult() {
        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.setQuery(flowQueryCondition());
        // 故意重复，验证 normalizedGroupBy 去重并保序
        condition.setGroupBy(List.of("flowCode", "state", "flowCode"));
        JSONArray daoResult = new JSONArray();
        daoResult.add("stub-row");
        when(flowInstanceDao.statFlowInstances(anyMap(), anyList())).thenReturn(daoResult);

        JSONArray result = statsService.statFlowInstances(condition);

        assertSame(daoResult, result);
        ArgumentCaptor<Map<String, Object>> filterCaptor = ArgumentCaptor.forClass(Map.class);
        ArgumentCaptor<List<String>> groupByCaptor = ArgumentCaptor.forClass(List.class);
        verify(flowInstanceDao).statFlowInstances(filterCaptor.capture(), groupByCaptor.capture());
        assertEquals("tenant-a", filterCaptor.getValue().get("topUnit"));
        assertEquals(List.of("flowCode", "state"), groupByCaptor.getValue());
    }

    @Test
    void statFlowInstances_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(flowInstanceDao.statFlowInstances(anyMap(), anyList())).thenReturn(null);

        JSONArray result = statsService.statFlowInstances(statsCondition());

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void statFlowNodeInstances_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(nodeInstanceDao.statNodeInstances(anyMap(), anyList())).thenReturn(null);

        JSONArray result = statsService.statFlowNodeInstances(statsCondition());

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    private static WorkflowQueryCondition flowQueryCondition() {
        WorkflowQueryCondition condition = new WorkflowQueryCondition();
        condition.applyTrustTenant("tenant-a", "app-a");
        condition.setState("N");
        return condition;
    }

    private static WorkflowStatsCondition statsCondition() {
        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.setQuery(flowQueryCondition());
        condition.setGroupBy(List.of("flowCode"));
        return condition;
    }
}
