package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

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
        assertInstanceOf(List.class, result.getResultData(), "返回数据应该是 List");
        // 验证数据内容
        java.util.List<?> resultList = (java.util.List<?>) result.getResultData();
        assertEquals(2, resultList.size(), "应该有 2 个元素");
        assertEquals(List.of(Map.of("id", 1, "name", "Alice"), Map.of("id", 2, "name", "Bob")),
                resultList, "显式 start → defineData → results 必须执行初始化并返回实际值");
    }

    @Test
    public void testDefineDataNestedFormulaAndTypedValues() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");
        JSONObject jsonValue = JSONObject.of(
                "bareFormula", "=__request_params.value",
                "typedFormula", JSONObject.of("__type__", "template", "value", "=__request_params.value"),
                "typedVariable", JSONObject.of("__type__", "variable", "value", "__request_params.value"),
                "literal", "__request_params.value");
        apiInfo.getDataOptDescJson().getJSONArray("nodes").getJSONObject(1)
                .getJSONObject("callParams").put("jsonValue", jsonValue);
        DataOptContext context = createContext();
        context.setStackData(ConstantValue.REQUEST_PARAMS_TAG, Map.of("value", 7));

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertFalse(result.hasErrors());
        assertEquals(Map.of("bareFormula", 7, "typedFormula", 7, "typedVariable", 7,
                "literal", "__request_params.value"), result.getResultData());
    }

    @Test
    public void testDefineDataReadsPriorDatasetInExplicitExecutionOrder() throws Exception {
        assertEquals(Map.of("recordId", "example"),
                runDefineDataAfterPrior(JSONObject.of("recordId", "=prior.id")));
        assertArrayEquals(new String[]{"example"},
                assertInstanceOf(String[].class, runDefineDataAfterPrior("=split(prior.id, ',')")));
        assertEquals("example", runDefineDataAfterPrior("=prior.id"));
    }

    private Object runDefineDataAfterPrior(Object template) throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");
        JSONObject flow = apiInfo.getDataOptDescJson();
        JSONArray nodes = flow.getJSONArray("nodes");
        nodes.getJSONObject(1).getJSONObject("callParams").put("jsonValue", template);
        // Store the producer after its consumer so only the explicit edges can order execution.
        nodes.add(2, JSONObject.of("id", "prior", "type", "defineData", "name", "prior",
                "exceptionAsError", true, "callParams",
                JSONObject.of("jsonValue", JSONObject.of("id", "example"))));
        flow.put("edges", JSONArray.of(
                JSONObject.of("id", "start_prior", "sourceNodeId", "start", "targetNodeId", "prior",
                        "stepOrder", "1", "edgeType", "T"),
                JSONObject.of("id", "prior_payload", "sourceNodeId", "prior", "targetNodeId", "data1",
                        "stepOrder", "1", "edgeType", "T"),
                JSONObject.of("id", "payload_results", "sourceNodeId", "data1", "targetNodeId", "results",
                        "stepOrder", "1", "edgeType", "T")));

        DataOptResult result = bizOptFlow.run(apiInfo, createContext());

        assertFalse(result.hasErrors());
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType());
        return result.getResultData();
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
        assertInstanceOf(List.class, result.getResultData(), "返回数据应该是 List");
        // 验证 map 转换后的数据
        java.util.List<?> resultList = (java.util.List<?>) result.getResultData();
        assertFalse(resultList.isEmpty(), "结果列表不应该为空");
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
        assertInstanceOf(List.class, result.getResultData(), "返回数据应该是 List");
        // 验证参数依赖是否正确传递
        java.util.List<?> resultList = (java.util.List<?>) result.getResultData();
        assertFalse(resultList.isEmpty(), "结果列表不应该为空");
    }
}
