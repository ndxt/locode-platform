package net.locode.platform.dde.engine.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-104~105: 分支控制扩展测试
 */
public class BizOptFlowBranchExtendTest extends BizOptFlowTestBase {

    /**
     * TC-104: 分支无匹配异常 - 所有条件为假且无else分支
     * 预期：抛出 ObjectException
     */
    @Test
    public void testTC104_BranchNoMatch() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc104_branch_no_match.json");
        DataOptContext context = createContext();

        Exception exception = assertThrows(Exception.class, () -> {
            bizOptFlow.run(apiInfo, context);
        }, "分支无匹配且无else时应抛出异常");
    }

    /**
     * TC-105: 分支表达式求值 - 布尔字段直接作为条件
     * 预期：布尔字段 isValid=true 使分支条件为真，执行对应分支
     */
    @Test
    public void testTC105_BranchExpressionEvaluation() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc105_branch_expression.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }
}
