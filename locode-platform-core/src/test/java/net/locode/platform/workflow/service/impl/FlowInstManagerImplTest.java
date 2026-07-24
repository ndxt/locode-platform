package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.FlowEventDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowOrganizeDao;
import net.locode.platform.workflow.dao.FlowStageDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.FlowWarningDao;
import net.locode.platform.workflow.dao.FlowWorkTeamDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * FlowInstManagerImpl 不变式测试：聚焦删除依赖清理与查询行为。
 *
 * <p>覆盖不变式：</p>
 * <ul>
 *   <li>不变式 6 - 删除流程实例时必须先清理所有关联数据（flowEvent/flowWarning/flowVariable/
 *       flowOrganize/flowWorkTeam/flowStage + nodeInstance），再删除实例本身，避免孤儿数据。</li>
 *   <li>不变式 7 - 查询/统计接口在 DAO 返回 null 时必须返回空 JSONArray，不得返回 null。</li>
 *   <li>查询条件 ({@link WorkflowQueryCondition}/{@link WorkflowStatsCondition}) 经
 *       toFilterMap/normalizedGroupBy 透传至 DAO，结果原样返回。</li>
 * </ul>
 */
@ExtendWith(MockitoExtension.class)
class FlowInstManagerImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;
    @Mock
    private FlowEventDao flowEventDao;
    @Mock
    private FlowWarningDao flowWarningDao;
    @Mock
    private FlowVariableDao flowVariableDao;
    @Mock
    private FlowOrganizeDao flowOrganizeDao;
    @Mock
    private FlowWorkTeamDao flowWorkTeamDao;
    @Mock
    private FlowStageDao flowStageDao;

    private FlowInstManagerImpl manager;

    @BeforeEach
    void setUp() {
        manager = new FlowInstManagerImpl();
        ReflectionTestUtils.setField(manager, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(manager, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(manager, "flowEventDao", flowEventDao);
        ReflectionTestUtils.setField(manager, "flowWarningDao", flowWarningDao);
        ReflectionTestUtils.setField(manager, "flowVariableDao", flowVariableDao);
        ReflectionTestUtils.setField(manager, "flowOrganizeDao", flowOrganizeDao);
        ReflectionTestUtils.setField(manager, "flowWorkTeamDao", flowWorkTeamDao);
        ReflectionTestUtils.setField(manager, "flowStageDao", flowStageDao);
    }

    // ========================= 删除不变式 =========================

    /**
     * 不变式 6：deleteFlowInstById 必须先删除所有关联表数据，再删除节点实例和流程实例本身。
     */
    @Test
    void deleteFlowInstById_cleanupDeletesAllRelatedAssociationsBeforeInstanceItself() {
        FlowInstance flowInstance = new FlowInstance();
        flowInstance.setFlowInstId("fi-001");
        when(flowInstanceDao.getObjectByProperties(anyMap())).thenReturn(flowInstance);

        boolean result = manager.deleteFlowInstById("fi-001", "u-001");

        assertTrue(result);

        // 关联数据先于实例删除：用 InOrder 锁定"依赖先于实例"的顺序
        InOrder inOrder = inOrder(flowEventDao, flowWarningDao, flowVariableDao,
            flowOrganizeDao, flowWorkTeamDao, flowStageDao,
            nodeInstanceDao, flowInstanceDao);
        ArgumentCaptor<Map<String, Object>> filterCaptor = ArgumentCaptor.forClass(Map.class);
        inOrder.verify(flowEventDao).deleteObjectsByProperties(filterCaptor.capture());
        inOrder.verify(flowWarningDao).deleteObjectsByProperties(anyMap());
        inOrder.verify(flowVariableDao).deleteObjectsByProperties(anyMap());
        inOrder.verify(flowOrganizeDao).deleteObjectsByProperties(anyMap());
        inOrder.verify(flowWorkTeamDao).deleteObjectsByProperties(anyMap());
        inOrder.verify(flowStageDao).deleteObjectsByProperties(anyMap());
        inOrder.verify(nodeInstanceDao).deleteObjectsByProperties(anyMap());
        inOrder.verify(flowInstanceDao).deleteObjectById("fi-001");

        // 关联数据过滤器以 flowInstId 为唯一键
        Map<String, Object> deletedFilter = filterCaptor.getValue();
        assertEquals("fi-001", deletedFilter.get("flowInstId"));
        assertEquals(1, deletedFilter.size());
    }

    @Test
    void deleteFlowInstById_skipsCleanup_whenFlowInstanceMissing() {
        when(flowInstanceDao.getObjectByProperties(anyMap())).thenReturn(null);

        boolean result = manager.deleteFlowInstById("fi-missing", "u-001");

        assertFalse(result);
        verifyCleanupNeverCalled();
        verify(flowInstanceDao, never()).deleteObjectById(anyString());
    }

    @Test
    void deleteFlowInstById_returnsFalse_whenArgumentsAreBlank() {
        assertFalse(manager.deleteFlowInstById(null, "u-001"));
        assertFalse(manager.deleteFlowInstById("  ", "u-001"));
        assertFalse(manager.deleteFlowInstById("fi-001", null));
        assertFalse(manager.deleteFlowInstById("fi-001", ""));

        verifyNoInteractions(flowInstanceDao);
        verifyCleanupNeverCalled();
    }

    @Test
    void deleteFlowInstByIds_cleansUpEveryInstance() {
        manager.deleteFlowInstByIds(List.of("fi-1", "fi-2", "fi-3"));

        // 每个实例都触发完整的 cleanupFlowInstance（7 张关联表 + 实例本身）
        verify(flowEventDao, times(3)).deleteObjectsByProperties(anyMap());
        verify(flowWarningDao, times(3)).deleteObjectsByProperties(anyMap());
        verify(flowVariableDao, times(3)).deleteObjectsByProperties(anyMap());
        verify(flowOrganizeDao, times(3)).deleteObjectsByProperties(anyMap());
        verify(flowWorkTeamDao, times(3)).deleteObjectsByProperties(anyMap());
        verify(flowStageDao, times(3)).deleteObjectsByProperties(anyMap());
        verify(nodeInstanceDao, times(3)).deleteObjectsByProperties(anyMap());

        verify(flowInstanceDao).deleteObjectById("fi-1");
        verify(flowInstanceDao).deleteObjectById("fi-2");
        verify(flowInstanceDao).deleteObjectById("fi-3");
    }

    // ========================= 查询不变式 =========================

    /**
     * 不变式 7：DAO 返回 null 时不得透传 null，必须返回空 JSONArray。
     */
    @Test
    void listFlowInstance_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(flowInstanceDao.listObjectsByPropertiesAsJson(anyMap(), any(PageDesc.class)))
            .thenReturn(null);

        JSONArray result = manager.listFlowInstance(flowQueryCondition(), new PageDesc(1, 20));

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void listFlowInstance_passesFilterMapAndPageDesc_andReturnsDaoResult() {
        WorkflowQueryCondition condition = flowQueryCondition();
        condition.setFlowCode("flow-a");
        PageDesc pageDesc = new PageDesc(2, 20);
        JSONArray daoResult = new JSONArray();
        daoResult.add("stub-row");
        when(flowInstanceDao.listObjectsByPropertiesAsJson(anyMap(), eq(pageDesc)))
            .thenReturn(daoResult);

        JSONArray result = manager.listFlowInstance(condition, pageDesc);

        assertSame(daoResult, result);
        ArgumentCaptor<Map<String, Object>> filterCaptor = ArgumentCaptor.forClass(Map.class);
        verify(flowInstanceDao).listObjectsByPropertiesAsJson(filterCaptor.capture(), eq(pageDesc));
        // toFilterMap 透传：condition 字段进入 DAO 过滤器；FLOW 查询类型将 state 映射为 instState
        assertEquals("tenant-a", filterCaptor.getValue().get("topUnit"));
        assertEquals("flow-a", filterCaptor.getValue().get("flowCode"));
        assertEquals("N", filterCaptor.getValue().get("instState"));
    }

    // ========================= 统计透传 =========================

    @Test
    void statFlowInstances_passesFilterAndGroupBy_andReturnsDaoResult() {
        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.setQuery(flowQueryCondition());
        // 故意重复，验证 normalizedGroupBy 去重
        condition.setGroupBy(List.of("flowCode", "state", "flowCode"));
        JSONArray daoResult = new JSONArray();
        daoResult.add("stub-row");
        when(flowInstanceDao.statFlowInstances(anyMap(), anyList())).thenReturn(daoResult);

        JSONArray result = manager.statFlowInstances(condition);

        assertSame(daoResult, result);
        ArgumentCaptor<Map<String, Object>> filterCaptor = ArgumentCaptor.forClass(Map.class);
        ArgumentCaptor<List<String>> groupByCaptor = ArgumentCaptor.forClass(List.class);
        verify(flowInstanceDao).statFlowInstances(filterCaptor.capture(), groupByCaptor.capture());
        assertEquals("tenant-a", filterCaptor.getValue().get("topUnit"));
        // normalizedGroupBy 保持首次出现顺序并去重
        assertEquals(List.of("flowCode", "state"), groupByCaptor.getValue());
    }

    @Test
    void statFlowInstances_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(flowInstanceDao.statFlowInstances(anyMap(), anyList())).thenReturn(null);

        JSONArray result = manager.statFlowInstances(statsCondition());

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    // ========================= 节点查询/统计附加覆盖（同一不变式 7） =========================

    @Test
    void listFlowNodeInstances_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(nodeInstanceDao.listNodeInstances(anyMap(), any(PageDesc.class))).thenReturn(null);

        JSONArray result = manager.listFlowNodeInstances(flowQueryCondition(), new PageDesc(1, 20));

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void statFlowNodeInstances_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(nodeInstanceDao.statNodeInstances(anyMap(), anyList())).thenReturn(null);

        JSONArray result = manager.statFlowNodeInstances(statsCondition());

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    // ========================= helpers =========================

    private void verifyCleanupNeverCalled() {
        verify(flowEventDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowWarningDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowVariableDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowOrganizeDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowWorkTeamDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowStageDao, never()).deleteObjectsByProperties(anyMap());
        verify(nodeInstanceDao, never()).deleteObjectsByProperties(anyMap());
    }

    /** 构造一个合法的流程查询条件：applyTrustTenant 后 toFilterMap 不会抛异常。 */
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
