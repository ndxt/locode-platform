package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

class BizOptFlowDraftNestedLoopTest {
    @Test
    void normalAndDraftWithoutBreakpointsVisitEveryOuterItem() throws Exception {
        verify("normal", ConstantValue.RUN_TYPE_NORMAL, null, -1, 3, 1);
        verify("draft", ConstantValue.RUN_TYPE_DEBUG, null, -1, 3, 1);
        verify("draft-unmatched-breakpoint", ConstantValue.RUN_TYPE_DEBUG, "missing", -1, 3, 1);
    }

    @Test
    void breakpointBeforeLoopRunsNoLoopBody() throws Exception {
        verify("before-loop", ConstantValue.RUN_TYPE_DEBUG, "before", -1, 0, 0);
    }

    @Test
    void breakpointInsideInnerLoopDoesNotResumeOuterOrContinuation() throws Exception {
        verify("inside-inner", ConstantValue.RUN_TYPE_DEBUG, "probe", -1, 1, 0);
    }

    @Test
    void breakpointOnInnerLoopDoesNotResumeOuter() throws Exception {
        verify("inner-loop", ConstantValue.RUN_TYPE_DEBUG, "inner", -1, 1, 0);
    }

    @Test
    void breakpointOnOuterLoopDoesNotRunItsContinuation() throws Exception {
        verify("outer-loop", ConstantValue.RUN_TYPE_DEBUG, "outer", -1, 3, 0);
    }

    @Test
    void breakpointAfterLoopKeepsAllIterationsAndStopsAfterSnapshot() throws Exception {
        verify("after-loop", ConstantValue.RUN_TYPE_DEBUG, "after", -1, 3, 1);
    }

    @Test
    void stepBreakpointCanStopInSecondOuterIteration() throws Exception {
        Harness reference = verify("second-step-reference", ConstantValue.RUN_TYPE_NORMAL, null, -1, 3, 1);
        verify("second-iteration-step", ConstantValue.RUN_TYPE_DEBUG, null, reference.probeSteps.get(1), 2, 0);
        verify("before-loop-step", ConstantValue.RUN_TYPE_DEBUG, null, 0, 0, 0);
    }

    @Test
    void reusedContextClearsPreviousBreakpointReachedFlag() throws Exception {
        Harness harness = new Harness();
        DataOptContext context = context(ConstantValue.RUN_TYPE_DEBUG, "probe", -1);
        harness.engine.run(flow(), context);
        Assertions.assertEquals(1, harness.visited.size());
        Assertions.assertEquals(0, harness.after);
        Assertions.assertTrue(context.isDebugBreakpointReached());
        harness.visited.clear();
        harness.probeSteps.clear();
        context.setDebugId(null);
        harness.engine.run(flow(), context);
        Assertions.assertEquals(3, harness.visited.size());
        Assertions.assertEquals(1, harness.after);
        Assertions.assertFalse(context.isDebugBreakpointReached());
    }

    private static Harness verify(String name, String mode, String debugId, int step, int expectedVisits,
                                  int expectedAfter) throws Exception {
        Harness harness = new Harness();
        DataOptContext context = context(mode, debugId, step);
        DataOptResult result = harness.engine.run(flow(), context);
        Assertions.assertFalse(result.hasErrors(), name);
        Assertions.assertEquals(expectedVisits, harness.visited.size(), name);
        Assertions.assertEquals(expectedAfter, harness.after, name);
        String expectedNode = debugId != null && !"missing".equals(debugId) ? debugId
            : step >= 0 ? (step == 0 ? "start" : "probe") : null;
        String snapshotNode = result.getResultObject() instanceof JSONObject snapshot
            ? snapshot.getString("currentNodeId") : null;
        if (expectedNode != null) {
            Assertions.assertEquals(expectedNode, snapshotNode, name + " must preserve the actual breakpoint snapshot");
            JSONObject snapshot = (JSONObject) result.getResultObject();
            Assertions.assertEquals(context.getStepNo(), snapshot.getIntValue("stepNo"), name + " snapshot step number");
            if (step >= 0) {
                Assertions.assertEquals(step, snapshot.getIntValue("stepNo"), name + " configured step breakpoint");
            }
        }
        return harness;
    }

