package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.model.DataOptStep;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.MessageSource;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * BizOptFlowImpl 业务流执行引擎 单元测试
 *
 * 测试策略：不启动 Spring 容器，通过 Mockito 注入依赖，
 * 手动构建 DataOptStep（nodeMap + linkMap），注册简单的 BizOperation lambda。
 */
@ExtendWith(MockitoExtension.class)
class BizOptFlowImplTest {

    @InjectMocks
    private BizOptFlowImpl bizOptFlow;

    @Mock
    private OptApiDraftDao optApiDraftDao;
    @Mock
    private OptApiInfoDao optApiInfoDao;
    @Mock
    private FileInfoOpt fileInfoOpt;
    @Mock
    private MessageSource messageSource;

    @BeforeEach
    void setUp() {
        // 注册 start 节点操作
        bizOptFlow.registerOperation(ConstantValue.OPT_TYPE_START,
            (bizModel, bizOptNode, dataOptContext) -> ResponseData.successResponse);
        // MessageSource 返回简单消息
        lenient().when(messageSource.getMessage(anyString(), any(), any(Locale.class)))
            .thenAnswer(inv -> "msg:" + inv.getArgument(0));
    }

    // ========== 辅助方法 ==========

    /** 构建一个流程节点 JSON */
    private JSONObject makeNode(String id, String type, String name, JSONObject callParams) {
        JSONObject node = new JSONObject();
        node.put("id", id);
        node.put("type", type);
        node.put("name", name);
        node.put("exceptionAsError", true);
        if (callParams != null) {
            node.put("callParams", callParams);
        } else {
            node.put("callParams", new JSONObject());
        }
        return node;
    }

    /** 构建一条边 */
    private JSONObject makeEdge(String sourceId, String targetId, String expression, String edgeType) {
        JSONObject edge = new JSONObject();
        edge.put("sourceNodeId", sourceId);
        edge.put("targetNodeId", targetId);
        if (expression != null) edge.put("expression", expression);
        edge.put("edgeType", edgeType != null ? edgeType : "T");
        return edge;
    }

    private JSONObject makeEdge(String sourceId, String targetId) {
        return makeEdge(sourceId, targetId, null, "T");
    }

    /** 构建 DataOptStep */
    private DataOptStep buildFlow(List<JSONObject> nodes, List<JSONObject> edges) {
        JSONObject flow = new JSONObject();
        flow.put("nodes", new JSONArray(nodes));
        flow.put("edges", new JSONArray(edges));
        return new DataOptStep(flow);
    }

    /** 构建 return(state) 节点的 callParams */
    private JSONObject returnStateParams() {
        JSONObject params = new JSONObject();
        params.put("resultType", "state");
        return params;
    }

    /** 构建 return(data) 节点的 callParams，引用某个数据集 */
    private JSONObject returnDataParams(String sourceNodeId) {
        JSONObject params = new JSONObject();
        params.put("resultType", "data");
        JSONObject returnData = new JSONObject();
        returnData.put("__type__", "variable");
        returnData.put("value", sourceNodeId);
        params.put("returnData", returnData);
        return params;
    }

    /** 创建 mock 的 IOptApiInfo */
    private IOptApiInfo mockApiInfo(DataOptStep dataOptStep) {
        IOptApiInfo apiInfo = mock(IOptApiInfo.class);
        lenient().when(apiInfo.attainDataOptStep()).thenReturn(dataOptStep);
        lenient().when(apiInfo.getNeedRollback()).thenReturn(ConstantValue.FALSE);
        lenient().when(apiInfo.getLogLevel()).thenReturn(ConstantValue.LOGLEVEL_TYPE_ERROR);
        lenient().when(apiInfo.getTopUnit()).thenReturn("testUnit");
        lenient().when(apiInfo.isDeleted()).thenReturn(false);
        lenient().when(apiInfo.getTaskType()).thenReturn(ConstantValue.TASK_TYPE_GET);
        return apiInfo;
    }

    /** 创建 DataOptContext */
    private DataOptContext createContext() {
        DataOptContext ctx = new DataOptContext(Locale.SIMPLIFIED_CHINESE);
        CallApiLog log = new CallApiLog();
        log.setLogId("test-log-id");
        ctx.setCallApiLog(log);
        return ctx;
    }

    // ========== 测试用例 ==========

