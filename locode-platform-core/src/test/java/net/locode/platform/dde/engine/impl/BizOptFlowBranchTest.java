package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-101~103: 分支控制测试
 */
public class BizOptFlowBranchTest extends BizOptFlowTestBase {

    /**
     * TC-101: 单条件分支 - branch(expr=true) → nodeA
     * 预期：执行条件为真的分支
     */
    @Test
    public void testTC101_BranchConditionTrue() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc101_branch_true.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }

    /**
     * TC-102: 多条件分支 - 第二个条件为真
     * 预期：执行第二个条件为真的分支
     */
    @Test
    public void testTC102_BranchMultipleConditions() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc102_branch_multi.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }

    /**
     * TC-103: else 分支 - 所有条件为假时执行 else
     * 预期：执行 else 分支
     */
    @Test
    public void testTC103_BranchElse() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc103_branch_else.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }
}
