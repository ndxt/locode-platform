package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** The same pure evaluation is used by stored comparisons and rule simulations. */
public final class MigrationEvaluation {
    private MigrationEvaluation() { }
    public static List<JSONObject> evaluate(String comparisonId, String scriptDigest,
            Map<LegacyMigrationReader.Table, JSONObject> source, Map<String, JSONObject> mappings, JSONObject config,
            Map<MigrationObjectType, Map<String, JSONObject>> targets, MigrationNativeAdapter nativeTarget) {
        MigrationPlanner.Plan plan;
        try (var scope = nativeTarget.planningScope()) {
            plan = MigrationPlanner.plan(source, copyMappings(mappings), copy(config), targets, nativeTarget);
        }
        var records = plan.records(); var planned = plan.mappings();
        MigrationWorkbench.annotateDependencies(records, planned, targets);
        Map<MigrationObjectType, Set<String>> seen = new EnumMap<>(MigrationObjectType.class);
        for (var type : MigrationObjectType.values()) { seen.put(type, new HashSet<>()); }
        List<JSONObject> result = new ArrayList<>();
        for (JSONObject record : records) {
            var type = MigrationObjectType.valueOf(record.getString("objectType"));
            JSONObject diff = MigrationComparison.compare(record, targets.get(type), planned);
            diff.put("initialRelationKey", record.get("initialRelationKey")); diff.put("scriptDigest", scriptDigest);
            diff.put("plannedMapping", planned.get(MigrationProjection.mappingKey(type, record.getString("sourceKey"))));
            diff.put("comparisonId", comparisonId); diff.put("configurationFingerprint", MigrationFingerprint.of(config));
            if (diff.getString("targetKey") != null) { seen.get(type).add(diff.getString("targetKey")); }
            result.add(row(comparisonId, type, diff.getString("sourceKey"), diff));
        }
        for (var type : MigrationObjectType.values()) {
            for (var entry : targets.get(type).entrySet()) {
                if (!seen.get(type).contains(entry.getKey())) {
                    result.add(row(comparisonId, type, "TARGET:" + entry.getKey(), JSONObject.of("comparisonId", comparisonId,
                            "objectType", type.name(), "targetKey", entry.getKey(), "target", entry.getValue(), "status", "TARGET_ONLY")));
                }
            }
        }
        for (JSONObject mapping : mappings.values()) {
            JSONObject data = mapping.getJSONObject("data"); String type = data.getString("objectType"), key = data.getString("sourceKey");
            boolean missing = records.stream().noneMatch(r -> type.equals(r.getString("objectType")) && key.equals(r.getString("sourceKey")));
            boolean unreadable = records.stream().anyMatch(r -> type.equals(r.getString("objectType")) && "READ_FAILED".equals(r.getString("problem")));
            if (missing && !unreadable) { result.add(row(comparisonId, MigrationObjectType.valueOf(type), "REMOVED:" + key,
                    JSONObject.of("comparisonId", comparisonId, "objectType", type, "sourceKey", key, "targetKey", data.getString("targetKey"),
                            "status", "HISTORICAL", "problem", "SOURCE_REMOVED"))); }
        }
        return MigrationEffects.decorate(result, false);
    }
    private static JSONObject row(String comparisonId, MigrationObjectType type, String key, JSONObject data) {
        String id = MigrationFingerprint.of(List.of(comparisonId, type, key));
        return JSONObject.of("id", id, "state", data.get("status"), "data", data, "version", 1L);
    }
    public static JSONObject copy(JSONObject value) {
        return JSONObject.parseObject(com.alibaba.fastjson2.JSON.toJSONString(value, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
    }
    public static Map<String, JSONObject> copyMappings(Map<String, JSONObject> value) {
        Map<String, JSONObject> result = new HashMap<>(); value.forEach((key, row) -> result.put(key, copy(row))); return result;
    }
    public static boolean issue(JSONObject row) { return Set.of("CONFLICT", "MATCH_REQUIRED", "DEPENDENCY", "READ_FAILED").contains(row.getString("state")); }
}
