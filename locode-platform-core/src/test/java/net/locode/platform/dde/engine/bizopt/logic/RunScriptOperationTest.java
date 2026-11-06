package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.oracle.truffle.js.scriptengine.GraalJSScriptEngine;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.Engine;
import org.graalvm.polyglot.Value;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.*;
import java.util.concurrent.*;

class RunScriptOperationTest {

    private final RecordingRunScriptOperation operation = new RecordingRunScriptOperation();

    @AfterEach
    void closeRecordedContexts() {
        // Also release contexts if a lifecycle regression makes an assertion fail.
        operation.contexts.forEach(Context::close);
    }

    @Test
    void detachesNestedObjectAndArrayResultsBeforeClosingTheContext() throws Exception {
        BizModel model = new BizModel();

        ResponseData response = run(model, "js", """
            function runOpt(bizModel) {
                return {name: 'result', nested: {rows: [{value: 7}, null, ['leaf', true]]}};
            }
            """);

        assertSuccessCount(response, 1);
        assertContextsClosed(1);
        Map<?, ?> result = map(model.getDataSet("script-node"));
        Assertions.assertEquals("result", result.get("name"));
        List<?> rows = list(map(result.get("nested")).get("rows"));
        Assertions.assertEquals(7, number(map(rows.get(0)).get("value")));
        Assertions.assertNull(rows.get(1));
        Assertions.assertEquals(List.of("leaf", true), rows.get(2));
        assertDetached(result);
    }

    @Test
    void detachesSideEffectsAfterAliasUpdatesAndPreservesExistingJavaObjects() throws Exception {
        BizModel model = new BizModel();
        Date javaValue = new Date(123456789L);
        Map<String, Object> existingMap = new LinkedHashMap<>();
        existingMap.put("javaValue", javaValue);
        List<Object> existingList = new ArrayList<>();
        model.putDataSet("existingMap", existingMap);
        model.putDataSet("existingList", existingList);

        ResponseData response = run(model, "js", """
            function runOpt(bizModel) {
                var shared = {nested: {value: 1}};
                bizModel.putDataSet('written', shared);
                bizModel.getDataSet('existingMap').put('shared', shared);
                bizModel.getDataSet('existingList').add(shared);
                bizModel.putStackData('__written', [shared]);
                shared.nested.value = 9;
                shared.javaValue = bizModel.getDataSet('existingMap').get('javaValue');
                return shared;
            }
            """);

        assertSuccessCount(response, 1);
        assertContextsClosed(1);
        Assertions.assertSame(existingMap, model.getDataSet("existingMap"));
        Assertions.assertSame(existingList, model.getDataSet("existingList"));
        Assertions.assertSame(javaValue, existingMap.get("javaValue"));
        List<Object> aliases = List.of(model.getDataSet("script-node"),
            model.getDataSet("written"), existingMap.get("shared"), existingList.get(0),
            list(model.getStackData("__written")).get(0));
        for (Object alias : aliases) {
            Assertions.assertEquals(9, number(map(map(alias).get("nested")).get("value")));
            Assertions.assertSame(javaValue, map(alias).get("javaValue"));
        }
        assertDetached(model.getBizData());
        assertDetached(model.getStackData());
    }

    @Test
    void closesTheContextAndDetachesPartialWritesWhenTheScriptThrows() {
        BizModel model = new BizModel();

        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> run(model, "js", """
                function runOpt(bizModel) {
                    var partial = {value: 1};
                    bizModel.putDataSet('partial', partial);
                    bizModel.putStackData('__partial', [partial]);
                    partial.value = 2;
                    throw new Error('expected-script-error');
                }
                """));

