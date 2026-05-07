package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

public class BizOptFlowParameterRelyTest extends BizOptFlowTestBase {

    @Test
    public void testTC706_ParameterRelyJoin() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc706_parameter_rely.json");
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors(), "参数依赖流程不应该有错误");
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType(), "返回类型应该是数据集");

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        System.out.println(JSON.toJSONString(bizData));
        assertNotNull(bizData);

        List<?> d1 = (List<?>) bizData.get("d1");
        assertNotNull(d1, "d1 数据集应存在");
        assertEquals(3, d1.size(), "d1 应有 3 条记录");

        List<?> d2 = (List<?>) bizData.get("d2");
        assertNotNull(d2, "d2 数据集应存在");
        assertEquals(3, d2.size(), "d2 应有 3 条记录");

        List<?> join1 = (List<?>) bizData.get("join1");
        assertNotNull(join1, "join1 数据集应存在");

        assertEquals(3, join1.size(), "inner join 按 dept 匹配应得到 3 条结果（HR×1 + IT×2）");

        Map<?, ?> first = (Map<?, ?>) join1.get(0);
        assertTrue(first.containsKey("name"), "join 结果应包含左表字段 name");
        assertTrue(first.containsKey("salary"), "join 结果应包含右表字段 salary");
        assertTrue(first.containsKey("dept"), "join 结果应包含连接键 dept");
    }

    @Test
    public void testTC706_ParameterRelyParallelExecution() throws Exception {
        String json = """
            {"nodes":[
              {"id":"start","type":"start","name":"开始","exceptionAsError":false,"logLevel":"info","callParams":{}},
              {"id":"d1","type":"defineData","name":"数据1","exceptionAsError":true,"logLevel":"info",
                "callParams":{"jsonValue":"[{\\"x\\":1},{\\"x\\":2}]"}},
              {"id":"d2","type":"defineData","name":"数据2","exceptionAsError":true,"logLevel":"info",
                "callParams":{"jsonValue":"[{\\"y\\":10},{\\"y\\":20}]"}},
              {"id":"assign1","type":"assignment","name":"合并d1到d2","exceptionAsError":true,"logLevel":"info",
                "callParams":{"assignType":"assign","targetData":"d1",
                  "data":{"__type__":"template","value":{"count_d2":"=d2"}}}},
              {"id":"results","type":"results","name":"返回","exceptionAsError":false,"logLevel":"info",
                "callParams":{"resultType":"model"}}
            ],"edges":[
              {"id":"e1","sourceNodeId":"start","targetNodeId":"d1","stepOrder":"1","edgeType":"P"},
              {"id":"e2","sourceNodeId":"start","targetNodeId":"d2","stepOrder":"1","edgeType":"P"},
              {"id":"e3","sourceNodeId":"d1","targetNodeId":"assign1","stepOrder":"1","edgeType":"P"},
              {"id":"e4","sourceNodeId":"d2","targetNodeId":"assign1","stepOrder":"1","edgeType":"P"},
              {"id":"e5","sourceNodeId":"assign1","targetNodeId":"results","stepOrder":"1","edgeType":"T"}
            ]}""";

        OptApiInfo apiInfo = wrapApiInfo(com.alibaba.fastjson2.JSON.parseObject(json));
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors());
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType());

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> d2 = (List<?>) bizData.get("d2");
        assertNotNull(d2, "d2 应独立存在");
        assertEquals(2, d2.size(), "d2 应有 2 条记录");
    }

    @Test
    public void testTC706_ThreeWayParameterRely() throws Exception {
        String json = """
            {"nodes":[
              {"id":"start","type":"start","name":"开始","exceptionAsError":false,"logLevel":"info","callParams":{}},
              {"id":"d1","type":"defineData","name":"数据1","exceptionAsError":true,"logLevel":"info",
                "callParams":{"jsonValue":"[{\\"id\\":1,\\"name\\":\\"A\\"}]"}},
              {"id":"d2","type":"defineData","name":"数据2","exceptionAsError":true,"logLevel":"info",
                "callParams":{"jsonValue":"[{\\"id\\":1,\\"score\\":85}]"}},
              {"id":"d3","type":"defineData","name":"数据3","exceptionAsError":true,"logLevel":"info",
                "callParams":{"jsonValue":"[{\\"id\\":1,\\"grade\\":\\"B\\"}]"}},
              {"id":"join1","type":"join","name":"三路合并","exceptionAsError":true,"logLevel":"info",
                "callParams":{
                  "data":{"__type__":"variable","value":"d1"},
                  "data2":{"__type__":"variable","value":"d2"},
                  "joinType":"inner",
                  "primaryKeyMap":{"__type__":"list-as-map","value":[{"key":"id","value":"id"}]}
                }},
              {"id":"join2","type":"join","name":"再合并d3","exceptionAsError":true,"logLevel":"info",
                "callParams":{
                  "data":{"__type__":"variable","value":"join1"},
                  "data2":{"__type__":"variable","value":"d3"},
                  "joinType":"inner",
                  "primaryKeyMap":{"__type__":"list-as-map","value":[{"key":"id","value":"id"}]}
                }},
              {"id":"results","type":"results","name":"返回","exceptionAsError":false,"logLevel":"info",
                "callParams":{"resultType":"model"}}
            ],"edges":[
              {"id":"e1","sourceNodeId":"start","targetNodeId":"d1","stepOrder":"1","edgeType":"P"},
              {"id":"e2","sourceNodeId":"start","targetNodeId":"d2","stepOrder":"1","edgeType":"P"},
              {"id":"e3","sourceNodeId":"start","targetNodeId":"d3","stepOrder":"1","edgeType":"P"},
              {"id":"e4","sourceNodeId":"d1","targetNodeId":"join1","stepOrder":"1","edgeType":"P"},
              {"id":"e5","sourceNodeId":"d2","targetNodeId":"join1","stepOrder":"1","edgeType":"P"},
              {"id":"e6","sourceNodeId":"join1","targetNodeId":"join2","stepOrder":"1","edgeType":"P"},
              {"id":"e7","sourceNodeId":"d3","targetNodeId":"join2","stepOrder":"1","edgeType":"P"},
              {"id":"e8","sourceNodeId":"join2","targetNodeId":"results","stepOrder":"1","edgeType":"T"}
            ]}""";

        OptApiInfo apiInfo = wrapApiInfo(com.alibaba.fastjson2.JSON.parseObject(json));
        DataOptContext context = createContext();

        DataOptResult result = bizOptFlow.run(apiInfo, context);

        assertNotNull(result);
        assertFalse(result.hasErrors());
        assertEquals(DataOptResult.RETURN_OPT_DATA, result.getResultType());

        Map<String, Object> bizData = (Map<String, Object>) result.getResultData();
        List<?> join2 = (List<?>) bizData.get("join2");
        assertNotNull(join2, "join2 数据集应存在");
        assertEquals(1, join2.size(), "三路 inner join 应得到 1 条结果");

        Map<?, ?> row = (Map<?, ?>) join2.get(0);
        assertEquals("A", row.get("name"), "应包含 d1 的 name 字段");
        assertEquals(85, ((Number) row.get("score")).intValue(), "应包含 d2 的 score 字段");
        assertEquals("B", row.get("grade"), "应包含 d3 的 grade 字段");
    }

    private OptApiInfo wrapApiInfo(com.alibaba.fastjson2.JSONObject flowJson) {
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("test-param-rely");
        apiInfo.setOptName("Parameter Rely Test");
        apiInfo.setTopUnit("T0000001");
        apiInfo.setDataOptDescJson(flowJson);
        apiInfo.setExitWhenError(true);
        apiInfo.setLogLevel(1);
        return apiInfo;
    }
}
