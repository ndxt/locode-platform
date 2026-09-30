package net.locode.platform.framework.common;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.filter.SimplePropertyPreFilter;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;

class HttpJsonNullContractTest {
    @Test
    void reviewedDigestDistinguishesNullFromMissingWithoutDefaultingValues() {
        JSONObject row = row();
        String explicit = PublicationDigest.digest(row);
        row.remove("decision");
        Assertions.assertNotEquals(explicit, PublicationDigest.digest(row));
        row.put("decision", null);
        Assertions.assertEquals(explicit, PublicationDigest.digest(row));
    }

    @Test
    void rawDdeAndRawJsonOutputsPreserveDeclaredNulls() throws Exception {
        for (Object body : List.of(row(), ResponseData.makeResponseData(row()))) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            JsonResultUtils.writeOriginalObject(body, response);
            JSONObject actual = JSON.parseObject(response.getContentAsString());
            assertRow(body instanceof ResponseData ? actual.getJSONObject("data") : actual);
        }
    }

    @Test
    void wrappedAndFilteredResponseSerializationPreservesDeclaredNulls() {
        ResponseData body = ResponseData.makeResponseData(JSONObject.of("objList", List.of(row())));
        JSONObject actual = JSON.parseObject(body.toJSONString());
        assertRow(actual.getJSONObject("data").getJSONArray("objList").getJSONObject(0));
        SimplePropertyPreFilter filter = new SimplePropertyPreFilter();
        filter.getExcludes().add("privateField");
        actual = JSON.parseObject(body.toJSONString(filter));
        assertRow(actual.getJSONObject("data").getJSONArray("objList").getJSONObject(0));
        Assertions.assertFalse(actual.getJSONObject("data").getJSONArray("objList")
                .getJSONObject(0).containsKey("privateField"));
    }

    private JSONObject row() {
        JSONObject row = JSONObject.of("id", "contract", "quantity", 0, "active", false,
                "name", "", "privateField", "filtered");
        row.put("flowInstId", null);
        row.put("decision", null);
        row.put("reviewedAt", null);
        return row;
    }

    private void assertRow(JSONObject row) {
        for (String key : List.of("flowInstId", "decision", "reviewedAt")) {
            Assertions.assertTrue(row.containsKey(key), key);
            Assertions.assertNull(row.get(key));
        }
        Assertions.assertFalse(row.containsKey("undeclared"));
        Assertions.assertEquals(0, row.getIntValue("quantity"));
        Assertions.assertFalse(row.getBooleanValue("active"));
        Assertions.assertEquals("", row.getString("name"));
    }
}
