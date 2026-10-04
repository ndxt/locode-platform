package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class McpToolBuilderTest {
    @Test
    void asyncModeComesFromNativeDefinitionInBothCatalogAndDetails() {
        JSONObject row = JSONObject.of("optApiId", "async-api", "taskType", "P", "asyncRun", true,
            "extProps", JSONObject.of("asyncRun", false, "x-agent", JSONObject.of("execution", JSONObject.of("effect", "write"))));
        Assertions.assertTrue(McpToolBuilder.buildSummary(row).getJSONObject("_meta").getBooleanValue("asyncRun"));
        Assertions.assertTrue(McpToolBuilder.buildFull(row).getJSONObject("_meta").getBooleanValue("asyncRun"));
        for (Object value : new Object[]{true, "T", "true", 1}) {
            row.put("asyncRun", value);
            Assertions.assertTrue(McpToolBuilder.buildFull(row).getJSONObject("_meta").getBooleanValue("asyncRun"), String.valueOf(value));
        }
        for (Object value : new Object[]{false, "F", "false", 0, null}) {
            row.put("asyncRun", value);
            Assertions.assertFalse(McpToolBuilder.buildSummary(row).getJSONObject("_meta").getBooleanValue("asyncRun"), String.valueOf(value));
        }
        row.put("asyncRun", false);
        row.getJSONObject("extProps").put("asyncRun", true);
        Assertions.assertFalse(McpToolBuilder.buildFull(row).getJSONObject("_meta").getBooleanValue("asyncRun"));
        row.remove("asyncRun");
        Assertions.assertFalse(McpToolBuilder.buildSummary(row).getJSONObject("_meta").getBooleanValue("asyncRun"));
    }

    @Test
    void summaryIdentifiesTheAuthorizedResourceWithoutExposingFullContract() {
        JSONObject row = JSONObject.of("optApiId", "api-full-stable-id", "applicationId", "app",
            "topUnit", "tenant", "moduleId", "module", "taskType", "P", "definitionDigest", "digest",
            "extProps", JSON.parseObject("""
                {"x-agent":{"execution":{"effect":"read"}},
                 "params":[{"paramName":"secretInput","type":"string"}]}
                """));
        JSONObject summary = McpToolBuilder.buildSummary(row);
        JSONObject meta = summary.getJSONObject("_meta");
        Assertions.assertEquals("api-full-stable-id", meta.getString("optApiId"));
        Assertions.assertEquals("app", meta.getString("applicationId"));
        Assertions.assertEquals("tenant", meta.getString("topUnit"));
        Assertions.assertEquals("module", meta.getString("moduleId"));
        Assertions.assertEquals("digest", meta.getString("definitionDigest"));
        Assertions.assertEquals("read", meta.getJSONObject("execution").getString("effect"));
        Assertions.assertFalse(summary.containsKey("inputSchema"));
        Assertions.assertFalse(meta.containsKey("inputBindings"));
        Assertions.assertFalse(meta.containsKey("runUrl"));
        row.put("taskType", "G");
        row.remove("extProps");
        Assertions.assertEquals("unknown", McpToolBuilder.buildSummary(row).getJSONObject("_meta")
            .getJSONObject("execution").getString("effect"));
    }

    private JSONObject tool(String method, String extProps) {
        return McpToolBuilder.buildFull(JSONObject.of("optApiId", "api-123", "optName", "test",
            "taskType", method, "applicationId", "app", "routeUrl", "/test", "extProps", JSON.parseObject(extProps)));
    }

    @Test
    void readsGatewayNamesAndParameterMapsWithoutInventingMissingItems() {
        JSONObject tool = tool("P", """
            {"params":[{"name":"purpose","type":"string","required":true,"note":"Purpose"},
              {"name":"lines","type":"array","required":true}]}
            """);
        JSONObject schema = tool.getJSONObject("inputSchema");
        Assertions.assertEquals(JSONArray.of("purpose", "lines"), schema.getJSONArray("required"));
        Assertions.assertEquals("Purpose", schema.getJSONObject("properties").getJSONObject("purpose").getString("description"));
        Assertions.assertTrue(schema.getJSONObject("properties").getJSONObject("lines").getJSONObject("items").isEmpty());
        Assertions.assertTrue(tool.getJSONObject("_meta").getJSONArray("contractWarnings").contains("MISSING_ARRAY_ITEMS:lines"));
        Assertions.assertFalse(tool.containsKey("outputSchema"));
        JSONObject mapTool = tool("G", "{\"params\":{\"fromDate\":\"Inclusive start\",\"toDate\":\"Exclusive end\"}}");
        Assertions.assertEquals(2, mapTool.getJSONObject("inputSchema").getJSONObject("properties").size());
    }

    @Test
    void preservesBodyObjectsArraysAndValidationConstraints() {
        String metadata = """
            {"params":[{"paramName":"filter","paramIn":"query","type":"string"},
              {"paramName":"token","paramIn":"header","required":true},
              {"paramName":"id","paramIn":"path","type":"integer","minimum":1}],
             "requestBody":{"required":true,"schema":{"type":"object","additionalProperties":false,
               "required":["lines"],"properties":{"lines":{"type":"array","minItems":1,"items":{
                 "type":"object","required":["quantity"],"properties":{"quantity":{"type":"number",
                   "exclusiveMinimum":0,"multipleOf":0.01}}}}}}},
             "responses":[{"statusCode":"400","schema":{"type":"string"}},
               {"statusCode":"200","schema":{"type":"object","properties":{"code":{"type":"integer"}}}}]}
            """;
        JSONObject source = JSON.parseObject(metadata);
        JSONObject row = JSONObject.of("optApiId", "api", "taskType", "P", "extProps", source);
        JSONObject result = McpToolBuilder.buildFull(row);
        JSONObject schema = result.getJSONObject("inputSchema");
        Assertions.assertFalse(schema.getJSONObject("properties").containsKey("token"));
        Assertions.assertEquals(JSONArray.of("id", "body"), schema.getJSONArray("required"));
        JSONObject body = schema.getJSONObject("properties").getJSONObject("body");
        Assertions.assertEquals(source.getJSONObject("requestBody").getJSONObject("schema"), body);
        Assertions.assertEquals("object", result.getJSONObject("outputSchema").getString("type"));
        Assertions.assertEquals(true, result.getJSONObject("_meta").getJSONObject("inputBindings").getJSONObject("body").getBoolean("wholeBody"));
        body.put("title", "changed");
        Assertions.assertFalse(source.getJSONObject("requestBody").getJSONObject("schema").containsKey("title"));
    }

    @Test
    void preservesNestedObjectParametersAndFalseDefaults() {
        JSONObject result = tool("G", """
            {"params":[{"paramName":"options","type":"object","required":["active"],
              "properties":{"active":{"type":"boolean"}},"additionalProperties":false},
              {"paramName":"active","type":"boolean","defaultValue":false},
              {"paramName":"quantity","type":"number","multipleOf":0.01,"exclusiveMinimum":0}]}
            """);
        JSONObject fields = result.getJSONObject("inputSchema").getJSONObject("properties");
        Assertions.assertEquals("object", fields.getJSONObject("options").getString("type"));
        Assertions.assertEquals(JSONArray.of("active"), fields.getJSONObject("options").getJSONArray("required"));
        Assertions.assertEquals(false, fields.getJSONObject("active").getBoolean("default"));
        Assertions.assertEquals(0.01, fields.getJSONObject("quantity").getDoubleValue("multipleOf"));
    }

    @Test
    void explicitReadEffectOverridesPostHintAndWriteDoesNotImplyIdempotency() {
        JSONObject read = tool("P", "{\"x-agent\":{\"execution\":{\"effect\":\"read\"}}}");
        Assertions.assertTrue(read.getJSONObject("annotations").getBooleanValue("readOnlyHint"));
        JSONObject write = tool("G", "{\"x-agent\":{\"execution\":{\"effect\":\"write\"}}}");
        Assertions.assertFalse(write.getJSONObject("annotations").getBooleanValue("readOnlyHint"));
        Assertions.assertFalse(write.getJSONObject("annotations").getBooleanValue("idempotentHint"));
    }

    @Test
    void conflictingBodyArgumentCannotSilentlyDropADeclaredParameter() {
        Assertions.assertThrows(ObjectException.class, () -> tool("P", """
            {"params":[{"paramName":"body","paramIn":"query","type":"string"}],
             "requestBody":{"required":true,"schema":{"type":"object"}}}
            """));
    }

    @Test
    void scopedGatewayAliasPreservesTheCompleteRouteAndStableRunEndpoint() {
        JSONObject row = JSONObject.of("optApiId", "orders-api", "applicationId", "AppCase",
            "taskType", "G", "routeUrl", "/appcase/orders");
        JSONObject full = McpToolBuilder.buildFull(row);
        Assertions.assertEquals("/dde/gateway/AppCase/appcase/orders",
            full.getJSONObject("_meta").getString("gatewayUrl"));
        Assertions.assertEquals("/dde/run/orders-api", full.getJSONObject("_meta").getString("runUrl"));
        Assertions.assertTrue(full.getString("description").contains("/dde/gateway/AppCase/appcase/orders"));
        Assertions.assertTrue(McpToolBuilder.buildSummary(row).getString("description")
            .contains("/dde/gateway/AppCase/appcase/orders"));

        row.remove("applicationId");
        JSONObject withoutApplication = McpToolBuilder.buildFull(row);
        Assertions.assertNull(withoutApplication.getJSONObject("_meta").getString("gatewayUrl"));
        Assertions.assertFalse(withoutApplication.getString("description").contains("/dde/gateway/"));
    }

}
