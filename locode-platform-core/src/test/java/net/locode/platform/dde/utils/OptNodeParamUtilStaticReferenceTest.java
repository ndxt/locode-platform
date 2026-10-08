package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Map;

class OptNodeParamUtilStaticReferenceTest {

    @ParameterizedTest
    @ValueSource(strings = {"template", "variable", "variable-template", "json-string-template"})
    void recognizesRuntimeWrappersWithoutValidatingTheirValue(String type) {
        JSONObject absent = JSONObject.of("__type__", type);
        JSONObject empty = JSONObject.of("__type__", type, "value", "");
        JSONObject malformed = JSONObject.of("__type__", type, "value", "${unclosed");
        JSONObject structured = JSONObject.of("__type__", type, "value", JSONArray.of(JSONObject.of("id", "REF")));

        for (JSONObject value : new JSONObject[]{absent, empty, malformed, structured}) {
            Assertions.assertTrue(OptNodeParamUtil.isRuntimeParameter(value));
            Assertions.assertTrue(OptNodeParamUtil.isOpaqueParameter(value));
            Assertions.assertFalse(OptNodeParamUtil.isStaticReference(value));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"json-string", "list-as-map"})
    void treatsStructureConvertingWrappersAsOpaqueWithoutUnwrapping(String type) {
        JSONObject value = JSONObject.of("__type__", type, "value", "{not-valid-json");
        String before = value.toJSONString();

        Assertions.assertFalse(OptNodeParamUtil.isRuntimeParameter(value));
        Assertions.assertTrue(OptNodeParamUtil.isOpaqueParameter(value));
        Assertions.assertFalse(OptNodeParamUtil.isStaticReference(value));
        Assertions.assertEquals(before, value.toJSONString());
    }

    @ParameterizedTest
    @ValueSource(strings = {"unknown", "function", "expression", "constant", "raw", "fileId", "filePath", "", "TEMPLATE"})
    void doesNotPromoteDefaultRawWrappersToRuntimeExpressions(String type) {
        JSONObject value = JSONObject.of("__type__", type, "value", "${missing");

        Assertions.assertFalse(OptNodeParamUtil.isRuntimeParameter(value));
        Assertions.assertFalse(OptNodeParamUtil.isOpaqueParameter(value));
        Assertions.assertFalse(OptNodeParamUtil.isStaticReference(value));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", " ", "=", "=not(valid", "${", "${}", "{{", "{{value}}", "{flowCode}",
            "prefix{value}", "prefix}", "#$.flowCode", "@literal"})
    void markerPresenceMakesAReferenceUncertainWithoutParsing(String value) {
        Assertions.assertFalse(OptNodeParamUtil.isStaticReference(value));
    }

    @ParameterizedTest
    @ValueSource(strings = {"FLOW-42", "中文流程", "flow/path", "source:flow", "literal$name", "flow.name", "id=42"})
    void acceptsLiteralIdentitiesWithoutAddingAnIdGrammar(String value) {
        Assertions.assertTrue(OptNodeParamUtil.isStaticReference(value));
    }

    @Test
    void distinguishesNativeJsonWrappersFromOtherValues() {
        for (Object value : new Object[]{null, 1, true, "${flow}", new JSONObject(),
                JSONObject.of("__type__", 1), JSONArray.of("flow"), Map.of("__type__", "variable")}) {
            Assertions.assertFalse(OptNodeParamUtil.isRuntimeParameter(value));
            Assertions.assertFalse(OptNodeParamUtil.isOpaqueParameter(value));
            Assertions.assertFalse(OptNodeParamUtil.isStaticReference(value));
        }
    }
}
