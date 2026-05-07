package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

public class BizOptFlowNestedLoopTest extends BizOptFlowTestBase {

    @Test
    public void testTC210_NestedLoop() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc210_nested_loop.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType());

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1);
        assertEquals(6, data1.size(), "外层3次×内层2次=6个元素");

        Map<?, ?> first = (Map<?, ?>) data1.get(0);
        assertEquals("0", first.get("i").toString());
        assertEquals("0", first.get("j").toString());

        Map<?, ?> last = (Map<?, ?>) data1.get(5);
        assertEquals("2", last.get("i").toString());
        assertEquals("1", last.get("j").toString());
    }

    @Test
    public void testTC210_NestedLoopWithBreak() throws Exception {
        OptApiInfo apiInfo = buildNestedBreakFlow();
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors());
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType());

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1);
        assertEquals(4, data1.size(), "内层break前已追加j=0和j=1，外层2次共4个元素");
    }

    private OptApiInfo buildNestedBreakFlow() throws Exception {
        return loadFlowFromJson("tc210_nested_break.json");
    }
}
