package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dao.FlowInstanceDao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * FlowInstanceLifecycleServiceImpl 不变式测试：deleteFlowInstById 参数校验。
 *
 * <p>参数缺失/空白时直接拒绝、不触发删除级联。删除级联（8 表依赖先于主表）
 * 由 cleanupFlowInstance 内联实现，其删除顺序不变式可在后续以 DAO 调用顺序断言补齐。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowInstManagerImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;

    private FlowInstanceLifecycleServiceImpl manager;

    @BeforeEach
    void setUp() {
        manager = new FlowInstanceLifecycleServiceImpl();
        ReflectionTestUtils.setField(manager, "flowInstanceDao", flowInstanceDao);
    }

    @Test
    void deleteFlowInstById_returnsFalse_whenArgumentsAreBlank() {
        assertFalse(manager.deleteFlowInstById(null, "u-001"));
        assertFalse(manager.deleteFlowInstById("  ", "u-001"));
        assertFalse(manager.deleteFlowInstById("fi-001", null));
        assertFalse(manager.deleteFlowInstById("fi-001", ""));
    }
}
