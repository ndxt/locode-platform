package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class ApiDefinitionDigestTest {
    @Test
    void canonicalizesObjectKeysButPreservesArrayOrder() {
        JSONObject first = JSONObject.of("optApiId", "api", "extProps", "{\"z\":1,\"a\":{\"b\":2,\"a\":1}}");
        JSONObject second = JSONObject.of("optApiId", "api", "extProps", JSONObject.parseObject("{\"a\":{\"a\":1,\"b\":2},\"z\":1}"));
        Assertions.assertEquals(ApiDefinitionDigest.compute(first), ApiDefinitionDigest.compute(second));
        first.put("dataOptDescJson", "{\"nodes\":[1,2]}");
        second.put("dataOptDescJson", "{\"nodes\":[2,1]}");
        Assertions.assertNotEquals(ApiDefinitionDigest.compute(first), ApiDefinitionDigest.compute(second));
    }

    @Test
    void preservesExplicitNullsInPublishedGraphOptions() {
        JSONObject omitted = JSONObject.of("dataOptDescJson", "{\"params\":{}}");
        JSONObject explicitNull = JSONObject.of("dataOptDescJson", "{\"params\":{\"filter\":null}}");
        Assertions.assertNotEquals(ApiDefinitionDigest.compute(omitted), ApiDefinitionDigest.compute(explicitNull));
        omitted.put("optDesc", null);
        Assertions.assertEquals(ApiDefinitionDigest.compute(JSONObject.of("dataOptDescJson", "{\"params\":{}}")),
            ApiDefinitionDigest.compute(omitted));
    }

    @Test
    void ignoresPublicationClockButTracksExecutionOptions() {
        JSONObject row = JSONObject.of("optApiId", "api");
        String before = ApiDefinitionDigest.compute(row);
        row.put("publishTime", "later");
        Assertions.assertEquals(before, ApiDefinitionDigest.compute(row));
        row.put("asyncRun", true);
        Assertions.assertNotEquals(before, ApiDefinitionDigest.compute(row));
    }
}
