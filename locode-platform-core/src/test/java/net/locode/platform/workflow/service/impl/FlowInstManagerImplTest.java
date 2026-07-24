package net.locode.platform.workflow.service.impl;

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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * FlowInstManagerImpl 不变式测试：聚焦删除依赖清理（不变式 6）。
 *
 * <p>查询/统计逻辑已拆分到 {@link FlowQueryServiceImpl} / {@link FlowStatsServiceImpl}，
 * 对应测试见各自测试类；本类只保留 FlowInstManagerImpl 自身仍承担的删除职责。</p>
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

    private void verifyCleanupNeverCalled() {
        verify(flowEventDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowWarningDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowVariableDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowOrganizeDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowWorkTeamDao, never()).deleteObjectsByProperties(anyMap());
        verify(flowStageDao, never()).deleteObjectsByProperties(anyMap());
        verify(nodeInstanceDao, never()).deleteObjectsByProperties(anyMap());
    }
}
