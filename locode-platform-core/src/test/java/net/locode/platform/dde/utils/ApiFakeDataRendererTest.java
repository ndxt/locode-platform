package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class ApiFakeDataRendererTest {
    @Test
    void literalNullFieldsAndArrayPositionsSurviveNestedRendering() {
        JSONObject template = JSON.parseObject("""
            {"id":"1","flowInstId":null,"decision":null,"reviewedAt":null,
             "nested":{"value":null},"array":[null,{"value":null},null]}
            """);
        JSONObject result = (JSONObject) ApiFakeDataRenderer.render(template, new JSONObject());
        for (String field : new String[]{"flowInstId", "decision", "reviewedAt"}) {
            Assertions.assertTrue(result.containsKey(field));
            Assertions.assertNull(result.get(field));
        }
        Assertions.assertTrue(result.getJSONObject("nested").containsKey("value"));
        JSONArray array = result.getJSONArray("array");
        Assertions.assertEquals(3, array.size());
        Assertions.assertNull(array.get(0));
        Assertions.assertTrue(array.getJSONObject(1).containsKey("value"));
        Assertions.assertNull(array.get(2));
        Assertions.assertEquals(3, template.getJSONArray("array").size());
    }

    @Test
    void expressionsStillEvaluateAndComputedMissingValuesStillOmitFields() {
        JSONObject template = JSON.parseObject("""
            {"label":"Hello ${name}","quantity":"=quantity * 2",
             "literal":"@=quantity","optional":"=missing","decision":null}
            """);
        JSONObject context = JSONObject.of("name", "Alice", "quantity", 3);
        JSONObject result = (JSONObject) ApiFakeDataRenderer.render(template, context);
        Assertions.assertEquals("HelloAlice", result.getString("label"));
        Assertions.assertEquals(6, result.getIntValue("quantity"));
        Assertions.assertEquals("=quantity", result.getString("literal"));
        Assertions.assertFalse(result.containsKey("optional"));
        Assertions.assertTrue(result.containsKey("decision"));
    }

    @Test
    void loopsRetainRowEvaluationAndLiteralNullsInEachRow() {
        JSONObject template = JSON.parseObject("""
            {"#rows":{"id":"=id","decision":null,"nested":{"value":null}}}
            """);
        JSONObject context = JSONObject.of("rows", JSON.parseArray("[{\"id\":1},{\"id\":2}]"));
        JSONArray result = (JSONArray) ApiFakeDataRenderer.render(template, context);
        Assertions.assertEquals(2, result.size());
        for (int index = 0; index < result.size(); index++) {
            JSONObject row = result.getJSONObject(index);
            Assertions.assertEquals(index + 1, row.getIntValue("id"));
            Assertions.assertTrue(row.containsKey("decision"));
            Assertions.assertNull(row.get("decision"));
            Assertions.assertTrue(row.getJSONObject("nested").containsKey("value"));
        }
    }

    @Test
    void dynamicKeysAndMergedObjectsPreserveLiteralNulls() {
        JSONObject template = JSON.parseObject("""
            {"=field":null,"@merged":{"reviewedAt":null,"label":"${name}"}}
            """);
        JSONObject result = (JSONObject) ApiFakeDataRenderer.render(template,
                JSONObject.of("field", "decision", "name", "Alice"));
        Assertions.assertTrue(result.containsKey("decision"));
        Assertions.assertNull(result.get("decision"));
        Assertions.assertTrue(result.containsKey("reviewedAt"));
        Assertions.assertNull(result.get("reviewedAt"));
        Assertions.assertEquals("Alice", result.getString("label"));
    }

    @Test
    void expressionResultIsCopiedWithoutMutatingContext() {
        JSONObject value = JSON.parseObject("{\"decision\":null,\"id\":\"1\"}");
        JSONObject context = JSONObject.of("row", value);
        JSONObject result = (JSONObject) ApiFakeDataRenderer.render("=row", context);
        Assertions.assertEquals(value, result);
        Assertions.assertNotSame(value, result);
        Assertions.assertTrue(value.containsKey("decision"));
    }
}
