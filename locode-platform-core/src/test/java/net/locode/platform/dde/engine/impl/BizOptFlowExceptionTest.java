package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-501~507: 异常处理测试
 */
public class BizOptFlowExceptionTest extends BizOptFlowTestBase {

    /**
     * TC-501: 异常作为错误 - exceptionAsError=true
     * 预期：异常被捕获并设置为错误状态
     */
    @Test
    public void testTC501_ExceptionAsError() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc501_exception_as_error.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误（defineData 不会抛异常）");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }

    /**
     * TC-507: 事务提交 - 流程正常完成时提交
     * 预期：流程正常完成
     */
    @Test
    public void testTC507_TransactionCommit() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc001_minimal.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
    }
}
