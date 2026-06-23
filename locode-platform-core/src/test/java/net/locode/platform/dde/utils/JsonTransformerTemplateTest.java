package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.json.JSONTransformer;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static net.locode.platform.dde.utils.ExpressionTestSupport.*;
import static org.junit.jupiter.api.Assertions.*;

class JsonTransformerTemplateTest {

    @Test
    void stringValuesSupportLiteralExpressionJsonPathAndTemplateModes() {
        BizModelJSONTransform transform = transform();

        assertNull(JSONTransformer.transformer("", transform));
        assertEquals("=not expression", JSONTransformer.transformer("@=not expression", transform));
        assertEquals(50.0, JSONTransformer.transformer("=price * quantity", transform));
        assertEquals("Alice", JSONTransformer.transformer("#$.user.name", transform));
        assertEquals("HelloAlice, next=ORD0002",
            JSONTransformer.transformer("Hello ${userName}, next=${nextValue(code)}", transform));
    }

    @Test
    void equalsPrefixControlsWhetherTemplateReturnsTextOrRawExpressionValue() {
        BizModelJSONTransform transform = transform();

        assertEquals("price * quantity", JSONTransformer.transformer("price * quantity", transform));
        assertEquals("50.0", JSONTransformer.transformer("${price * quantity}", transform));

        Object total = JSONTransformer.transformer("=price * quantity", transform);
        assertInstanceOf(Number.class, total);
        assertEquals(50.0, ((Number) total).doubleValue(), 0.0001);

        Object users = JSONTransformer.transformer("=userList", transform);
        assertInstanceOf(JSONArray.class, users);
        assertEquals("Alice", ((JSONArray) users).getJSONObject(0).getString("name"));
    }

    @Test
    void hashPrefixControlsJsonPathExtractionWhilePlainTextStaysLiteral() {
        BizModelJSONTransform transform = transform();

        assertEquals("user.name", JSONTransformer.transformer("user.name", transform));
        assertEquals("Alice", JSONTransformer.transformer("#user.name", transform));
        assertEquals("Alice", JSONTransformer.transformer("#$.user.name", transform));
    }

    @Test
    void objectKeysSupportDynamicNamesMergingAndNullRemoval() {
        JSONObject template = jsonObject("""
            {
              "=fieldName": "${userName}",
              "@merged": {
                "city": "${city}",
                "age": "=age"
              },
              "@literalKey": "@literalValue",
              "removeMe": "=missingValue",
              "keep": "ok"
            }
            """);

        JSONObject result = (JSONObject) JSONTransformer.transformer(template, transform());

        assertEquals("Alice", result.getString("displayName"));
        assertEquals("Nanjing", result.getString("city"));
        assertEquals(18, result.getIntValue("age"));
        assertEquals("literalValue", result.getString("literalKey"));
        assertFalse(result.containsKey("removeMe"));
        assertEquals("ok", result.getString("keep"));
    }

    @Test
    void loopKeyReturnsArrayAndExposesCurrentRowRootAndRowCounters() {
        JSONObject template = jsonObject("""
            {
              "#orders": {
                "line": "${__row_index + 1}/${__row_count}:${id}:${__.user.name}",
                "amount": "=amount"
              }
            }
            """);

        Object result = JSONTransformer.transformer(template, transform());

        assertInstanceOf(JSONArray.class, result);
        JSONArray rows = (JSONArray) result;
        assertEquals(2, rows.size());
        assertEquals("1/2:O1:Alice", rows.getJSONObject(0).getString("line"));
        assertEquals(10, rows.getJSONObject(0).getIntValue("amount"));
        assertEquals("2/2:O2:Alice", rows.getJSONObject(1).getString("line"));
    }

    @Test
    void nestedLoopsExposeParentRows() {
        JSONObject template = jsonObject("""
            {
              "#orders": {
                "orderId": "${id}",
                "items": {
                  "#items": {
                    "orderId": "${..id}",
                    "sku": "${sku}",
                    "index": "=__row_index",
                    "count": "=__row_count"
                  }
                }
              }
            }
            """);

        JSONArray orders = (JSONArray) JSONTransformer.transformer(template, transform());

        JSONObject firstOrder = orders.getJSONObject(0);
        JSONArray firstItems = firstOrder.getJSONArray("items");
        assertEquals("O1", firstOrder.getString("orderId"));
        assertEquals(".", firstItems.getJSONObject(0).getString("orderId"));
        assertEquals("A", firstItems.getJSONObject(0).getString("sku"));
        assertNumber(0, firstItems.getJSONObject(0).get("index"));
        assertNumber(2, firstItems.getJSONObject(0).get("count"));
    }

    @Test
    void loopValueDotReturnsCurrentItemsDirectly() {
        JSONObject template = jsonObject("""
            {"#userList": "."}
            """);

        JSONArray result = (JSONArray) JSONTransformer.transformer(template, transform());

        assertEquals(2, result.size());
        assertEquals("U1", result.getJSONObject(0).getString("id"));
        assertEquals("Alice", result.getJSONObject(0).getString("name"));
    }

    @Test
    void arraysAreTransformedRecursivelyAndNullElementsAreSkipped() {
        JSONArray template = jsonArray("""
            [
              "${userName}",
              "=age + 1",
              "",
              {"city": "${city}"}
            ]
            """);

        JSONArray result = (JSONArray) JSONTransformer.transformer(template, transform());

        assertEquals(3, result.size());
        assertEquals("Alice", result.get(0));
        assertEquals(19L, result.get(1));
        assertEquals(Map.of("city", "Nanjing"), result.get(2));
    }

    private void assertNumber(double expected, Object actual) {
        assertInstanceOf(Number.class, actual);
        assertEquals(expected, ((Number) actual).doubleValue(), 0.0001);
    }
}
