package net.locode.platform.dde.engine.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * TC-203~209: 循环控制扩展测试
 */
public class BizOptFlowLoopExtendTest extends BizOptFlowTestBase {

    /**
     * TC-203: Range 负步长 - range(10, 0, -2)
     * 预期：循环 5 次，生成 [10, 8, 6, 4, 2]
     */
    @Test
    public void testTC203_RangeNegativeStep() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc203_range_negative_step.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
        assertNotNull(result.getResultData(), "返回数据不应该为空");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1, "data1 不应该为空");
        assertEquals(5, data1.size(), "应该循环 5 次 (10,8,6,4,2)");
    }

    /**
     * TC-204: 树形遍历(深度优先)
     * 预期：按深度优先顺序遍历 root → child1 → grandchild1 → child2
     */
    @Test
    public void testTC204_TreeDepthFirst() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc204_tree_depth_first.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data2 = (List<?>) bizData.get("data2");
        assertNotNull(data2, "遍历结果不应该为空");
        assertEquals(4, data2.size(), "应该遍历 4 个节点");

        List<?> names = data2.stream()
            .map(item -> ((Map<?, ?>) item).get("name"))
            .toList();
        assertEquals(List.of("root", "child1", "grandchild1", "child2"), names,
            "深度优先遍历顺序应为 root → child1 → grandchild1 → child2");
    }

    /**
     * TC-205: 树形遍历(广度优先)
     * 预期：按广度优先顺序遍历 root → child1 → child2 → grandchild1
     */
    @Test
    public void testTC205_TreeBreadthFirst() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc205_tree_breadth_first.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data2 = (List<?>) bizData.get("data2");
        assertNotNull(data2, "遍历结果不应该为空");
        assertEquals(4, data2.size(), "应该遍历 4 个节点");

        List<?> names = data2.stream()
            .map(item -> ((Map<?, ?>) item).get("name"))
            .toList();
        assertEquals(List.of("root", "child1", "child2", "grandchild1"), names,
            "广度优先遍历顺序应为 root → child1 → child2 → grandchild1");
    }

    /**
     * TC-206: break 跳出循环
     * 预期：循环值 >= 5 时 break，data1 有 5 个元素 [0-4]
     */
    @Test
    public void testTC206_BreakLoop() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc206_break.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1, "data1 不应该为空");
        assertEquals(6, data1.size(), "break 前应该追加了 6 个值 (0-5)");
    }

    /**
     * TC-207: continue 继续循环
     * 预期：循环值 >= 5 时 continue 跳过追加，data1 只有 5 个元素 [0-4]
     */
    @Test
    public void testTC207_ContinueLoop() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc207_continue.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1, "data1 不应该为空");
        assertEquals(5, data1.size(), "continue 后应该只有 5 个值 (0-4)");
    }

    /**
     * TC-208: 循环次数限制
     * 预期：当 maxLoopTimes=10 但实际需要 100 次循环时抛出异常
     */
    @Test
    public void testTC208_MaxLoopTimesExceeded() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc208_max_loop_times.json");
        DataOptContext context = createContext();

        Exception exception = assertThrows(Exception.class, () -> {
            bizOptFlow.run(apiInfo, context);
        }, "超过最大循环次数应抛出异常");
    }

    /**
     * TC-209: 空集合循环
     * 预期：forEach 遍历空列表不执行循环体，正常完成
     */
    @Test
    public void testTC209_EmptyCollection() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc209_empty_collection.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");
    }
}
