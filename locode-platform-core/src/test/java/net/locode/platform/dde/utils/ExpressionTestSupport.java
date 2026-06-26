package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.dictionary.ConstValueRepo;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

final class ExpressionTestSupport {

    private ExpressionTestSupport() {
    }

    static BizModel bizModel() {
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("userName", "Alice");
        bizModel.putDataSet("age", 18);
        bizModel.putDataSet("price", 12.5);
        bizModel.putDataSet("quantity", 4);
        bizModel.putDataSet("column1", 7);
        bizModel.putDataSet("column2", 5);
        bizModel.putDataSet("column3", "C3");
        bizModel.putDataSet("fieldName", "displayName");
        bizModel.putDataSet("city", "Nanjing");
        bizModel.putDataSet("score", 91);
        bizModel.putDataSet("user", JSON.parseObject("""
            {
              "name": "Alice",
              "age": 18,
              "active": true,
              "address": {"city": "Nanjing"}
            }
            """));
        bizModel.putDataSet("userList", JSON.parseArray("""
            [
              {"id": "U1", "name": "Alice"},
              {"id": "U2", "name": "Bob"}
            ]
            """));
        bizModel.putDataSet("orders", JSON.parseArray("""
            [
              {
                "id": "O1",
                "amount": 10,
                "items": [
                  {"sku": "A", "qty": 1},
                  {"sku": "B", "qty": 2}
                ]
              },
              {
                "id": "O2",
                "amount": 20,
                "items": [
                  {"sku": "C", "qty": 3}
                ]
              }
            ]
            """));
        bizModel.putDataSet("numbers", JSON.parseArray("[1,2,3,4]"));
        bizModel.putDataSet("code", "ORD0001");
        bizModel.putDataSet("dateText", "2026-06-23");
        bizModel.putDataSet("textFile", Map.of(
            ConstantValue.FILE_NAME, "plain.txt",
            ConstantValue.FILE_CONTENT, new ByteArrayInputStream("plain text".getBytes(StandardCharsets.UTF_8))
        ));
        bizModel.putStackData(ConstantValue.API_INFO_TAG, Map.of("topUnit", "T0000001"));
        bizModel.putStackData(ConstantValue.REQUEST_PARAMS_TAG, Map.of(ConstValueRepo.REQUEST_LOCAL_LANG, "zh_CN"));
        return bizModel;
    }

    static BizModelJSONTransform transform() {
        return new BizModelJSONTransform(bizModel());
    }

    static BizModelJSONTransform transform(BizModel bizModel) {
        return new BizModelJSONTransform(bizModel);
    }

    static OptNode node(JSONObject callParams) {
        return new OptNode(JSONObject.of(
            "id", "test-node",
            "type", "test",
            "name", "test",
            "callParams", callParams
        ));
    }

    static JSONObject jsonObject(String json) {
        return JSON.parseObject(json);
    }

    static JSONArray jsonArray(String json) {
        return JSON.parseArray(json);
    }

    static JSONObject callParams(String name, Object value) {
        return JSONObject.of(name, value);
    }

    static Object param(String name, Object value) {
        return OptNodeParamUtil.getParam(node(callParams(name, value)), transform(), name);
    }

    static Object expression(String expression) {
        return transform().attainExpressionValue(expression);
    }

    static List<?> asList(Object value) {
        return (List<?>) value;
    }

    static Map<?, ?> asMap(Object value) {
        return (Map<?, ?>) value;
    }
}