    private static final class Harness {
        private final BizOptFlowImpl engine = new BizOptFlowImpl();
        private final List<String> visited = new ArrayList<>();
        private final List<Integer> probeSteps = new ArrayList<>();
        private int after;

        private Harness() {
            StaticMessageSource messages = new StaticMessageSource();
            messages.setUseCodeAsDefaultMessage(true);
            ReflectionTestUtils.setField(engine, "messageSource", messages);
            engine.init();
            engine.registerOperation("seed", (model, node, context) -> {
                model.putDataSet("seed", JSONArray.of("A", "B", "C"));
                return ResponseData.successResponse;
            });
            engine.registerOperation("before", (model, node, context) -> ResponseData.successResponse);
            engine.registerOperation("probe", (model, node, context) -> {
                visited.add(model.getDataSet("outer") + ":" + model.getDataSet("inner"));
                probeSteps.add(context.getStepNo());
                return ResponseData.successResponse;
            });
            engine.registerOperation("after", (model, node, context) -> {
                after++;
                return ResponseData.successResponse;
            });
        }
    }

    private static DataOptContext context(String mode, String debugId, int step) {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setRunType(mode);
        context.setDebugId(debugId);
        context.setBreakStepNo(step);
        return context;
    }

    private static OptApiInfo flow() {
        JSONArray nodes = JSONArray.of(
            node("start", "start", new JSONObject()),
            node("seed", "seed", new JSONObject()),
            node("before", "before", new JSONObject()),
            node("outer", "cycle", JSONObject.of("cycleType", "forEach", "loopObject",
                JSONObject.of("__type__", "variable", "value", "seed"), "maxLoopTimes", 3)),
            node("inner", "cycle", JSONObject.of("cycleType", "range", "rangeBegin", 0,
                "rangeEnd", 2, "rangeStep", 1, "maxLoopTimes", 2)),
            node("probe", "probe", new JSONObject()),
            node("branch", "branch", new JSONObject()),
            node("jump", "jumpCycle", JSONObject.of("endType", "break")),
            node("innerFinish", "finishCycle", new JSONObject()),
            node("outerFinish", "finishCycle", new JSONObject()),
            node("after", "after", new JSONObject()),
            node("result", "results", JSONObject.of("resultType", "model")));
        JSONArray edges = JSONArray.of(
            edge("start", "seed"), edge("seed", "before"), edge("before", "outer"),
            edge("outer", "inner"), edge("inner", "probe"), edge("probe", "branch"),
            branch("branch", "jump", "inner==0", "1"),
            branch("branch", "innerFinish", "else", "2"),
            edge("innerFinish", "outerFinish"), edge("outerFinish", "after"),
            edge("after", "result"));
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("draft-nested-loop-regression");
        api.setOptName("Draft nested loop regression");
        api.setTopUnit("isolated-memory-test");
        api.setDataOptDescJson(JSONObject.of("nodes", nodes, "edges", edges));
        api.setExitWhenError(true);
        api.setLogLevel(0);
        return api;
    }

    private static JSONObject node(String id, String type, JSONObject params) {
        return JSONObject.of("id", id, "type", type, "name", id,
            "exceptionAsError", true, "logLevel", "error", "callParams", params);
    }

    private static JSONObject edge(String source, String target) {
        return JSONObject.of("id", source + "-" + target, "sourceNodeId", source,
            "targetNodeId", target, "stepOrder", "1", "edgeType", "T");
    }

    private static JSONObject branch(String source, String target, String condition, String order) {
        JSONObject edge = edge(source, target);
        edge.put("expression", condition);
        edge.put("stepOrder", order);
        return edge;
    }

}
