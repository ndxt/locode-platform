package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Set;

class PilotToolContractTest {
    @Test
    void sixPreparedContractsProduceCompleteToolsWithoutEnablingWrites() throws Exception {
        JSONObject bundle;
        try (var input = getClass().getResourceAsStream("/business-assistant/p0-pilot-contracts.json")) {
            Assertions.assertNotNull(input);
            bundle = JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8));
        }
        JSONArray artifacts = bundle.getJSONArray("artifacts");
        Assertions.assertEquals(6, artifacts.size());
        Set<String> reads = Set.of("b1a109e628c7", "77d4ab11d98e");
        for (Object value : artifacts) {
            JSONObject artifact = (JSONObject) value;
            String id = artifact.getString("optApiId");
            JSONObject ext = artifact.getJSONObject("extProps");
            JSONObject tool = McpToolBuilder.buildFull(JSONObject.of("optApiId", id,
                "taskType", "b1a109e628c7".equals(id) ? "G" : "P", "extProps", ext));
            Assertions.assertTrue(tool.getJSONObject("_meta").getJSONArray("contractWarnings").isEmpty(), id);
            Assertions.assertEquals(reads.contains(id), tool.getJSONObject("annotations").getBooleanValue("readOnlyHint"), id);
            Assertions.assertFalse(ext.getJSONObject("x-agent").getJSONObject("admission").getBooleanValue("assistantWriteEnabled"));
            JSONObject output = tool.getJSONObject("outputSchema").getJSONObject("properties");
            Assertions.assertEquals(0, output.getJSONObject("code").getIntValue("const"));
            Assertions.assertNotNull(output.getJSONObject("data").getString("type"));
            JSONObject input = tool.getJSONObject("inputSchema");
            Assertions.assertEquals(ext.getJSONArray("params").size(), input.getJSONArray("required").size());
            if ("56efbc810574".equals(id)) {
                JSONObject lines = input.getJSONObject("properties").getJSONObject("lines");
                Assertions.assertEquals(1, lines.getIntValue("minItems"));
                Assertions.assertEquals(3, lines.getJSONObject("items").getJSONArray("required").size());
                Assertions.assertEquals("number", lines.getJSONObject("items").getJSONObject("properties").getJSONObject("quantity").getString("type"));
            }
            if ("b1a109e628c7".equals(id)) {
                Assertions.assertEquals("array", output.getJSONObject("data").getString("type"));
                Assertions.assertEquals("date", input.getJSONObject("properties").getJSONObject("fromDate").getString("format"));
            }
        }
    }
}
