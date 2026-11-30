package net.locode.platform.page.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;

/** Projects explicitly referenced static options from a published page into its navigation metadata. */
final class PageParameterOptions {
    private static final Set<String> OPTION_KEYS = Set.of("value", "label", "aliases");
    private static final int MAX_OPTIONS = 100;
    private static final int MAX_ALIASES = 8;
    private static final int MAX_LABEL_LENGTH = 100;

    private PageParameterOptions() {}

    static Object project(Object schema, Object state) {
        if (!(schema instanceof JSONObject declaration) || !(state instanceof JSONObject fields)) return schema;
        boolean wrapped = "object".equals(declaration.get("kind"))
            && declaration.get("properties") instanceof JSONObject;
        JSONObject parameters = wrapped ? declaration.getJSONObject("properties") : declaration;
        JSONObject projected = new JSONObject(parameters);
        for (String name : parameters.keySet()) {
            if (parameters.get(name) instanceof JSONObject parameter && parameter.containsKey("enumFromState")) {
                projected.put(name, projectField(parameter, fields));
            }
        }
        if (!wrapped) return projected;
        JSONObject wrapper = new JSONObject(declaration);
        wrapper.put("properties", projected);
        return wrapper;
    }

    private static JSONObject projectField(JSONObject parameter, JSONObject state) {
        // Leave an invalid reference unresolved: the navigation runtime must reject it.
        if (!(parameter.get("enumFromState") instanceof String key)
            || !key.matches("[A-Za-z_$][A-Za-z0-9_$]{0,63}")
            || "__proto__".equals(key) || "constructor".equals(key) || "prototype".equals(key)
            || parameter.containsKey("enum") || parameter.containsKey("enumOptions")
            || !(state.get(key) instanceof JSONObject entry)
            || (entry.containsKey("type") && !"array".equals(entry.get("type")))
            || !(entry.get("default") instanceof JSONArray rows)
            || rows.isEmpty() || rows.size() > MAX_OPTIONS) return parameter;

        JSONArray values = new JSONArray(rows.size());
        Set<Object> distinct = new HashSet<>();
        for (Object item : rows) {
            if (!(item instanceof JSONObject row) || !OPTION_KEYS.containsAll(row.keySet())
                || !staticText(row.get("label"), MAX_LABEL_LENGTH)
                || (row.containsKey("aliases") && !validAliases(row.get("aliases")))) return parameter;
            Object value = row.get("value");
            Object identity = optionIdentity(parameter.get("kind"), value);
            if (identity == null || !distinct.add(identity)) return parameter;
            values.add(value);
        }
        JSONObject result = new JSONObject(parameter);
        result.remove("enumFromState");
        result.put("enum", values);
        result.put("enumOptions", rows);
        return result;
    }

    private static Object optionIdentity(Object kind, Object value) {
        if ("string".equals(kind) && staticText(value, 256)) return value;
        if ("number".equals(kind) && value instanceof Number number && Double.isFinite(number.doubleValue())) {
            // The consumer uses JavaScript numbers. Reject values which would change in transit.
            BigDecimal decimal = new BigDecimal(number.toString());
            if (decimal.compareTo(BigDecimal.valueOf(number.doubleValue())) == 0) return decimal.stripTrailingZeros();
        }
        return null;
    }

    private static boolean validAliases(Object aliases) {
        return aliases instanceof JSONArray list && list.size() <= MAX_ALIASES
            && list.stream().allMatch(alias -> staticText(alias, MAX_LABEL_LENGTH));
    }

    private static boolean staticText(Object value, int limit) {
        if (!(value instanceof String text) || StringUtils.isBlank(text) || text.length() > limit) return false;
        String stripped = text.strip();
        return !(stripped.startsWith("{{") && stripped.endsWith("}}"));
    }
}
