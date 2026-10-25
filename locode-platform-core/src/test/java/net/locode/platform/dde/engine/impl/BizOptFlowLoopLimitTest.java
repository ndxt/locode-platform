package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.AbstractList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

/** Loop limits count executed iterations, without admitting the next item or its side effects. */
class BizOptFlowLoopLimitTest {
    private BizOptFlowImpl engine;
    private final List<Object> visited = new ArrayList<>();
    private final AtomicInteger afterCount = new AtomicInteger();
    private Object input;
    private BizModel capturedModel;

    @BeforeEach
    void setUp() {
        engine = new BizOptFlowImpl();
        StaticMessageSource messages = new StaticMessageSource();
        messages.setUseCodeAsDefaultMessage(true);
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("seed", (model, node, context) -> {
            capturedModel = model;
            model.putDataSet(node.getId(), input);
            return ResponseData.successResponse;
        });
        engine.registerOperation("probe", (model, node, context) -> {
            Object current = model.getDataSet(node.getCallParams().getString("loopId"));
            visited.add(current instanceof JSONObject json ? json.get("name") : current);
            model.putDataSet(node.getId(), current);
            return ResponseData.successResponse;
        });
        engine.registerOperation("after", (model, node, context) -> {
            afterCount.incrementAndGet();
            return ResponseData.successResponse;
        });
    }

    @Test
    void emptyForEachWithZeroLimitRunsNoBody() throws Exception {
        input = new JSONArray();
        assertSuccess(forEach(0), List.of());
    }

    @Test
    void oneForEachItemWithOneLimitCompletes() throws Exception {
        input = JSONArray.of("only");
        assertSuccess(forEach(1), List.of("only"));
    }

    @Test
    void twoForEachItemsWithTwoLimitComplete() throws Exception {
        input = JSONArray.of("first", "second");
        assertSuccess(forEach(2), List.of("first", "second"));
    }

    @Test
    void nonemptyForEachWithZeroLimitRejectsBeforeBody() {
        input = JSONArray.of("forbidden");
        assertRejected(forEach(0), List.of());
    }

    @Test
    void nextForEachItemIsRejectedBeforeItsBody() {
        input = JSONArray.of("first", "second", "forbidden");
        assertRejected(forEach(2), List.of("first", "second"));
    }

    @Test
    void nextForEachItemIsNotFetchedBeyondLimit() {
        AtomicInteger nextCalls = new AtomicInteger();
        input = new AbstractList<String>() {
            @Override
            public int size() {
                return 3;
            }

            @Override
            public String get(int index) {
                nextCalls.incrementAndGet();
                return List.of("first", "second", "forbidden").get(index);
            }
        };
        assertRejected(forEach(2), List.of("first", "second"));
        Assertions.assertEquals(2, nextCalls.get());
    }

    @Test
    void emptyRangeWithZeroLimitCompletes() throws Exception {
        assertSuccess(range(0, 0, 1, 0), List.of());
    }

    @Test
    void nonemptyRangeWithZeroLimitRejectsBeforeBody() {
        assertRejected(range(0, 1, 1, 0), List.of());
    }

    @Test
    void positiveRangeAtExactLimitCompletes() throws Exception {
        assertSuccess(range(0, 2, 1, 2), List.of(0, 1));
    }

    @Test
    void negativeRangeAtExactLimitCompletes() throws Exception {
        assertSuccess(range(3, 1, -1, 2), List.of(3, 2));
    }

    @Test
    void nextPositiveRangeItemIsRejectedBeforeBody() {
        assertRejected(range(0, 3, 1, 2), List.of(0, 1));
    }

    @Test
    void nextNegativeRangeItemIsRejectedBeforeBody() {
        assertRejected(range(3, 0, -1, 2), List.of(3, 2));
    }

    @Test
    void normalizedZeroRangeStepStillCompletesAtExactLimit() throws Exception {
        assertSuccess(range(0, 2, 0, 2), List.of(0, 1));
    }

