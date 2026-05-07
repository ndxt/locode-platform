package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-201~202: 循环控制测试
 */
public class BizOptFlowLoopTest extends BizOptFlowTestBase {

    /**
     * TC-201: forEach 循环 - 遍历列表
     * 预期：循环遍历列表中的每一项
     */
    @Test
    public void testTC201_ForEachLoop() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc201_foreach.json");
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
     * TC-202: range 循环 - 数值范围循环
     * 预期：按范围循环指定次数
     */
    @Test
    public void testTC202_RangeLoop() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc202_range.json");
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
