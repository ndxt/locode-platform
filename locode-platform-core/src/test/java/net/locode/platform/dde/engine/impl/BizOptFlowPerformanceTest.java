package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

public class BizOptFlowPerformanceTest extends BizOptFlowTestBase {

    @Test
    public void testTC804_LargeRangeLoop100K() throws Exception {
        int recordCount = 100_000;
        OptApiInfo apiInfo = buildLargeRangeFlow(recordCount);
        DataOptContext context = createContext();

        long start = System.currentTimeMillis();
        DataOptResult result = bizOptFlow.run(apiInfo, context);
        long elapsed = System.currentTimeMillis() - start;

        assertNotNull(result);
        assertFalse(result.hasErrors(), "大数据集循环不应该有错误");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1);
        assertEquals(recordCount, data1.size(), "应该循环 " + recordCount + " 次");

        assertTrue(elapsed < 30_000, "10万次循环应在30秒内完成，实际: " + elapsed + "ms");
    }

    @Test
    public void testTC804_LargeRangeLoop10K() throws Exception {
        int recordCount = 10_000;
        OptApiInfo apiInfo = buildLargeRangeFlow(recordCount);
        DataOptContext context = createContext();

        long start = System.currentTimeMillis();
        DataOptResult result = bizOptFlow.run(apiInfo, context);
        long elapsed = System.currentTimeMillis() - start;

        assertNotNull(result);
        assertFalse(result.hasErrors(), "大数据集循环不应该有错误");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1);
        assertEquals(recordCount, data1.size(), "应该循环 " + recordCount + " 次");

        assertTrue(elapsed < 10_000, "1万次循环应在10秒内完成，实际: " + elapsed + "ms");
    }

    @Test
    public void testTC805_DeepNesting() throws Exception {
        int depth = 5;
        int perLayer = 2;
        int expected = (int) Math.pow(perLayer, depth);

        OptApiInfo apiInfo = buildDeepNestedFlow(depth, perLayer);
        DataOptContext context = createContext();

        long start = System.currentTimeMillis();
        DataOptResult result = bizOptFlow.run(apiInfo, context);
        long elapsed = System.currentTimeMillis() - start;

        assertNotNull(result);
        assertFalse(result.hasErrors(), "深层嵌套不应该有错误");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> data1 = (List<?>) bizData.get("data1");
        assertNotNull(data1);
        assertEquals(expected, data1.size(), depth + "层嵌套×每层" + perLayer + "次=" + expected + "个元素");

        assertTrue(elapsed < 10_000, "5层嵌套应在10秒内完成，实际: " + elapsed + "ms");
    }

    @Test
    public void testBenchmark_SingleNode() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc001_minimal.json");
        DataOptContext context = createContext();

        int warmup = 100;
        for (int i = 0; i < warmup; i++) {
            bizOptFlow.run(apiInfo, context);
        }

        int iterations = 1000;
        long start = System.nanoTime();
        for (int i = 0; i < iterations; i++) {
            bizOptFlow.run(apiInfo, context);
        }
        long elapsed = (System.nanoTime() - start) / 1_000_000;
        double avgMs = (double) elapsed / iterations;

        assertTrue(avgMs < 10, "单节点平均执行时间应 < 10ms，实际: " + String.format("%.2f", avgMs) + "ms");
    }

    @Test
    public void testBenchmark_100Nodes() throws Exception {
        int nodeCount = 100;
        OptApiInfo apiInfo = buildSequentialFlow(nodeCount);
        DataOptContext context = createContext();

        long start = System.currentTimeMillis();
        DataOptResult result = bizOptFlow.run(apiInfo, context);
        long elapsed = System.currentTimeMillis() - start;

        assertNotNull(result);
        assertFalse(result.hasErrors());
        assertTrue(elapsed < 5_000, nodeCount + "节点流程应在5秒内完成，实际: " + elapsed + "ms");
    }

    @Test
    public void testBenchmark_1000Nodes() throws Exception {
        int nodeCount = 1000;
        OptApiInfo apiInfo = buildSequentialFlow(nodeCount);
        DataOptContext context = createContext();

        long start = System.currentTimeMillis();
        DataOptResult result = bizOptFlow.run(apiInfo, context);
        long elapsed = System.currentTimeMillis() - start;

        assertNotNull(result);
        assertFalse(result.hasErrors());
        assertTrue(elapsed < 30_000, nodeCount + "节点流程应在30秒内完成，实际: " + elapsed + "ms");
    }

    @Test
    public void testConcurrency_100ParallelFlows() throws Exception {
        int concurrency = 100;
        OptApiInfo apiInfo = loadFlowFromJson("tc002_single_definedata.json");

        ExecutorService executor = Executors.newFixedThreadPool(concurrency);
        CountDownLatch latch = new CountDownLatch(concurrency);
        AtomicInteger successCount = new AtomicInteger(0);
        AtomicInteger errorCount = new AtomicInteger(0);

        for (int i = 0; i < concurrency; i++) {
            executor.submit(() -> {
                try {
                    DataOptContext ctx = new DataOptContext(Locale.CHINA);
                    DataOptResult r = bizOptFlow.run(apiInfo, ctx);
                    if (r != null && !r.hasErrors()) {
                        successCount.incrementAndGet();
                    } else {
                        errorCount.incrementAndGet();
                    }
                } catch (Exception e) {
                    errorCount.incrementAndGet();
                } finally {
                    latch.countDown();
                }
            });
        }

        assertTrue(latch.await(30, TimeUnit.SECONDS), "所有并发任务应在30秒内完成");
        executor.shutdown();

        assertEquals(concurrency, successCount.get(), "所有并发流程都应成功");
        assertEquals(0, errorCount.get(), "不应有错误");
    }

    private OptApiInfo buildLargeRangeFlow(int count) {
        String json = """
            {"nodes":[
              {"id":"start","type":"start","name":"开始","exceptionAsError":false,"logLevel":"info","callParams":{}},
              {"id":"data1","type":"defineData","name":"结果集","exceptionAsError":true,"logLevel":"info","callParams":{"jsonValue":"[]"}},
              {"id":"cycle1","type":"cycle","name":"范围循环","exceptionAsError":true,"logLevel":"info",
                "callParams":{"cycleType":"range","rangeBegin":"0","rangeEnd":"__END__","rangeStep":"1","maxLoopTimes":__MAX__}},
              {"id":"assign1","type":"assignment","name":"追加","exceptionAsError":true,"logLevel":"info",
                "callParams":{"assignType":"append","targetData":"data1","data":{"__type__":"template","value":{"v":"=cycle1"}}}},
              {"id":"finishCycle1","type":"finishCycle","name":"结束","exceptionAsError":false,"logLevel":"info","callParams":{}},
              {"id":"results","type":"results","name":"返回","exceptionAsError":false,"logLevel":"info","callParams":{"resultType":"model"}}
            ],"edges":[
              {"id":"e1","sourceNodeId":"start","targetNodeId":"data1","stepOrder":"1","edgeType":"T"},
              {"id":"e2","sourceNodeId":"data1","targetNodeId":"cycle1","stepOrder":"1","edgeType":"P"},
              {"id":"e3","sourceNodeId":"cycle1","targetNodeId":"assign1","stepOrder":"1","edgeType":"T"},
              {"id":"e4","sourceNodeId":"assign1","targetNodeId":"finishCycle1","stepOrder":"1","edgeType":"T"},
              {"id":"e5","sourceNodeId":"finishCycle1","targetNodeId":"results","stepOrder":"1","edgeType":"T"}
            ]}""";
        json = json.replace("__END__", String.valueOf(count));
        json = json.replace("__MAX__", String.valueOf(count + 1));
        return wrapApiInfo(com.alibaba.fastjson2.JSON.parseObject(json));
    }

    private OptApiInfo buildDeepNestedFlow(int depth, int perLayer) {
        StringBuilder sb = new StringBuilder();
        sb.append("{\"nodes\":[");
        sb.append("{\"id\":\"start\",\"type\":\"start\",\"name\":\"开始\",\"exceptionAsError\":false,\"logLevel\":\"info\",\"callParams\":{}},");
        sb.append("{\"id\":\"data1\",\"type\":\"defineData\",\"name\":\"结果集\",\"exceptionAsError\":true,\"logLevel\":\"info\",\"callParams\":{\"jsonValue\":\"[]\"}},");

        for (int d = 0; d < depth; d++) {
            sb.append("{\"id\":\"cycle").append(d).append("\",\"type\":\"cycle\",\"name\":\"循环").append(d)
              .append("\",\"exceptionAsError\":true,\"logLevel\":\"info\",\"callParams\":{\"cycleType\":\"range\",\"rangeBegin\":\"0\",\"rangeEnd\":\"")
              .append(perLayer).append("\",\"rangeStep\":\"1\"}},");
        }

        sb.append("{\"id\":\"assign\",\"type\":\"assignment\",\"name\":\"追加\",\"exceptionAsError\":true,\"logLevel\":\"info\",");
        sb.append("\"callParams\":{\"assignType\":\"append\",\"targetData\":\"data1\",\"data\":{\"__type__\":\"template\",\"value\":{\"v\":\"=cycle0\"}}}},");

        for (int d = 0; d < depth; d++) {
            sb.append("{\"id\":\"finish").append(d).append("\",\"type\":\"finishCycle\",\"name\":\"结束").append(d)
              .append("\",\"exceptionAsError\":false,\"logLevel\":\"info\",\"callParams\":{}},");
        }

        sb.append("{\"id\":\"results\",\"type\":\"results\",\"name\":\"返回\",\"exceptionAsError\":false,\"logLevel\":\"info\",\"callParams\":{\"resultType\":\"model\"}}");
        sb.append("],\"edges\":[");

        sb.append("{\"id\":\"e0\",\"sourceNodeId\":\"start\",\"targetNodeId\":\"data1\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");

        sb.append("{\"id\":\"ep0\",\"sourceNodeId\":\"data1\",\"targetNodeId\":\"cycle0\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");
        for (int d = 0; d < depth - 1; d++) {
            sb.append("{\"id\":\"ep").append(d + 1).append("\",\"sourceNodeId\":\"cycle").append(d)
              .append("\",\"targetNodeId\":\"cycle").append(d + 1).append("\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");
        }

        sb.append("{\"id\":\"ea\",\"sourceNodeId\":\"cycle").append(depth - 1)
          .append("\",\"targetNodeId\":\"assign\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");

        sb.append("{\"id\":\"ef0\",\"sourceNodeId\":\"assign\",\"targetNodeId\":\"finish0\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");
        for (int d = 0; d < depth - 1; d++) {
            sb.append("{\"id\":\"ef").append(d + 1).append("\",\"sourceNodeId\":\"finish").append(d)
              .append("\",\"targetNodeId\":\"finish").append(d + 1).append("\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");
        }

        sb.append("{\"id\":\"eLast\",\"sourceNodeId\":\"finish").append(depth - 1)
          .append("\",\"targetNodeId\":\"results\",\"stepOrder\":\"1\",\"edgeType\":\"T\"}");

        sb.append("]}");

        return wrapApiInfo(com.alibaba.fastjson2.JSON.parseObject(sb.toString()));
    }

    private OptApiInfo buildSequentialFlow(int nodeCount) {
        StringBuilder sb = new StringBuilder();
        sb.append("{\"nodes\":[");
        sb.append("{\"id\":\"start\",\"type\":\"start\",\"name\":\"开始\",\"exceptionAsError\":false,\"logLevel\":\"info\",\"callParams\":{}},");

        for (int i = 0; i < nodeCount; i++) {
            sb.append("{\"id\":\"data").append(i).append("\",\"type\":\"defineData\",\"name\":\"数据").append(i)
              .append("\",\"exceptionAsError\":true,\"logLevel\":\"info\",\"callParams\":{\"jsonValue\":\"")
              .append(i).append("\"}},");
        }

        sb.append("{\"id\":\"results\",\"type\":\"results\",\"name\":\"返回\",\"exceptionAsError\":false,\"logLevel\":\"info\",\"callParams\":{\"resultType\":\"model\"}}");
        sb.append("],\"edges\":[");

        sb.append("{\"id\":\"e0\",\"sourceNodeId\":\"start\",\"targetNodeId\":\"data0\",\"stepOrder\":\"1\",\"edgeType\":\"T\"},");
        for (int i = 0; i < nodeCount - 1; i++) {
            sb.append("{\"id\":\"e").append(i + 1).append("\",\"sourceNodeId\":\"data").append(i)
              .append("\",\"targetNodeId\":\"data").append(i + 1).append("\",\"stepOrder\":\"1\",\"edgeType\":\"P\"},");
        }
        sb.append("{\"id\":\"eLast\",\"sourceNodeId\":\"data").append(nodeCount - 1)
          .append("\",\"targetNodeId\":\"results\",\"stepOrder\":\"1\",\"edgeType\":\"P\"}");

        sb.append("]}");

        return wrapApiInfo(com.alibaba.fastjson2.JSON.parseObject(sb.toString()));
    }

    private OptApiInfo wrapApiInfo(JSONObject flowJson) {
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("test-perf");
        apiInfo.setOptName("Performance Test");
        apiInfo.setTopUnit("T0000001");
        apiInfo.setDataOptDescJson(flowJson);
        apiInfo.setExitWhenError(true);
        apiInfo.setLogLevel(1);
        return apiInfo;
    }
}
