package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** Range-level explanations share the exact execution dependency graph; no live-data guesses. */
public final class MigrationPreparation {
    private MigrationPreparation() { }
    private static List<String> dependencies(JSONObject row) {
        var values = row.getJSONObject("data").getJSONArray("dependencies");
        return values == null ? List.of() : values.toJavaList(String.class);
    }
    private static String ownReason(JSONObject row, boolean inactive) {
        JSONObject d = row.getJSONObject("data");
        if ("READ_FAILED".equals(row.getString("state"))) { return "READ_FAILED"; }
        if ("IGNORED".equals(row.getString("state"))) { return "IGNORED"; }
        if (!inactive && d.containsKey("active") && !d.getBooleanValue("active") && d.get("source") != null) { return "INACTIVE_EXCLUDED"; }
        if ("HISTORICAL".equals(row.getString("state"))) { return Objects.toString(d.getString("problem"), "HISTORICAL"); }
        return Objects.toString(d.getString("problem"), row.getString("state"));
    }
    public static String action(String reason) {
        return switch (reason) {
            case "INITIAL_UNIT_CONFIRMATION" -> "INITIAL_RULE";
            case "MULTIPLE_PRIMARY", "MULTIPLE_PRIMARY_STATIONS", "INITIAL_RELATION_REQUIRED", "INITIAL_RELATION_STALE", "INITIAL_RELATION_DEPENDENCY", "NO_INITIAL_UNIT" -> "INITIAL_RELATION";
            case "ROOT_MAPPING_REQUIRED", "MISSING_PARENT" -> "ROOT";
            case "INACTIVE_EXCLUDED", "HISTORICAL", "IGNORED", "SOURCE_REMOVED" -> "VIEW_EXCLUDED";
            case "READ_FAILED" -> "RECOMPARE";
            default -> "DETAIL";
        };
    }
    private static JSONObject reference(JSONObject row, String status, String reason) {
        JSONObject d = row.getJSONObject("data");
        return JSONObject.of("itemId", row.get("id"), "objectType", d.get("objectType"), "stageId", MigrationScope.stage(row),
                "label", d.getOrDefault("label", d.get("sourceKey")), "sourceKey", d.get("sourceKey"), "status", status,
                "reason", reason, "action", action(reason), "catalogKey", d.get("catalogKey"), "category", d.get("category"));
    }
    private static String dependencyStatus(JSONObject row, boolean inactive) {
        if (MigrationScope.executable(row, inactive)) {
            return row.getJSONObject("data").get("target") == null ? "AUTO_INCLUDED" : "READY";
        }
        return Set.of("INACTIVE_EXCLUDED", "IGNORED", "HISTORICAL").contains(ownReason(row, inactive)) ? "EXCLUDED" : "BLOCKED";
    }
    private static List<JSONObject> blockers(JSONObject row, Map<String, JSONObject> indexed, boolean inactive, Set<String> visited) {
        if (!visited.add(row.getString("id"))) { return List.of(reference(row, "BLOCKED", "DEPENDENCY_CYCLE")); }
        List<JSONObject> result = new ArrayList<>();
        for (String dependency : dependencies(row)) {
            JSONObject next = indexed.get(dependency);
            if (next == null) { result.add(JSONObject.of("dependencyKey", dependency, "status", "BLOCKED", "reason", "DEPENDENCY_MISSING", "action", "RECOMPARE")); continue; }
            String status = dependencyStatus(next, inactive);
            if (!Set.of("BLOCKED", "EXCLUDED").contains(status)) { continue; }
            if ("DEPENDENCY".equals(ownReason(next, inactive)) && !dependencies(next).isEmpty()) {
                result.addAll(blockers(next, indexed, inactive, new HashSet<>(visited)));
            } else { result.add(reference(next, status, ownReason(next, inactive))); }
        }
        return result;
    }
    public static List<JSONObject> decorate(List<JSONObject> rows, boolean inactive) {
        Map<String, JSONObject> indexed = new HashMap<>();
        rows.forEach(row -> { JSONObject d = row.getJSONObject("data"); if (d.getString("sourceKey") != null) {
            indexed.put(MigrationProjection.mappingKey(MigrationObjectType.valueOf(d.getString("objectType")), d.getString("sourceKey")), row);
        } });
        for (JSONObject row : rows) {
            JSONObject d = row.getJSONObject("data"); List<JSONObject> details = new ArrayList<>();
            if (d.getBooleanValue("preparationScopeBlock")) { d.remove("scopeBlockReason"); d.remove("preparationScopeBlock"); }
            for (String dependency : dependencies(row)) {
                JSONObject next = indexed.get(dependency);
                details.add(next == null ? JSONObject.of("dependencyKey", dependency, "status", "BLOCKED", "reason", "DEPENDENCY_MISSING", "action", "RECOMPARE")
                        : reference(next, dependencyStatus(next, inactive), ownReason(next, inactive)));
            }
            List<JSONObject> roots = blockers(row, indexed, inactive, new HashSet<>());
            Map<String, JSONObject> unique = new LinkedHashMap<>(); roots.forEach(r -> unique.put(Objects.toString(r.get("itemId"), r.getString("dependencyKey")), r));
            d.put("dependencyDetails", details); d.put("dependencyBlockers", unique.values());
            if (!roots.isEmpty() && !Set.of("IGNORED", "HISTORICAL", "TARGET_ONLY").contains(row.getString("state"))) {
                d.put("scopeBlockReason", "DEPENDENCY_NOT_COMPLETED"); d.put("preparationScopeBlock", true);
                d.put("action", "SKIP"); d.put("expectedAfter", d.get("target")); d.put("expectedDisplay", d.get("targetDisplay"));
            }
            String reason = ownReason(row, inactive);
            String status = "TARGET_ONLY".equals(row.getString("state")) ? "PRESERVED" : MigrationScope.executable(row, inactive) && roots.isEmpty() ? "READY"
                    : Set.of("IGNORED", "INACTIVE_EXCLUDED", "HISTORICAL", "SOURCE_REMOVED").contains(reason) ? "EXCLUDED"
                    : Set.of("INITIAL_UNIT_CONFIRMATION", "INITIAL_RELATION_REQUIRED", "MULTIPLE_PRIMARY", "MULTIPLE_PRIMARY_STATIONS", "MATCH_REQUIRED").contains(reason) ? "NEEDS_CONFIRMATION" : "BLOCKED";
            if ("READY".equals(status) && details.stream().anyMatch(v -> "AUTO_INCLUDED".equals(v.getString("status")))) { status = "AUTO_INCLUDED"; }
            JSONObject next = reference(row, status, reason);
            if ("DEPENDENCY".equals(reason) && !roots.isEmpty()) { next = MigrationEvaluation.copy(roots.get(0)); next.put("status", "BLOCKED"); }
            d.put("preparation", JSONObject.of("status", status, "reason", reason, "next", next));
        }
        return rows;
    }
    public static JSONObject summarize(List<JSONObject> all, JSONObject scope, Map<String, JSONObject> mappings, boolean inactive) {
        MigrationScope.Plan plan = MigrationScope.resolve(all, scope, mappings, inactive);
        Map<String, JSONObject> groups = new LinkedHashMap<>();
        int ready = 0, confirm = 0, blocked = 0, excluded = 0, writes = 0;
        List<JSONObject> automatic = new ArrayList<>();
        for (JSONObject row : plan.rows()) {
            JSONObject d = row.getJSONObject("data");
            if (!plan.directIds().contains(row.getString("id"))) {
                if (Set.of("CREATE", "UPDATE").contains(MigrationEffects.action(row, inactive)) && !plan.blocked().containsKey(row.getString("id"))) { automatic.add(reference(row, "AUTO_INCLUDED", "PLANNED_DEPENDENCY")); }
                continue;
            }
            if ("TARGET_ONLY".equals(row.getString("state"))) { continue; }
            JSONObject prep = d.getJSONObject("preparation");
            if (prep == null) { continue; }
            String state = prep.getString("status");
            if (Set.of("READY", "AUTO_INCLUDED").contains(state) && !plan.blocked().containsKey(row.getString("id"))) {
                ready++; if (Set.of("CREATE", "UPDATE").contains(MigrationEffects.action(row, inactive))) { writes++; } continue;
            }
            if ("EXCLUDED".equals(state)) { excluded++; }
            else if ("NEEDS_CONFIRMATION".equals(state)) { confirm++; }
            else { blocked++; }
            JSONObject next = prep.getJSONObject("next");
            String id = next.getString("reason") + ":" + next.getString("action") + ":" + next.getIntValue("stageId");
            JSONObject group = groups.computeIfAbsent(id, ignored -> JSONObject.of("reason", next.get("reason"), "action", next.get("action"), "stageId", next.get("stageId"),
                    "status", state, "count", 0, "samples", new com.alibaba.fastjson2.JSONArray()));
            group.put("count", group.getIntValue("count") + 1);
            if (group.getJSONArray("samples").size() < 5 && group.getJSONArray("samples").stream().noneMatch(v -> Objects.equals(((JSONObject)v).get("itemId"), next.get("itemId")))) { group.getJSONArray("samples").add(next); }
        }
        return JSONObject.of("ready", ready, "needsConfirmation", confirm, "blocked", blocked, "excluded", excluded,
                "executable", ready, "writeCount", writes, "autoIncludeCount", automatic.size(), "automatic", automatic, "items", groups.values(), "scope", scope);
    }
}
