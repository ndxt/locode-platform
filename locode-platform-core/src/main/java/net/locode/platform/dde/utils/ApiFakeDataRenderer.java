package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.json.JSONTransformer;

import java.lang.reflect.Array;
import java.util.Collection;
import java.util.Map;

/** Preserves literal JSON nulls while retaining the fake-data template engine. */
public final class ApiFakeDataRenderer {
    private enum LiteralNull { VALUE }

    private ApiFakeDataRenderer() {
    }

    public static Object render(Object template, Object context) {
        // The template engine omits null values. Protect literal nulls before evaluation;
        // computed missing values keep the engine's omission behavior.
        return copyNulls(JSONTransformer.transformer(copyNulls(template, true), context), false);
    }

    private static Object copyNulls(Object value, boolean protect) {
        if (value == LiteralNull.VALUE) {
            return null;
        }
        if (value == null) {
            return protect ? LiteralNull.VALUE : null;
        }
        if (value instanceof Map<?, ?> map) {
            JSONObject result = new JSONObject();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                result.put(String.valueOf(entry.getKey()), copyNulls(entry.getValue(), protect));
            }
            return result;
        }
        if (value instanceof Collection<?> collection) {
            JSONArray result = new JSONArray();
            for (Object item : collection) {
                result.add(copyNulls(item, protect));
            }
            return result;
        }
        if (value.getClass().isArray()) {
            JSONArray result = new JSONArray();
            for (int index = 0; index < Array.getLength(value); index++) {
                result.add(copyNulls(Array.get(value, index), protect));
            }
            return result;
        }
        return value;
    }
}
