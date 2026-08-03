package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Test;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

public class BizOptFlowDebugTest extends BizOptFlowTestBase {

    @Test
    public void testTC601_DebugByNodeId() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc601_debug_by_id.json");
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        context.setDebugId("data2");

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        Object resultObj = result.getResultObject();
        assertNotNull(resultObj, "调试模式应返回调试数据");
        assertTrue(resultObj instanceof JSONObject, "结果应该是 JSONObject");
        JSONObject debugData = (JSONObject) resultObj;
        assertTrue(debugData.containsKey("stepNo"), "调试数据应包含 stepNo");
        assertTrue(debugData.containsKey("currentNodeId"), "调试数据应包含 currentNodeId");
        assertTrue(debugData.containsKey("currentNodeType"), "调试数据应包含 currentNodeType");
        assertTrue(debugData.containsKey("currentNodeName"), "调试数据应包含 currentNodeName");
        assertTrue(debugData.containsKey("currentNodeData"), "调试数据应包含 currentNodeData");
        assertTrue(debugData.containsKey("dump"), "调试数据应包含 dump");
        assertEquals(2, debugData.getIntValue("stepNo"), "data2是第2步(start=0,data1=1,data2=2)");
        assertEquals("data2", debugData.getString("currentNodeId"));
        assertEquals("defineData", debugData.getString("currentNodeType"));
        assertEquals("第二数据", debugData.getString("currentNodeName"));
    }

    @Test
    public void testTC602_DebugByStepNo() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc601_debug_by_id.json");
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        context.setBreakStepNo(1);

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        Object resultObj = result.getResultObject();
        assertNotNull(resultObj, "调试模式应返回调试数据");
        assertTrue(resultObj instanceof JSONObject);
        JSONObject debugData = (JSONObject) resultObj;
        assertTrue(debugData.getIntValue("stepNo") >= 1, "stepNo 应 >= breakStepNo");
    }

    @Test
    public void testTC603_DebugDataStructure() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc601_debug_by_id.json");
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        context.setDebugId("data2");

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        JSONObject debugData = (JSONObject) result.getResultObject();
        assertNotNull(debugData);

        assertTrue(debugData.containsKey("stepNo"));
        assertTrue(debugData.get("stepNo") instanceof Number);

        assertTrue(debugData.containsKey("currentNodeData"));
        assertNotNull(debugData.get("currentNodeData"));

        assertTrue(debugData.containsKey("dump"));
        JSONObject dump = debugData.getJSONObject("dump");
        assertNotNull(dump);
        assertTrue(dump.containsKey("allNodeData"), "dump 应包含 allNodeData");
        assertTrue(dump.containsKey("stackData"), "dump 应包含 stackData");
    }

    @Test
    public void testTC604_LogLevelDebug() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc601_debug_by_id.json");
        apiInfo.setLogLevel(ConstantValue.LOGLEVEL_TYPE_DEBUG);
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "info 级别流程不应有错误");
    }

    @Test
    public void testTC605_LogLevelInfo() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc601_debug_by_id.json");
        apiInfo.setLogLevel(ConstantValue.LOGLEVEL_TYPE_INFO);
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "info 级别流程不应有错误");
    }
}
