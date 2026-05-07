package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-001~004: 基础流程测试
 */
public class BizOptFlowBasicTest extends BizOptFlowTestBase {

    /**
     * TC-001: 最小化流程 - start → results(state)
     * 预期：返回成功状态
     */
    @Test
    public void testTC001_MinimalFlow() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc001_minimal.json");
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
     * TC-002: 单个操作节点 - start → defineData → results(raw)
     * 预期：返回 defineData 创建的数据集（List）
     */
    @Test
    public void testTC002_SingleDefineDataNode() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType(), "返回类型应该是原始数据");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        // resultType=raw 返回指定节点的数据（List）
        assertTrue(result.getResultData() instanceof java.util.List, "返回数据应该是 List");

        // 验证数据内容
        java.util.List<?> resultList = (java.util.List<?>) result.getResultData();
        assertEquals(2, resultList.size(), "应该有 2 个元素");
    }

    /**
     * TC-003: 多个顺序节点 - start → defineData → map → results(raw)
     * 预期：返回经过 map 转换后的数据（List）
     */
    @Test
    public void testTC003_SequentialNodes() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc003_sequential.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType(), "返回类型应该是原始数据");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        // resultType=raw 返回指定节点的数据（List）
        assertTrue(result.getResultData() instanceof java.util.List, "返回数据应该是 List");

        // 验证 map 转换后的数据
        java.util.List<?> resultList = (java.util.List<?>) result.getResultData();
        assertTrue(resultList.size() > 0, "结果列表不应该为空");
    }

    /**
     * TC-004: 参数依赖传递 - defineData(P) → map(使用defineData结果)
     * 预期：map 正确使用 defineData 的结果
     */
    @Test
    public void testTC004_ParameterDependency() throws Exception {
        // 准备
        OptApiInfo apiInfo = loadFlowFromJson("tc004_param_dependency.json");
        DataOptContext context = createContext();

        // 执行
        DataOptResult result = bizOptFlow.run(apiInfo, context);

        // 验证
        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType(), "返回类型应该是原始数据");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        // resultType=data 返回指定节点的数据（List）
        assertTrue(result.getResultData() instanceof java.util.List, "返回数据应该是 List");

        // 验证参数依赖是否正确传递
        java.util.List<?> resultList = (java.util.List<?>) result.getResultData();
        assertTrue(resultList.size() > 0, "结果列表不应该为空");
    }
}
