package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowInstanceCleanupService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * FlowInstanceMaintenanceServiceImpl 不变式测试：deleteFlowInstById/deleteFlowInstByIds 的参数校验 + 删除委派。
 *
 * <p>Phase 4 项3 把 cleanup（依赖先于实例删除）抽到 {@link FlowInstanceCleanupService}，
 * 本类验证：参数校验、流程不存在时跳过、存在时委派 cleanup、批量逐项委派。
 * 原"各 DAO 删除顺序"不变式随实现迁到 CleanupService。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowInstManagerImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private FlowInstanceCleanupService flowInstanceCleanupService;

    private FlowInstanceMaintenanceServiceImpl manager;

    @BeforeEach
    void setUp() {
        manager = new FlowInstanceMaintenanceServiceImpl();
        ReflectionTestUtils.setField(manager, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(manager, "flowInstanceCleanupService", flowInstanceCleanupService);
    }

    @Test
    void deleteFlowInstById_delegatesCleanup_whenFlowInstanceExists() {
        FlowInstance flowInstance = new FlowInstance();
        flowInstance.setFlowInstId("fi-001");
        when(flowInstanceDao.getObjectByProperties(anyMap())).thenReturn(flowInstance);

        boolean result = manager.deleteFlowInstById("fi-001", "u-001");

        assertTrue(result);
        verify(flowInstanceCleanupService).cleanupFlowInstance("fi-001");
    }

    @Test
    void deleteFlowInstById_skipsCleanup_whenFlowInstanceMissing() {
        when(flowInstanceDao.getObjectByProperties(anyMap())).thenReturn(null);

        boolean result = manager.deleteFlowInstById("fi-missing", "u-001");

        assertFalse(result);
        verify(flowInstanceCleanupService, never()).cleanupFlowInstance(anyString());
    }

    @Test
    void deleteFlowInstById_returnsFalse_whenArgumentsAreBlank() {
        assertFalse(manager.deleteFlowInstById(null, "u-001"));
        assertFalse(manager.deleteFlowInstById("  ", "u-001"));
        assertFalse(manager.deleteFlowInstById("fi-001", null));
        assertFalse(manager.deleteFlowInstById("fi-001", ""));

        verify(flowInstanceCleanupService, never()).cleanupFlowInstance(anyString());
    }

    @Test
    void deleteFlowInstByIds_delegatesCleanupForEachNonBlankInstance() {
        manager.deleteFlowInstByIds(List.of("fi-1", "fi-2", "  ", "fi-3"));

        // 空白项跳过，其余逐项委派 cleanup
        verify(flowInstanceCleanupService, times(3)).cleanupFlowInstance(anyString());
        verify(flowInstanceCleanupService).cleanupFlowInstance("fi-1");
        verify(flowInstanceCleanupService).cleanupFlowInstance("fi-2");
        verify(flowInstanceCleanupService).cleanupFlowInstance("fi-3");
    }
}
