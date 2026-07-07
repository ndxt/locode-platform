package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ExtPropsSupport 单测：默认值强转 + 校验 C1–C7。
 */
class ExtPropsSupportTest {

    @Test
    void castDefaultValue_integer() {
        Object v = ExtPropsSupport.castDefaultValue("1", "integer", null);
        assertNotNull(v);
        assertTrue(((Number) v).intValue() == 1);
    }

    @Test
    void castDefaultValue_string_dateTime_toDate() {
        assertNotNull(ExtPropsSupport.castDefaultValue("2024-01-01 00:00:00", "string", "date-time"));
    }

    @Test
    void castDefaultValue_boolean() {
        assertTrue(ExtPropsSupport.castDefaultValue("true", "boolean", null) instanceof Boolean);
    }

    @Test
    void castDefaultValue_null() {
        assertNull(ExtPropsSupport.castDefaultValue(null, "string", null));
    }

    @Test
    void validate_pathParamNotInRouteUrl_warnsC2() {
        JSONObject extProps = new JSONObject();
        JSONArray params = new JSONArray();
        JSONObject p = new JSONObject();
        p.put("paramName", "userId");
        p.put("paramIn", "path");
        params.add(p);
        extProps.put("params", params);
        List<String> warnings = ExtPropsSupport.validate(extProps, "/user/list");
        assertTrue(warnings.stream().anyMatch(w -> w.contains("C2") && w.contains("userId")),
                "应提示 path 参数未在 routeUrl 出现");
    }

    @Test
    void validate_pathParamInRouteUrl_ok() {
        JSONObject extProps = new JSONObject();
        JSONArray params = new JSONArray();
        JSONObject p = new JSONObject();
        p.put("paramName", "userId");
        p.put("paramIn", "path");
        params.add(p);
        extProps.put("params", params);
        List<String> warnings = ExtPropsSupport.validate(extProps, "/user/{userId}");
        assertFalse(warnings.stream().anyMatch(w -> w.contains("C2")), "path 参数匹配不应告警");
    }

    @Test
    void validate_duplicateParam_warnsC1() {
        JSONObject extProps = new JSONObject();
        JSONArray params = new JSONArray();
        JSONObject p1 = new JSONObject();
        p1.put("paramName", "x");
        p1.put("paramIn", "query");
        JSONObject p2 = new JSONObject();
        p2.put("paramName", "x");
        p2.put("paramIn", "query");
        params.add(p1);
        params.add(p2);
        extProps.put("params", params);
        List<String> warnings = ExtPropsSupport.validate(extProps, "/");
        assertTrue(warnings.stream().anyMatch(w -> w.contains("C1")), "重复参数应告警 C1");
    }

    @Test
    void validate_arrayWithoutItems_warnsC4() {
        JSONObject extProps = new JSONObject();
        JSONArray params = new JSONArray();
        JSONObject p = new JSONObject();
        p.put("paramName", "tags");
        p.put("paramIn", "query");
        p.put("type", "array");
        // 缺 items
        params.add(p);
        extProps.put("params", params);
        List<String> warnings = ExtPropsSupport.validate(extProps, "/");
        assertTrue(warnings.stream().anyMatch(w -> w.contains("C4")), "array 缺 items 应告警 C4");
    }

    @Test
    void validate_duplicateStatusCode_warnsC6() {
        JSONObject extProps = new JSONObject();
        JSONArray responses = new JSONArray();
        JSONObject r1 = new JSONObject();
        r1.put("statusCode", "200");
        JSONObject r2 = new JSONObject();
        r2.put("statusCode", "200");
        responses.add(r1);
        responses.add(r2);
        extProps.put("responses", responses);
        List<String> warnings = ExtPropsSupport.validate(extProps, "/");
        assertTrue(warnings.stream().anyMatch(w -> w.contains("C6")), "重复 statusCode 应告警 C6");
    }
}
