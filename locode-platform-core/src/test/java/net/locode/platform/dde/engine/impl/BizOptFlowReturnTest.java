package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-401~403: 返回结果测试
 */
public class BizOptFlowReturnTest extends BizOptFlowTestBase {

    /**
     * TC-401: 返回全部数据集 - resultType=model
     * 预期：返回所有 bizData
     */
    @Test
    public void testTC401_ReturnModel() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc401_return_model.json");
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
     * TC-402: 返回状态 - resultType=state
     * 预期：返回 {code:0, msg:success}
     */
    @Test
    public void testTC402_ReturnState() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc402_return_state.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_CODE_AND_MESSAGE, result.getResultType(), "返回类型应该是状态");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }

    /**
     * TC-403: 返回指定数据集 - resultType=data
     * 预期：返回指定节点的数据
     */
    @Test
    public void testTC403_ReturnData() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc403_return_data.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType(), "返回类型应该是原始数据");
        assertNotNull(result.getResultData(), "返回数据不应该为空");
    }
}
