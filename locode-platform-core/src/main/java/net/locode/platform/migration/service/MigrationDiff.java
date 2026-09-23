package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;

import java.util.LinkedHashSet;
import java.util.Objects;
import java.util.Set;

/** Pure three-way comparison. Absent baselines are deliberately different from empty ones. */
public final class MigrationDiff {
    private MigrationDiff() { }

    public static boolean same(Object left, Object right) {
        if (left instanceof Number a && right instanceof Number b) {
            return new java.math.BigDecimal(a.toString()).compareTo(new java.math.BigDecimal(b.toString())) == 0;
        }
        return Objects.equals(left, right);
    }

    public static JSONObject compare(JSONObject source, JSONObject target,
                                     JSONObject sourceBaseline, JSONObject targetBaseline,
                                     JSONObject decisions) {
        JSONObject fields = new JSONObject();
        JSONObject patch = new JSONObject();
        boolean conflict = false;
        boolean preserved = false;
        Set<String> keys = new LinkedHashSet<>(source.keySet());
        for (String field : keys) {
            Object from = source.get(field);
            Object to = target.get(field);
            String state;
            String decision = decisions == null ? null : decisions.getString(field);
            if (same(from, to)) {
                state = "EQUAL";
            } else if ("TARGET".equals(decision)) {
                state = "PRESERVED";
            } else if ("SOURCE".equals(decision)) {
                state = "UPDATE";
                patch.put(field, from);
            } else if (sourceBaseline == null || targetBaseline == null
                    || !sourceBaseline.containsKey(field) || !targetBaseline.containsKey(field)) {
                state = "CONFLICT";
                conflict = true;
            } else {
                boolean sourceChanged = !same(from, sourceBaseline.get(field));
                boolean targetChanged = !same(to, targetBaseline.get(field));
                if (sourceChanged && targetChanged) {
                    state = "CONFLICT";
                    conflict = true;
                } else if (sourceChanged) {
                    state = "UPDATE";
                    patch.put(field, from);
                } else {
                    state = "PRESERVED";
                }
            }
            preserved |= "PRESERVED".equals(state);
            JSONObject detail = new JSONObject();
            detail.put("source", from);
            detail.put("target", to);
            detail.put("sourceBaseline", sourceBaseline == null ? null : sourceBaseline.get(field));
            detail.put("targetBaseline", targetBaseline == null ? null : targetBaseline.get(field));
            detail.put("status", state);
            fields.put(field, detail);
        }
        JSONObject result = new JSONObject();
        result.put("status", conflict ? "CONFLICT" : patch.isEmpty() ? (preserved ? "TARGET_PRESERVED" : "EQUAL") : "UPDATE");
        result.put("fields", fields);
        // Never return a partial executable patch when one field remains unresolved.
        result.put("patch", conflict ? new JSONObject() : patch);
        return result;
    }
}