    @Test
    void rangeReadsTypedBeginEndAndStepFromPriorDatasetWithExclusiveEnd() throws Exception {
        input = JSONObject.of("begin", 1, "end", 6, "step", 2);
        JSONObject config = range(0, 0, 1, 3);
        config.put("rangeBegin", JSONObject.of("__type__", "variable", "value", "seed.begin"));
        config.put("rangeEnd", JSONObject.of("__type__", "template", "value", "=seed.end"));
        config.put("rangeStep", JSONObject.of("__type__", "variable", "value", "seed.step"));
        assertSuccess(config, List.of(1, 3, 5));
    }

    @Test
    void descendingRangeWithPositiveStepNormalizesToMinusOne() throws Exception {
        assertSuccess(range(3, 0, 2, 3), List.of(3, 2, 1));
    }

    @Test
    void depthFirstTreeAtExactLimitPreservesOrder() throws Exception {
        input = tree();
        assertSuccess(treeConfig("depthFirst", 4), List.of("root", "first", "grandchild", "second"));
    }

    @Test
    void emptyTreeWithZeroLimitCompletes() throws Exception {
        input = new JSONArray();
        assertSuccess(treeConfig("depthFirst", 0), List.of());
    }

    @Test
    void breadthFirstTreeAtExactLimitPreservesOrder() throws Exception {
        input = tree();
        assertSuccess(treeConfig("breadthFirst", 4), List.of("root", "first", "second", "grandchild"));
    }

    @Test
    void nextTreeItemIsRejectedBeforeBody() {
        input = tree();
        assertRejected(treeConfig("depthFirst", 2), List.of("root", "first"));
    }

    @Test
    void nestedLoopsEachCountTheirOwnExactLimit() throws Exception {
        input = JSONArray.of("outer-1", "outer-2");
        DataOptResult result = engine.run(nestedFlow(2), context());
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(List.of(0, 1, 0, 1), visited);
        Assertions.assertEquals(1, afterCount.get());
    }

    @Test
    void innerLimitRejectsBeforeItsNextBodyAndBeforeNextOuterIteration() {
        input = JSONArray.of("outer-1", "outer-2");
        Assertions.assertThrows(ObjectException.class, () -> engine.run(nestedFlow(1), context()));
        Assertions.assertEquals(List.of(0), visited);
        Assertions.assertEquals(0, capturedModel.getDataSet("inner"));
        Assertions.assertEquals("outer-1", capturedModel.getDataSet("outer"));
        Assertions.assertEquals(0, afterCount.get());
    }

    @Test
    void breakDoesNotRequireUnusedRemainingIterations() throws Exception {
        input = JSONArray.of("first", "second", "third");
        DataOptResult result = engine.run(flow(forEach(1), "break"), context());
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(List.of("first"), visited);
        Assertions.assertEquals(1, afterCount.get());
    }

    @Test
    void continueAtExactLimitCompletesWithoutAnExtraIteration() throws Exception {
        input = JSONArray.of("first", "second");
        DataOptResult result = engine.run(flow(forEach(2), "continue"), context());
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(List.of("first", "second"), visited);
        Assertions.assertEquals(1, afterCount.get());
    }

    @Test
    void debugBodyBreakpointDoesNotRunLaterItems() throws Exception {
        input = JSONArray.of("first", "second");
        DataOptContext context = context();
        context.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        context.setDebugId("probe");
        DataOptResult result = engine.run(flow(forEach(2), null), context);
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(List.of("first"), visited);
        // Preserve the existing debug loop-exit behavior while stopping later body iterations.
        Assertions.assertEquals(1, afterCount.get());
    }

    private void assertSuccess(JSONObject config, List<?> expected) throws Exception {
        DataOptResult result = engine.run(flow(config, null), context());
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(expected, visited);
        Assertions.assertEquals(1, afterCount.get());
    }

