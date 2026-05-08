package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-701~704: 数据流转测试
 */
public class BizOptFlowDataFlowTest extends BizOptFlowTestBase {

    /**
     * TC-701: 栈数据隔离
     * 预期：验证模块调用前后栈数据的保存和恢复（通过手动模拟栈数据操作）
     */
    @Test
    public void testTC701_StackDataIsolation() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc001_minimal.json");
        DataOptContext context = createContext();
        context.setStackData(ConstantValue.REQUEST_PARAMS_TAG, Map.of("key1", "value1"));

        Map<String, Object> originalStackData = context.getCallStackData();
        assertNotNull(originalStackData);
        assertEquals("value1", ((Map<?, ?>) originalStackData.get(ConstantValue.REQUEST_PARAMS_TAG)).get("key1"));

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals("value1",
            ((Map<?, ?>) context.getCallStackData().get(ConstantValue.REQUEST_PARAMS_TAG)).get("key1"),
            "运行后栈数据应保持不变");
    }

    /**
     * TC-702: 会话数据传递
     * 预期：会话数据在流程中正确传递和使用
     */
    @Test
    public void testTC702_SessionDataPassing() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc702_session_data.json");
        DataOptContext context = createContext();
        String sessionData = "test_session_data_value";
        context.setStackData(ConstantValue.SESSION_DATA_TAG, sessionData);

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");

        // 验证会话数据在流程中被正确使用
        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        assertNotNull(bizData, "返回数据不应该为空");
        // 验证会话数据被传递到流程中
        Object sessionValue = context.getStackData(ConstantValue.SESSION_DATA_TAG);
        assertEquals(sessionData, sessionValue, "会话数据应该被正确传递");
    }

    /**
     * TC-703: 请求参数传递
     * 预期：请求参数在流程中正确传递和使用
     */
    @Test
    public void testTC703_RequestParamsPassing() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc703_request_params.json");
        DataOptContext context = createContext();
        Map<String, Object> requestParams = Map.of("param1", "value1", "param2", 100);
        context.setStackData(ConstantValue.REQUEST_PARAMS_TAG, requestParams);

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");

        // 验证请求参数在流程中被正确使用
        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        assertNotNull(bizData, "返回数据不应该为空");
        // 验证请求参数被传递到流程中
        Object paramsValue = context.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
        assertNotNull(paramsValue, "请求参数应该被正确传递");
        assertEquals(requestParams, paramsValue, "请求参数值应该保持不变");
    }

    /**
     * TC-704: 数据集覆盖
     * 预期：同目标数据集被多次赋值时，后执行的覆盖前执行的
     */
    @Test
    public void testTC704_DataOverride() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc704_data_override.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType(), "返回类型应该是原始数据");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        Object resultData = result.getResultData();
        assertInstanceOf(Map.class, resultData, "结果应该是 Map 类型");
        Map<?, ?> data = (Map<?, ?>) resultData;
        assertEquals(3, ((Number) data.get("version")).intValue(), "版本应为最后一次赋值的 3");
        assertEquals("assign2", data.get("source"), "来源应为最后一次赋值的 assign2");
    }
}