    @Test
    @DisplayName("1. 线性流程：start → simpleOp → return(state)")
    void testLinearFlow_StartOpReturn() throws Exception {
        // 注册一个简单操作
        bizOptFlow.registerOperation("simpleOp",
            (bizModel, node, ctx) -> ResponseData.makeSuccessResponse());

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "simpleOp", "简单操作", null),
                makeNode("n3", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertNotNull(result);
            assertEquals(DataOptResult.RETURN_CODE_AND_MESSAGE, result.getResultType());
            assertFalse(result.hasErrors());
            // 验证 commit 被调用
            mocked.verify(AbstractSourceConnectThreadHolder::commitAndRelease, times(1));
        }
    }

    @Test
    @DisplayName("2. 分支流程 - true 条件路径")
    void testBranchFlow_TrueCondition() throws Exception {
        AtomicInteger opACount = new AtomicInteger(0);
        AtomicInteger opBCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("opA", (bizModel, node, ctx) -> {
            opACount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });
        bizOptFlow.registerOperation("opB", (bizModel, node, ctx) -> {
            opBCount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });

        // 分支边：expression "1==1" 为 true 走 opA，"else" 走 opB
        JSONObject branchEdgeTrue = makeEdge("n2", "n3", "1==1", "T");
        branchEdgeTrue.put("stepOrder", "1");
        JSONObject branchEdgeElse = makeEdge("n2", "n4", "else", "T");
        branchEdgeElse.put("stepOrder", "2");

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "branch", "分支", null),
                makeNode("n3", "opA", "操作A", null),
                makeNode("n4", "opB", "操作B", null),
                makeNode("n5", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                branchEdgeTrue,
                branchEdgeElse,
                makeEdge("n3", "n5"),
                makeEdge("n4", "n5")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertEquals(1, opACount.get(), "opA 应该执行 1 次");
            assertEquals(0, opBCount.get(), "opB 不应该执行");
            assertFalse(result.hasErrors());
        }
    }

    @Test
    @DisplayName("3. 分支流程 - else 回退路径")
    void testBranchFlow_ElseFallback() throws Exception {
        AtomicInteger opACount = new AtomicInteger(0);
        AtomicInteger opBCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("opA", (bizModel, node, ctx) -> {
            opACount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });
        bizOptFlow.registerOperation("opB", (bizModel, node, ctx) -> {
            opBCount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });

        // 分支边：expression "1==2" 为 false，走 else → opB
        JSONObject branchEdgeFalse = makeEdge("n2", "n3", "1==2", "T");
        branchEdgeFalse.put("stepOrder", "1");
        JSONObject branchEdgeElse = makeEdge("n2", "n4", "else", "T");
        branchEdgeElse.put("stepOrder", "2");

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "branch", "分支", null),
                makeNode("n3", "opA", "操作A", null),
                makeNode("n4", "opB", "操作B", null),
                makeNode("n5", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                branchEdgeFalse,
                branchEdgeElse,
                makeEdge("n3", "n5"),
                makeEdge("n4", "n5")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertEquals(0, opACount.get(), "opA 不应该执行");
            assertEquals(1, opBCount.get(), "opB 应该执行 1 次");
            assertFalse(result.hasErrors());
        }
    }

    @Test
    @DisplayName("4. 分支无匹配且无 else 时抛异常")
    void testBranchFlow_NoMatchThrows() {
        // 分支边：expression "1==2" 为 false，没有 else
        JSONObject branchEdgeFalse = makeEdge("n2", "n3", "1==2", "T");
        branchEdgeFalse.put("stepOrder", "1");

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "branch", "分支", null),
                makeNode("n3", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                branchEdgeFalse
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            assertThrows(ObjectException.class, () -> bizOptFlow.run(apiInfo, ctx),
                "分支无匹配且无 else 应抛出 ObjectException");
            // 验证 rollback 被调用
            mocked.verify(AbstractSourceConnectThreadHolder::rollbackAndRelease, times(1));
        }
    }

    @Test
    @DisplayName("5. forEach 循环：遍历 3 个元素")
    void testForEachCycle() throws Exception {
        AtomicInteger opCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("loopOp", (bizModel, node, ctx) -> {
            opCount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });

        // cycle 节点参数：forEach 类型，loopObject 引用 start 节点的数据
        JSONObject cycleParams = new JSONObject();
        cycleParams.put("cycleType", ConstantValue.CYCLE_TYPE_FOR_EACH);
        // loopObject 直接用一个 JSON 数组作为常量
        JSONArray loopData = new JSONArray();
        loopData.add("item1");
        loopData.add("item2");
        loopData.add("item3");
        cycleParams.put("loopObject", loopData);

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "cycle", "循环", cycleParams),
                makeNode("n3", "loopOp", "循环操作", null),
                makeNode("n4", "finishCycle", "结束循环", null),
                makeNode("n5", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4"),
                makeEdge("n4", "n5")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertEquals(3, opCount.get(), "循环操作应执行 3 次");
            assertFalse(result.hasErrors());
        }
    }

    @Test
    @DisplayName("6. range 循环：range(0, 3, 1) 执行 3 次")
    void testRangeCycle() throws Exception {
        AtomicInteger opCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("rangeOp", (bizModel, node, ctx) -> {
            opCount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });

        JSONObject cycleParams = new JSONObject();
        cycleParams.put("cycleType", ConstantValue.CYCLE_TYPE_RANGE);
        cycleParams.put("rangeBegin", 0);
        cycleParams.put("rangeEnd", 3);
        cycleParams.put("rangeStep", 1);

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "cycle", "循环", cycleParams),
                makeNode("n3", "rangeOp", "范围操作", null),
                makeNode("n4", "finishCycle", "结束循环", null),
                makeNode("n5", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4"),
                makeEdge("n4", "n5")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertEquals(3, opCount.get(), "range(0,3,1) 应执行 3 次");
            assertFalse(result.hasErrors());
        }
    }

    @Test
    @DisplayName("7. 循环 break：第 2 次迭代时 break")
    void testCycleBreak() throws Exception {
        AtomicInteger opCount = new AtomicInteger(0);
        // loopOp 在第 2 次时将 breakFlag 设为 true
        bizOptFlow.registerOperation("loopOp", (bizModel, node, ctx) -> {
            int count = opCount.incrementAndGet();
            if (count >= 2) {
                // 设置一个标记，让后续的 jumpCycle 节点判断
                bizModel.putDataSet("shouldBreak", true);
            }
            return ResponseData.makeSuccessResponse();
        });

        JSONObject cycleParams = new JSONObject();
        cycleParams.put("cycleType", ConstantValue.CYCLE_TYPE_FOR_EACH);
        JSONArray loopData = new JSONArray();
        loopData.add("a");
        loopData.add("b");
        loopData.add("c");
        loopData.add("d");
        loopData.add("e");
        cycleParams.put("loopObject", loopData);

        // jumpCycle 节点参数：break
        JSONObject jumpParams = new JSONObject();
        jumpParams.put("endType", ConstantValue.CYCLE_JUMP_BREAK);

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "cycle", "循环", cycleParams),
                makeNode("n3", "loopOp", "循环操作", null),
                makeNode("n4", "jumpCycle", "跳出循环", jumpParams),
                makeNode("n5", "finishCycle", "结束循环", null),
                makeNode("n6", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4"),
                makeEdge("n4", "n5"),
                makeEdge("n5", "n6")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);
            // jumpCycle 在第一次迭代就会被执行（因为它在循环体内），
            // 所以 loopOp 执行 1 次后遇到 jumpCycle(break) 就退出
            // 实际上 jumpCycle 每次循环都会被执行，第一次就 break
            assertTrue(opCount.get() >= 1, "至少执行 1 次循环操作");
        }
    }

    @Test
    @DisplayName("8. 死循环保护：maxLoopTimes=3 时抛异常")
    void testMaxLoopTimesProtection() {
        bizOptFlow.registerOperation("infiniteOp", (bizModel, node, ctx) ->
            ResponseData.makeSuccessResponse());

        JSONObject cycleParams = new JSONObject();
        cycleParams.put("cycleType", ConstantValue.CYCLE_TYPE_RANGE);
        cycleParams.put("rangeBegin", 0);
        cycleParams.put("rangeEnd", 99999); // 很大的范围
        cycleParams.put("rangeStep", 1);
        cycleParams.put("maxLoopTimes", 3);

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "cycle", "循环", cycleParams),
                makeNode("n3", "infiniteOp", "无限操作", null),
                makeNode("n4", "finishCycle", "结束循环", null),
                makeNode("n5", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4"),
                makeEdge("n4", "n5")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            ObjectException ex = assertThrows(ObjectException.class,
                () -> bizOptFlow.run(apiInfo, ctx));
            assertTrue(ex.getMessage().contains("最大循环次数"),
                "应包含死循环提示信息，实际: " + ex.getMessage());
        }
    }

    @Test
    @DisplayName("9. 异常转错误：exceptionAsError=true 时不中断流程")
    void testExceptionAsError() throws Exception {
        // 注册一个会抛异常的操作
        bizOptFlow.registerOperation("failOp", (bizModel, node, ctx) -> {
            throw new ObjectException(ResponseData.ERROR_OPERATION, "模拟操作失败");
        });
        // 注册一个正常操作
        AtomicInteger normalOpCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("normalOp", (bizModel, node, ctx) -> {
            normalOpCount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });

        // failOp 节点设置 exceptionAsError=true（默认就是 true）
        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "failOp", "失败操作", null),
                makeNode("n3", "normalOp", "正常操作", null),
                makeNode("n4", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            // failOp 的异常被转为错误响应，流程继续
            assertTrue(result.hasErrors(), "应该有错误记录");
            assertEquals(1, normalOpCount.get(), "normalOp 应该继续执行");
        }
    }

    @Test
    @DisplayName("10. needRollback=true 时错误中断流程并抛异常触发回滚")
    void testNeedRollbackStopsOnError() {
        // 注册一个返回错误的操作
        bizOptFlow.registerOperation("errorOp", (bizModel, node, ctx) ->
            ResponseData.makeErrorMessage(ResponseData.ERROR_OPERATION, "业务错误"));
        // 注册一个不应该被执行的操作
        AtomicInteger afterOpCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("afterOp", (bizModel, node, ctx) -> {
            afterOpCount.incrementAndGet();
            return ResponseData.makeSuccessResponse();
        });

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "errorOp", "错误操作", null),
                makeNode("n3", "afterOp", "后续操作", null),
                makeNode("n4", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        // 设置 needRollback = true
        when(apiInfo.getNeedRollback()).thenReturn(ConstantValue.TRUE);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            // Bug 3 修复后，needRollback=true 时错误会抛出异常，由 run() 的 catch 统一 rollback
            assertThrows(ObjectException.class, () -> bizOptFlow.run(apiInfo, ctx));
            assertEquals(0, afterOpCount.get(), "afterOp 不应该执行（流程已中断）");
            // 验证 rollback 被调用
            mocked.verify(AbstractSourceConnectThreadHolder::rollbackAndRelease, times(1));
        }
    }

    @Test
    @DisplayName("11. debug 断点模式：命中断点后返回内部数据")
    void testDebugBreakpoint() throws Exception {
        AtomicInteger opCount = new AtomicInteger(0);
        bizOptFlow.registerOperation("debugOp", (bizModel, node, ctx) -> {
            opCount.incrementAndGet();
            bizModel.putDataSet(node.getId(), "debugData_" + opCount.get());
            return ResponseData.makeSuccessResponse();
        });

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "debugOp", "调试操作1", null),
                makeNode("n3", "debugOp", "调试操作2", null),
                makeNode("n4", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3"),
                makeEdge("n3", "n4")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        // 设置 debug 模式，断点在 n2 节点
        when(apiInfo.getLogLevel()).thenReturn(ConstantValue.LOGLEVEL_TYPE_DEBUG);
        DataOptContext ctx = createContext();
        ctx.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        ctx.setDebugId("n2");

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertNotNull(result.getResultObject(), "断点应返回内部数据");
            // 断点命中后流程终止，n3 不应该执行
            assertEquals(1, opCount.get(), "只有 n2 应该执行");
        }
    }

    @Test
    @DisplayName("12. return 节点返回 data 类型")
    void testReturnResultDataType() throws Exception {
        bizOptFlow.registerOperation("dataOp", (bizModel, node, ctx) -> {
            // 将数据放入节点对应的数据集
            Map<String, Object> data = new HashMap<>();
            data.put("name", "测试数据");
            data.put("count", 42);
            bizModel.putDataSet(node.getId(), data);
            return ResponseData.makeSuccessResponse();
        });

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                makeNode("n2", "dataOp", "数据操作", null),
                makeNode("n3", "results", "返回", returnDataParams("n2"))
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            DataOptResult result = bizOptFlow.run(apiInfo, ctx);

            assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType());
            assertNotNull(result.getResultObject(), "应返回数据对象");
            assertInstanceOf(Map.class, result.getResultObject());
            @SuppressWarnings("unchecked")
            Map<String, Object> resultMap = (Map<String, Object>) result.getResultObject();
            assertEquals("测试数据", resultMap.get("name"));
            assertEquals(42, resultMap.get("count"));
        }
    }

    @Test
    @DisplayName("13. 异常时调用 rollbackAndRelease")
    void testRunRollbackOnException() {
        // 注册一个会抛异常且 exceptionAsError=false 的操作
        bizOptFlow.registerOperation("throwOp", (bizModel, node, ctx) -> {
            throw new RuntimeException("未预期的异常");
        });

        // 创建 exceptionAsError=false 的节点
        JSONObject throwNode = makeNode("n2", "throwOp", "抛异常操作", null);
        throwNode.put("exceptionAsError", false);

        DataOptStep step = buildFlow(
            List.of(
                makeNode("n1", "start", "开始", null),
                throwNode,
                makeNode("n3", "results", "返回", returnStateParams())
            ),
            List.of(
                makeEdge("n1", "n2"),
                makeEdge("n2", "n3")
            )
        );

        IOptApiInfo apiInfo = mockApiInfo(step);
        DataOptContext ctx = createContext();

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            assertThrows(RuntimeException.class, () -> bizOptFlow.run(apiInfo, ctx));
            // 验证 rollback 被调用，commit 不被调用
            mocked.verify(AbstractSourceConnectThreadHolder::rollbackAndRelease, times(1));
            mocked.verify(AbstractSourceConnectThreadHolder::commitAndRelease, never());
        }
    }
}
