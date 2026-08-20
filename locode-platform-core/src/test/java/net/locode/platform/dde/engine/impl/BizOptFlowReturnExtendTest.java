package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-404~408: 返回结果扩展测试
 */
public class BizOptFlowReturnExtendTest extends BizOptFlowTestBase {

    /**
     * TC-404: 返回原始数据 - resultType=raw
     * 预期：返回指定节点的原始数据（经过 map 转换后的数据）
     */
    @Test
    public void testTC404_ReturnRaw() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc404_return_raw.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_DATA_AS_RAW, result.getResultType(), "返回类型应该是原始数据");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        List<?> resultList = (List<?>) result.getResultData();
        assertEquals(2, resultList.size(), "应该有 2 个元素");
    }

    /**
     * TC-406: 返回错误信息 - resultType=error
     * 预期：返回包含错误码和消息的响应
     */
    @Test
    public void testTC406_ReturnError() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc406_return_error.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertEquals(DataOptResult.RETURN_CODE_AND_MESSAGE, result.getResultType(), "返回类型应该是状态");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        Object resultData = result.getResultData();
        assertInstanceOf(ResponseData.class, resultData, "结果应该是 ResponseData 类型");
        ResponseData responseData = (ResponseData) resultData;
        assertEquals(500, responseData.getCode(), "错误码应该是 500");
        // results:error 当前已经通过 setStepResponse 进入统一 DataOptResult 错误列表；
        // 这条断言是 M4.1 的 C1 证据，防止质量 flow 把普通错误响应误当成成功。
        assertTrue(result.hasErrors(), "非成功 results:error 必须进入统一错误通道");
    }

    /**
     * TC-408: 返回数据不存在 - returnData 指向不存在的节点
     * 预期：结果中记录错误信息
     */
    @Test
    public void testTC408_ReturnDataNotExist() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc408_return_not_exist.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertTrue(result.hasErrors(), "返回不存在的数据时应该有错误");
    }
}
