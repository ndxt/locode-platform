package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 工作流执行上下文守卫测试（不变式 1：可信上下文 topUnit 不可空）。
 */
class WorkflowExecutionContextTest {

    @Test
    void requireTopUnitThrowsWhenBlank() {
        WorkflowExecutionContext blank = WorkflowExecutionContext.builder().build();
        assertThrows(ObjectException.class, blank::requireTopUnit,
            "空租户上下文必须拒绝");
    }

    @Test
    void builderRetainsAllFieldsAndSystemFlag() {
        UserInfo user = new UserInfo();
        user.setUserCode("u1");
        WorkflowExecutionContext ctx = WorkflowExecutionContext.builder()
            .topUnit("t1").applicationId("app1").operator(user).system(true).build();
        assertEquals("t1", ctx.getTopUnit());
        assertEquals("app1", ctx.getApplicationId());
        assertEquals("u1", ctx.getOperator().getUserCode());
        assertTrue(ctx.isSystem());
        assertEquals("t1", ctx.requireTopUnit());
    }
}
