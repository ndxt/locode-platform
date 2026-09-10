package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DdeActionContractMapperTest {

    @Test
    void readsPublishedLegacyNamedParameterMaps() {
        OptApiInfo api = new OptApiInfo();
        api.setExtProps(JSONObject.parseObject("{\"params\":[{\"pageNo\":{\"type\":\"number\"},\"caseId\":{\"type\":\"string\",\"required\":true}}]}"));
        JSONArray parameters = new DdeActionContractMapper().toContract(api).getJSONArray("parameters");
        assertEquals(2, parameters.size());
        assertTrue(parameters.stream().map(item -> (JSONObject) item)
                .anyMatch(item -> "caseId".equals(item.getString("id")) && item.getBooleanValue("required")));
        assertFalse(api.getExtProps().toJSONString().contains("paramName"));
    }

    @Test
    void mapsParamsBodyAndResponsesWithoutCopyingExecutorGraph() {
        JSONObject extProps = new JSONObject()
                .fluentPut("params", new JSONArray()
                        .fluentAdd(new JSONObject().fluentPut("paramName", "orderNo")
                                .fluentPut("required", true).fluentPut("type", "string"))
                        .fluentAdd(new JSONObject().fluentPut("paramName", "topUnit")
                                .fluentPut("paramIn", "header").fluentPut("type", "string")))
                .fluentPut("requestBody", new JSONObject()
                        .fluentPut("schema", new JSONObject()
                                .fluentPut("type", "object")
                                .fluentPut("required", new JSONArray().fluentAdd("comment"))
                                .fluentPut("properties", new JSONObject()
                                        .fluentPut("comment", new JSONObject().fluentPut("type", "string")))))
                .fluentPut("responses", new JSONArray().fluentAdd(new JSONObject()
                        .fluentPut("statusCode", "200")
                        .fluentPut("schema", new JSONObject().fluentPut("type", "object"))));
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("API_ORDER_SUBMIT");
        api.setExtProps(extProps);
        api.setDataOptDescJson(new JSONObject().fluentPut("nodes", new JSONArray()));

        JSONObject contract = new DdeActionContractMapper().toContract(api);

        assertEquals(3, contract.getJSONArray("parameters").size());
        assertEquals("comment", contract.getJSONArray("parameters").getJSONObject(2).getString("id"));
        assertTrue(contract.getJSONArray("parameters").getJSONObject(2).getBooleanValue("required"));
        assertEquals(1, contract.getJSONArray("responses").size());
        assertFalse(contract.containsKey("dataOptDescJson"));
    }

    @Test
    void checksOnlyDeclaredTypeCompatibility() {
        assertTrue(DdeActionContractMapper.isTypeCompatible("objectKey", "string"));
        assertTrue(DdeActionContractMapper.isTypeCompatible("integer", "number"));
        assertFalse(DdeActionContractMapper.isTypeCompatible("boolean", "integer"));
    }
}