    private void assertRejected(JSONObject config, List<?> expectedBeforeLimit) {
        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> engine.run(flow(config, null), context()));
        Assertions.assertTrue(failure.getMessage().contains("dde.611.cycle_max_loop_exceeded"));
        Assertions.assertEquals(expectedBeforeLimit, visited);
        Object current = capturedModel.getDataSet("loop");
        Object currentValue = current instanceof JSONObject json ? json.get("name") : current;
        Assertions.assertEquals(expectedBeforeLimit.isEmpty() ? null
            : expectedBeforeLimit.get(expectedBeforeLimit.size() - 1), currentValue);
        Assertions.assertEquals(0, afterCount.get());
    }

    private static JSONObject forEach(int max) {
        return JSONObject.of("cycleType", "forEach", "loopObject",
            JSONObject.of("__type__", "variable", "value", "seed"), "maxLoopTimes", max);
    }

    private static JSONObject range(int begin, int end, int step, int max) {
        return JSONObject.of("cycleType", "range", "rangeBegin", begin, "rangeEnd", end,
            "rangeStep", step, "maxLoopTimes", max);
    }

    private static JSONObject treeConfig(String order, int max) {
        JSONObject config = forEach(max);
        config.put("cycleType", "traverseTree");
        config.put("traverseType", order);
        config.put("childrenField", "children");
        return config;
    }

    private static JSONArray tree() {
        return JSONArray.of(JSONObject.of("name", "root", "children", JSONArray.of(
            JSONObject.of("name", "first", "children", JSONArray.of(JSONObject.of("name", "grandchild"))),
            JSONObject.of("name", "second"))));
    }

    private static OptApiInfo flow(JSONObject config, String jump) {
        JSONArray nodes = JSONArray.of(node("start", "start", new JSONObject()),
            node("seed", "seed", new JSONObject()), node("loop", "cycle", config),
            node("probe", "probe", JSONObject.of("loopId", "loop")),
            node("finish", "finishCycle", new JSONObject()), node("after", "after", new JSONObject()),
            node("result", "results", JSONObject.of("resultType", "model")));
        JSONArray edges = JSONArray.of(edge("start", "seed"), edge("seed", "loop"), edge("loop", "probe"),
            edge("probe", jump == null ? "finish" : "jump"), edge("finish", "after"), edge("after", "result"));
        if (jump != null) {
            nodes.add(node("jump", "jumpCycle", JSONObject.of("endType", jump)));
            edges.add(edge("jump", "finish"));
        }
        return api(nodes, edges);
    }

    private static OptApiInfo nestedFlow(int innerLimit) {
        JSONArray nodes = JSONArray.of(node("start", "start", new JSONObject()),
            node("seed", "seed", new JSONObject()), node("outer", "cycle", forEach(2)),
            node("inner", "cycle", range(0, 2, 1, innerLimit)),
            node("probe", "probe", JSONObject.of("loopId", "inner")),
            node("innerFinish", "finishCycle", new JSONObject()),
            node("outerFinish", "finishCycle", new JSONObject()), node("after", "after", new JSONObject()),
            node("result", "results", JSONObject.of("resultType", "model")));
        JSONArray edges = JSONArray.of(edge("start", "seed"), edge("seed", "outer"), edge("outer", "inner"),
            edge("inner", "probe"), edge("probe", "innerFinish"), edge("innerFinish", "outerFinish"),
            edge("outerFinish", "after"), edge("after", "result"));
        return api(nodes, edges);
    }

    private static OptApiInfo api(JSONArray nodes, JSONArray edges) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("loop-limit-test");
        api.setOptName("Loop limit test");
        api.setTopUnit("loop-limit-test");
        api.setDataOptDescJson(JSONObject.of("nodes", nodes, "edges", edges));
        api.setExitWhenError(true);
        api.setLogLevel(1);
        return api;
    }

    private static JSONObject node(String id, String type, JSONObject params) {
        return JSONObject.of("id", id, "type", type, "name", id,
            "exceptionAsError", false, "logLevel", "error", "callParams", params);
    }

    private static JSONObject edge(String source, String target) {
        return JSONObject.of("id", source + "-" + target, "sourceNodeId", source,
            "targetNodeId", target, "stepOrder", "1", "edgeType", "T");
    }

    private static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }
}
