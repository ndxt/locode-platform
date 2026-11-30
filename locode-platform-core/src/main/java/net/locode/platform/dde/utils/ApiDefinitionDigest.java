package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.dde.po.OptApiInfo;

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

    /** Hash the exact object being passed to the DDE engine, using the catalog's canonical fields. */
    public static String compute(OptApiInfo api) {
        JSONObject row = new JSONObject();
        row.put("optApiId", api.getOptApiId());
        row.put("topUnit", api.getTopUnit());
        row.put("applicationId", api.getApplicationId());
        row.put("moduleId", api.getModuleId());
        row.put("optName", api.getOptName());
        row.put("optDesc", api.getOptDesc());
        row.put("routeUrl", api.getRouteUrl());
        row.put("taskType", api.getTaskType());
        row.put("extProps", api.getExtProps());
        row.put("dataOptDescJson", api.getDataOptDescJson());
        row.put("schemaProps", api.getSchemaProps());
        row.put("exitWhenError", api.getExitWhenError());
        row.put("bufferFreshPeriod", api.getBufferFreshPeriod());
        row.put("bufferFreshPeriodType", api.getBufferFreshPeriodType());
        row.put("asyncRun", api.isAsyncRun());
        row.put("requestBodyType", api.getRequestBodyType());
        row.put("fallBackLevel", api.getFallBackLevel());
        row.put("fakeData", api.getFakeData());
        return compute(row);
    }

    public static String compute(JSONObject row) {
        Map<String, Object> definition = new TreeMap<>();
        definition.put("digestVersion", 2);
        for (String field : new String[]{"optApiId", "topUnit", "applicationId", "moduleId", "optName",
            "optDesc", "routeUrl", "taskType", "extProps", "dataOptDescJson", "schemaProps",
            "exitWhenError", "bufferFreshPeriod", "bufferFreshPeriodType", "asyncRun",
            "requestBodyType", "fallBackLevel", "fakeData"}) {
            Object value = row.get(field);
            // JDBC JSON rows may expose T/F while entity getters expose Boolean.
            if (field.equals("asyncRun") || field.equals("exitWhenError")) {
                if (value != null) value = Boolean.TRUE.equals(value) || "T".equalsIgnoreCase(value.toString())
                    || "true".equalsIgnoreCase(value.toString()) || "1".equals(value.toString());
                else if (field.equals("asyncRun")) value = false;
            }
            if (value == null && field.equals("bufferFreshPeriod")) value = 0;
            if (value == null && field.equals("bufferFreshPeriodType")) value = -1;
            if (value instanceof String text && (field.equals("extProps") || field.equals("dataOptDescJson")
                || field.equals("schemaProps"))) value = JSON.parse(text);
            // JDBC null metadata is absent. Inside authored graphs and schemas an explicit null is meaningful.
            if (value != null) definition.put(field, canonical(value));
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(JSON.toJSONString(definition, JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8)));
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
