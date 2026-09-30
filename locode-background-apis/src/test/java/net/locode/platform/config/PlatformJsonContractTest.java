package net.locode.platform.config;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.mock.http.MockHttpOutputMessage;

import java.util.ArrayList;
import java.util.List;

class PlatformJsonContractTest {

    @Test
    void preservesDeclaredNullableMapFieldsInActualHttpOutput() throws Exception {
        JSONObject row = new JSONObject();
        row.put("id", "isolated-contract-row");
        row.put("flowInstId", null);
        row.put("decision", null);
        row.put("reviewedAt", null);
        JSONObject decoded = roundTrip(JSONObject.of("code", 0, "data", row)).getJSONObject("data");
        for (String key : List.of("flowInstId", "decision", "reviewedAt")) {
            Assertions.assertTrue(decoded.containsKey(key), key + " must retain explicit null");
            Assertions.assertNull(decoded.get(key));
        }
        Assertions.assertFalse(decoded.containsKey("undeclared"));
    }

    @Test
    void preservesNullAndOtherValuesInsidePaginatedContractRows() throws Exception {
        JSONObject row = JSONObject.of("quantity", 0, "accepted", false, "name", "");
        row.put("decision", null);
        JSONObject decoded = roundTrip(JSONObject.of("data", JSONObject.of("objList", List.of(row))));
        JSONObject actual = decoded.getJSONObject("data").getJSONArray("objList").getJSONObject(0);
        Assertions.assertTrue(actual.containsKey("decision"));
        Assertions.assertNull(actual.get("decision"));
        Assertions.assertEquals(0, actual.getIntValue("quantity"));
        Assertions.assertFalse(actual.getBooleanValue("accepted"));
        Assertions.assertEquals("", actual.getString("name"));
    }

    private JSONObject roundTrip(JSONObject body) throws Exception {
        List<HttpMessageConverter<?>> converters = new ArrayList<>();
        new PlatformWebMvcConfigurer().configureMessageConverters(converters);
        FastJsonHttpMessageConverter converter = (FastJsonHttpMessageConverter) converters.get(0);
        MockHttpOutputMessage output = new MockHttpOutputMessage();
        converter.write(body, MediaType.APPLICATION_JSON, output);
        return JSON.parseObject(output.getBodyAsString());
    }
}
