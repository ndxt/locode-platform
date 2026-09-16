package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;

/** Hash the published contract and executable definition without exposing the graph to clients. */
public final class ApiDefinitionDigest {
    private ApiDefinitionDigest() { }

    public static String compute(JSONObject row) {
        Map<String, Object> definition = new TreeMap<>();
        definition.put("digestVersion", 1);
        for (String field : new String[]{"optApiId", "topUnit", "applicationId", "moduleId", "optName",
            "optDesc", "routeUrl", "taskType", "extProps", "dataOptDescJson", "schemaProps",
            "exitWhenError", "bufferFreshPeriod", "bufferFreshPeriodType", "asyncRun",
            "requestBodyType", "fallBackLevel", "fakeData"}) {
            Object value = row.get(field);
            if (value instanceof String text && (field.equals("extProps") || field.equals("dataOptDescJson")
                || field.equals("schemaProps"))) value = JSON.parse(text);
            definition.put(field, canonical(value));
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(JSON.toJSONString(definition).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(key.toString(), canonical(item)));
            return sorted;
        }
        if (value instanceof Iterable<?> items) {
            ArrayList<Object> ordered = new ArrayList<>();
            items.forEach(item -> ordered.add(canonical(item)));
            return ordered;
        }
        return value;
    }
}
