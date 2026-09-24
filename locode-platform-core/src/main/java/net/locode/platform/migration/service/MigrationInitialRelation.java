package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** A choice selects membership, never changes the account identity or other primary memberships. */
public final class MigrationInitialRelation {
    private MigrationInitialRelation() { }
    public static final Set<String> CHOICE_PROBLEMS = Set.of("MULTIPLE_PRIMARY", "MULTIPLE_PRIMARY_STATIONS", "INITIAL_RELATION_REQUIRED");
    public static String key(JSONObject row) {
        return MigrationNativeAdapter.key(row.getString("usercode"), row.getString("unitcode"), row.getString("userstation"), row.getString("userrank"));
    }
    public static String fingerprint(JSONObject user, List<JSONObject> relations) {
        return MigrationFingerprint.of(List.of(user, relations.stream().map(MigrationFingerprint::of).sorted().toList()));
    }
    public static JSONObject decision(Map<String, JSONObject> mappings, String user) {
        JSONObject mapping = mappings.get(MigrationProjection.mappingKey(MigrationObjectType.USER, user));
        return mapping == null ? new JSONObject() : mapping.getJSONObject("data");
    }
    public static String confirmed(JSONObject user, List<JSONObject> relations, Map<String, JSONObject> mappings) {
        JSONObject data = decision(mappings, user.getString("usercode"));
        String chosen = data.getString("initialRelationKey");
        if (chosen == null || !Objects.equals(fingerprint(user, relations), data.getString("initialRelationSourceFingerprint"))) { return null; }
        return relations.stream().anyMatch(r -> chosen.equals(key(r))) ? chosen : null;
    }
    public static String multipleProblem(List<JSONObject> relations) {
        List<JSONObject> primary = relations.stream().filter(r -> "T".equals(r.getString("isprimary"))).toList();
        if (primary.size() < 2) { return null; }
        return primary.stream().map(r -> r.getString("unitcode")).distinct().count() > 1 ? "MULTIPLE_PRIMARY" : "MULTIPLE_PRIMARY_STATIONS";
    }
    /** Tests the non-user prerequisites; the user is deliberately created in the same transaction. */
    public static boolean available(JSONObject relation, List<JSONObject> records, Map<String, JSONObject> mappings,
                                    Map<MigrationObjectType, Map<String, JSONObject>> targets) {
        JSONObject candidate = MigrationEvaluation.copy(relation);
        if ("DEPENDENCY".equals(candidate.getString("problem")) || CHOICE_PROBLEMS.contains(Objects.toString(candidate.getString("problem"), ""))) { candidate.remove("problem"); }
        if (!Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(MigrationComparison.compare(candidate, targets.get(MigrationObjectType.USER_UNIT), mappings).getString("status"))) { return false; }
        Map<String, JSONObject> indexed = new HashMap<>();
        records.forEach(r -> indexed.put(MigrationProjection.mappingKey(MigrationObjectType.valueOf(r.getString("objectType")), r.getString("sourceKey")), r));
        JSONObject e = relation.getJSONObject("extra");
        return available(MigrationObjectType.UNIT, e.getString("unitcode"), indexed, mappings, targets, new HashSet<>())
                && available(MigrationObjectType.POSITION, MigrationNativeAdapter.key("StationType", e.getString("userstation")), indexed, mappings, targets, new HashSet<>())
                && available(MigrationObjectType.POSITION, MigrationNativeAdapter.key("RankType", e.getString("userrank")), indexed, mappings, targets, new HashSet<>());
    }
    private static boolean available(MigrationObjectType type, String key, Map<String, JSONObject> records,
                                     Map<String, JSONObject> mappings, Map<MigrationObjectType, Map<String, JSONObject>> targets, Set<String> visited) {
        if (key == null) { return false; }
        String id = MigrationProjection.mappingKey(type, key);
        if (!visited.add(id)) { return false; }
        JSONObject record = records.get(id);
        if (record == null || !record.getBooleanValue("active")) { return false; }
        if (!Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(MigrationComparison.compare(record, targets.get(type), mappings).getString("status"))) { return false; }
        JSONObject extra = record.getJSONObject("extra");
        if (type == MigrationObjectType.UNIT && !record.containsKey("rootPlacement") && record.getJSONObject("source").containsKey("parentUnit")) {
            String parent = extra.getString("parentunit");
            if (parent != null && !parent.isBlank() && !available(type, parent, records, mappings, targets, visited)) { return false; }
        }
        if (type == MigrationObjectType.UNIT && extra.getString("unittype") != null && !extra.getString("unittype").isBlank()
                && !available(MigrationObjectType.POSITION, MigrationNativeAdapter.key("UnitType", extra.getString("unittype")), records, mappings, targets, new HashSet<>(visited))) { return false; }
        if (type == MigrationObjectType.POSITION && extra.containsKey("datacode")) {
            if (!available(type, MigrationNativeAdapter.key(extra.getString("catalogcode")), records, mappings, targets, new HashSet<>(visited))) { return false; }
            String parent = record.getJSONObject("source").getString("parentCode");
            if (parent != null && !parent.isBlank() && !available(type, MigrationNativeAdapter.key(extra.getString("catalogcode"), extra.getString("extracode")), records, mappings, targets, new HashSet<>(visited))) { return false; }
        }
        return true;
    }
}