        // JS Error 的 toString 前缀应被剥除，避免前端看到 "Error: Error: ..." 双前缀
        Assertions.assertEquals("expected-script-error", failure.getMessage());
        Assertions.assertEquals(ResponseData.ERROR_OPERATION, failure.getExceptionCode());
        assertContextsClosed(1);
        Assertions.assertNull(model.getDataSet("script-node"));
        Assertions.assertEquals(2, number(map(model.getDataSet("partial")).get("value")));
        Assertions.assertEquals(2,
            number(map(list(model.getStackData("__partial")).get(0)).get("value")));
        assertDetached(model.getBizData());
        assertDetached(model.getStackData());
    }

    @Test
    void passesThroughHostObjectExceptionsThrownByScript() {
        BizModel model = new BizModel();

        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> run(model, "js", """
                function runOpt(bizModel) {
                    Java.type('net.locode.platform.dde.engine.bizopt.logic.RunScriptOperationTest$ScriptHostFailures')
                        .businessFailure();
                }
                """));

        // 脚本内 Java 调用抛出的 ObjectException 原样透传，保留原始异常码与消息
        Assertions.assertEquals("host-business-error", failure.getMessage());
        Assertions.assertEquals(611, failure.getExceptionCode());
        assertContextsClosed(1);
    }

    @Test
    void closesTheContextWhenScriptCompilationFails() {
        BizModel model = new BizModel();

        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> run(model, "js", "function runOpt( {"));

        // 语法错误保留 "SyntaxError: " 类型前缀便于定位
        Assertions.assertTrue(failure.getMessage().startsWith("SyntaxError:"));
        assertContextsClosed(1);
        Assertions.assertNull(model.getDataSet("script-node"));
    }

    @Test
    void detachesFinalResponseDataAndPreservesGuestCycles() throws Exception {
        BizModel model = new BizModel();
        run(model, "js", """
            function runOpt(bizModel) {
                var result = {value: 3};
                result.self = result;
                bizModel.getOptResult().setResultObject(result);
                return result;
            }
            """);

        assertContextsClosed(1);
        Map<?, ?> result = map(model.getDataSet("script-node"));
        Assertions.assertSame(result, result.get("self"));
        Assertions.assertSame(result, model.getOptResult().getResultObject());
        assertDetached(result);
    }

    @Test
    void rejectsFunctionResultsAndStillClosesTheContext() {
        Assertions.assertThrows(ObjectException.class, () -> run(new BizModel(), "js", """
            function runOpt(bizModel) { return {callback: function () { return 1; }}; }
            """));
        assertContextsClosed(1);
    }

    @Test
    void detachesEveryStepResponseWithoutLosingErrorHistory() throws Exception {
        BizModel model = new BizModel();
        run(model, "js", """
            function runOpt(bizModel) {
                var Response = Java.type('net.locode.platform.framework.common.ImmutableResponseData');
                var result = bizModel.getOptResult();
                result.setStepResponse('first', new Response(701, 'first-error', {value: 1}));
                result.setStepResponse('second', new Response(702, 'second-error', {value: 2}));
                var data = {value: 3};
                result.setStepResponse('third', new Response(0, 'OK', data));
                return data;
            }
            """);

        assertContextsClosed(1);
        Assertions.assertEquals(2, model.getOptResult().errorCount());
        Assertions.assertSame(model.getDataSet("script-node"),
            model.getOptResult().getLastReturn().getData());
        Assertions.assertEquals(2,
            number(map(model.getOptResult().getLastError().getData()).get("value")));
        List<?> errors = list(model.getOptResult().makeErrorResponse().getData());
        for (int i = 0; i < errors.size(); i++) {
            LeftRightPair<?, ?> entry = Assertions.assertInstanceOf(LeftRightPair.class, errors.get(i));
            Assertions.assertEquals(i == 0 ? "first" : "second", entry.getLeft());
            ResponseData response = Assertions.assertInstanceOf(ResponseData.class, entry.getRight());
            Assertions.assertEquals(701 + i, response.getCode());
            Assertions.assertEquals(i + 1, number(map(response.getData()).get("value")));
            assertDetached(response.getData());
        }
    }

    @Test
    void replacesImmutableContainersOnlyWhenTheyContainScriptValues() throws Exception {
        BizModel model = new BizModel();
        List<String> original = List.of("unchanged");
        model.putDataSet("original", original);
        run(model, "js", """
            function runOpt(bizModel) {
                var shared = {value: 4};
                var Collections = Java.type('java.util.Collections');
                bizModel.putDataSet('immutableMap', Collections.singletonMap('item', shared));
                bizModel.putDataSet('immutableList', Collections.singletonList(shared));
                return shared;
            }
            """);

        assertContextsClosed(1);
        Assertions.assertSame(original, model.getDataSet("original"));
        Object result = model.getDataSet("script-node");
        Assertions.assertSame(result, map(model.getDataSet("immutableMap")).get("item"));
        Assertions.assertSame(result, list(model.getDataSet("immutableList")).get(0));
        assertDetached(model.getBizData());
    }

    @Test
    void isolatesGlobalsBetweenInvocationsWhileSharingTheEngine() throws Exception {
        BizModel first = new BizModel();
        BizModel second = new BizModel();

        run(first, "js", """
            var invocationState = {owner: 'first'};
            function runOpt(bizModel) { return invocationState; }
            """);
        run(second, "js", """
            function runOpt(bizModel) { return typeof invocationState; }
            """);

        Assertions.assertEquals("first", map(first.getDataSet("script-node")).get("owner"));
        Assertions.assertEquals("undefined", second.getDataSet("script-node"));
        List<Context> contexts = new ArrayList<>(operation.contexts);
        Assertions.assertNotSame(contexts.get(0), contexts.get(1));
        List<Engine> engines = new ArrayList<>(operation.engines);
        Assertions.assertSame(engines.get(0), engines.get(1));
        assertContextsClosed(2);
    }

    @Test
    void concurrentInvocationsKeepTheirGlobalsAndModelsSeparate() throws Exception {
        int invocationCount = 4;
        CyclicBarrier barrier = new CyclicBarrier(invocationCount);
        ExecutorService executor = Executors.newFixedThreadPool(invocationCount);
        List<Future<BizModel>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < invocationCount; i++) {
                String owner = "owner-" + i;
                futures.add(executor.submit(() -> {
                    BizModel model = new BizModel();
                    model.putDataSet("owner", owner);
                    model.putDataSet("barrier", barrier);
                    model.putDataSet("timeoutUnit", TimeUnit.SECONDS);
                    assertSuccessCount(run(model, "js", """
                        var invocationOwner;
                        function runOpt(bizModel) {
                            invocationOwner = bizModel.getDataSet('owner');
                            bizModel.getDataSet('barrier').await(20, bizModel.getDataSet('timeoutUnit'));
                            bizModel.putDataSet('written', {owner: invocationOwner});
                            return {owner: invocationOwner};
                        }
                        """), 1);
                    return model;
                }));
            }
            for (int i = 0; i < invocationCount; i++) {
                BizModel model = futures.get(i).get(30, TimeUnit.SECONDS);
                Assertions.assertEquals("owner-" + i,
                    map(model.getDataSet("script-node")).get("owner"));
                Assertions.assertEquals("owner-" + i,
                    map(model.getDataSet("written")).get("owner"));
                assertDetached(model.getBizData());
            }
            assertContextsClosed(invocationCount);
        } finally {
            executor.shutdownNow();
            Assertions.assertTrue(executor.awaitTermination(30, TimeUnit.SECONDS));
        }
    }

    @Test
    void blankScriptsLeaveDatasetsUntouchedWithoutCreatingAJavaScriptContext() throws Exception {
        for (String scriptType : List.of("js", "python")) {
            BizModel model = new BizModel();
            Object existingValue = new Object();
            model.putDataSet("script-node", existingValue);

            ResponseData response = run(model, scriptType, " \n\t ");

            assertSuccessCount(response, 0);
            Assertions.assertSame(existingValue, model.getDataSet("script-node"));
        }
        Assertions.assertTrue(operation.contexts.isEmpty());
    }

    @Test
    void preservesPythonFunctionResultsAndBizModelSideEffects() throws Exception {
        BizModel model = new BizModel();

        ResponseData response = run(model, "python", """
            def runOpt(bizModel):
                bizModel.putDataSet('written', 'python')
                return 42
            """);

        assertSuccessCount(response, 1);
        Assertions.assertEquals(42, number(model.getDataSet("script-node")));
        Assertions.assertEquals("python", model.getDataSet("written"));
        Assertions.assertTrue(operation.contexts.isEmpty());
    }

    private ResponseData run(BizModel model, String scriptType, String scriptText) throws Exception {
        OptNode node = new OptNode(JSONObject.of(
            "id", "script-node", "type", "script", "name", "script",
            "callParams", JSONObject.of("scriptType", scriptType, "scriptText", scriptText)));
        return operation.runOpt(model, node, new DataOptContext(Locale.CHINA));
    }

    private void assertContextsClosed(int expectedCount) {
        Assertions.assertEquals(expectedCount, operation.contexts.size());
        for (Context context : operation.contexts) {
            Assertions.assertThrows(IllegalStateException.class, () -> context.eval("js", "1"));
        }
    }

    private static void assertSuccessCount(ResponseData response, int expectedCount) {
        Assertions.assertEquals(ResponseData.RESULT_OK, response.getCode());
        Assertions.assertEquals(expectedCount, number(map(response.getData()).get("success")));
        Assertions.assertEquals(0, number(map(response.getData()).get("error")));
    }

    private static Map<?, ?> map(Object value) {
        return Assertions.assertInstanceOf(Map.class, value);
    }

    private static List<?> list(Object value) {
        return Assertions.assertInstanceOf(List.class, value);
    }

    private static int number(Object value) {
        return Assertions.assertInstanceOf(Number.class, value).intValue();
    }

    private static void assertDetached(Object value) {
        assertDetached(value, Collections.newSetFromMap(new IdentityHashMap<>()));
    }

    private static void assertDetached(Object value, Set<Object> visited) {
        if (value == null || !visited.add(value)) {
            return;
        }
        Assertions.assertFalse(value instanceof Value);
        Assertions.assertFalse(value.getClass().getName().startsWith("com.oracle.truffle."),
            () -> "Guest wrapper escaped: " + value.getClass().getName());
        Assertions.assertFalse(value.getClass().getName().startsWith("org.graalvm."),
            () -> "Guest wrapper escaped: " + value.getClass().getName());
        if (value instanceof Map<?, ?> map) {
            map.forEach((key, item) -> {
                assertDetached(key, visited);
                assertDetached(item, visited);
            });
        } else if (value instanceof Iterable<?> items) {
            items.forEach(item -> assertDetached(item, visited));
        } else if (value instanceof Object[] items) {
            for (Object item : items) {
                assertDetached(item, visited);
            }
        }
    }

    /** 供 JS 脚本通过 Java.type 调用并抛出业务异常的宿主方法，模拟脚本内 Java 调用失败场景。 */
    @SuppressWarnings("unused")
    public static class ScriptHostFailures {
        public static Object businessFailure() {
            throw new ObjectException(611, "host-business-error");
        }
    }

    private static class RecordingRunScriptOperation extends RunScriptOperation {
        private final ConcurrentLinkedQueue<Context> contexts = new ConcurrentLinkedQueue<>();
        private final ConcurrentLinkedQueue<Engine> engines = new ConcurrentLinkedQueue<>();

        @Override
        GraalJSScriptEngine createJavaScriptEngine() {
            GraalJSScriptEngine engine = super.createJavaScriptEngine();
            contexts.add(engine.getPolyglotContext());
            engines.add(engine.getPolyglotEngine());
            return engine;
        }
    }
}
