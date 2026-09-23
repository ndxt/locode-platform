package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** Resolves an explicit, server-owned selection and its prerequisites, independent of pagination. */
public final class MigrationScope {
    private MigrationScope() { }
    public record Plan(List<JSONObject> rows, Set<String> directIds, Map<String, String> blocked) { }
    public static int stage(JSONObject row) {
        return switch (row.getJSONObject("data").getString("objectType")) {
            case "DICTIONARY", "POSITION" -> 1; case "UNIT" -> 2; case "USER" -> 3;
            case "ROLE" -> 4; case "USER_UNIT" -> 5; case "USER_ROLE" -> 6; default -> 0;
        };
    }
    public static boolean executable(JSONObject row, boolean inactive) {
        return Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(row.getString("state"))
                && (inactive || row.getJSONObject("data").getBooleanValue("active"));
    }
    public static List<JSONObject> select(List<JSONObject> all, JSONObject scope) {
        if (scope == null) { throw MigrationPolicy.error("invalid_request"); }
        String kind = scope.getString("kind");
        if (!Set.of("ALL", "STAGE", "FILTER", "ITEMS").contains(Objects.toString(kind, ""))) { throw MigrationPolicy.error("invalid_request"); }
        int stage = scope.getIntValue("stageId");
        if (("STAGE".equals(kind) || "FILTER".equals(kind)) && (stage < 1 || stage > 6)) { throw MigrationPolicy.error("invalid_request"); }
        if ("ITEMS".equals(kind)) {
            if (scope.getJSONArray("itemIds") == null || scope.getJSONArray("itemIds").isEmpty()) { throw MigrationPolicy.error("invalid_request"); }
            Set<String> ids = new HashSet<>(scope.getJSONArray("itemIds").toJavaList(String.class));
            List<JSONObject> selected = all.stream().filter(row -> ids.contains(row.getString("id"))).toList();
            if (selected.size() != ids.size()) { throw MigrationPolicy.error("invalid_request"); }
            return selected;
        }
        JSONObject filter = scope.getJSONObject("filter");
        if (filter != null && !Set.of("catalogKeys", "category", "userKey", "roleKey", "unitRoot", "status", "action", "changesOnly", "issuesOnly", "query", "objectType").containsAll(filter.keySet())) { throw MigrationPolicy.error("invalid_request"); }
        if ("FILTER".equals(kind) && (filter == null || filter.isEmpty())) { throw MigrationPolicy.error("invalid_request"); }
        Set<String> branch = new HashSet<>();
        if (filter != null && filter.getString("unitRoot") != null) {
            branch.add(filter.getString("unitRoot")); boolean changed;
            do { changed = false; for (JSONObject row : all) {
                JSONObject d = row.getJSONObject("data"); JSONObject extra = d.getJSONObject("extra");
                if ("UNIT".equals(d.getString("objectType")) && extra != null && branch.contains(extra.getString("parentunit")) && d.getString("sourceKey") != null) {
                    changed |= branch.add(d.getString("sourceKey"));
                }
            } } while (changed);
        }
        Set<String> branchUsers = new HashSet<>();
        if (!branch.isEmpty()) { for (JSONObject row : all) {
            JSONObject d = row.getJSONObject("data"), extra = d.getJSONObject("extra");
            if ("USER_UNIT".equals(d.getString("objectType")) && extra != null && branch.contains(extra.getString("unitcode"))) { branchUsers.add(extra.getString("usercode")); }
        } }
        return all.stream().filter(row -> "ALL".equals(kind) || stage(row) == stage)
                .filter(row -> filter == null || matches(row, filter, branch, branchUsers)).toList();
    }
    private static boolean matches(JSONObject row, JSONObject f, Set<String> branch, Set<String> users) {
        JSONObject d = row.getJSONObject("data");
        if (f.getString("objectType") != null && !f.getString("objectType").equals(d.getString("objectType"))) { return false; }
        if (f.containsKey("catalogKeys") && (f.getJSONArray("catalogKeys") == null || f.getJSONArray("catalogKeys").isEmpty()
                || !f.getJSONArray("catalogKeys").contains(d.getString("catalogKey")))) { return false; }
        for (String key : List.of("category", "userKey", "roleKey")) {
            if (f.getString(key) != null && !f.getString(key).equals(d.getString(key))) { return false; }
        }
        if (f.getString("status") != null && !f.getString("status").equals(row.getString("state"))) { return false; }
        if (f.getString("action") != null && !f.getString("action").equals(d.getString("action"))) { return false; }
        if (f.getBooleanValue("changesOnly") && !Set.of("CREATE", "UPDATE").contains(d.getString("action"))) { return false; }
        if (f.getBooleanValue("issuesOnly") && (!Set.of("CONFLICT", "DEPENDENCY", "MATCH_REQUIRED", "READ_FAILED").contains(row.getString("state"))
                || d.getJSONObject("preparation") != null && "EXCLUDED".equals(d.getJSONObject("preparation").getString("status")))) { return false; }
        if (!branch.isEmpty()) {
            String type = d.getString("objectType");
            if (!("USER".equals(type) ? users.contains(d.getString("sourceKey")) : branch.contains(d.getString("unitKey")))) { return false; }
        }
        String query = f.getString("query");
        return query == null || query.isBlank() || d.toJSONString().toLowerCase(Locale.ROOT).contains(query.toLowerCase(Locale.ROOT));
    }
    public static Plan resolve(List<JSONObject> all, JSONObject scope, Map<String, JSONObject> mappings, boolean inactive) {
        List<JSONObject> direct = select(all, scope);
        Set<String> directIds = new LinkedHashSet<>(); Map<String, JSONObject> selected = new LinkedHashMap<>(), indexed = new HashMap<>();
        for (JSONObject row : all) {
            JSONObject d = row.getJSONObject("data");
            if (d.getString("sourceKey") != null) { indexed.put(MigrationProjection.mappingKey(MigrationObjectType.valueOf(d.getString("objectType")), d.getString("sourceKey")), row); }
        }
        Deque<JSONObject> pending = new ArrayDeque<>();
        for (JSONObject row : direct) { directIds.add(row.getString("id")); selected.put(row.getString("id"), row); pending.add(row); }
        Map<String, String> blocked = new LinkedHashMap<>();
        while (!pending.isEmpty()) {
            JSONObject row = pending.removeFirst();
            if (!executable(row, inactive)) { continue; }
            for (String dependency : dependencies(row)) {
                JSONObject mapping = mappings.get(dependency), prerequisite = indexed.get(dependency);
                if (mapping != null && !mapping.getJSONObject("data").getBooleanValue("planned")) { continue; }
                if (prerequisite == null) { blocked.put(row.getString("id"), "DEPENDENCY_NOT_COMPLETED"); continue; }
                if (!executable(prerequisite, inactive)) { blocked.put(row.getString("id"), prerequisite.getJSONObject("data").getBooleanValue("active") || inactive ? "DEPENDENCY_NOT_COMPLETED" : "INACTIVE_DEPENDENCY"); }
                if (selected.putIfAbsent(prerequisite.getString("id"), prerequisite) == null) { pending.add(prerequisite); }
            }
        }
        boolean changed;
        do { changed = false; for (JSONObject row : selected.values()) {
            if (blocked.containsKey(row.getString("id"))) { continue; }
            for (String dependency : dependencies(row)) {
                JSONObject prior = indexed.get(dependency), mapping = mappings.get(dependency);
                if (mapping != null && !mapping.getJSONObject("data").getBooleanValue("planned")) { continue; }
                if (prior != null && blocked.containsKey(prior.getString("id"))) { blocked.put(row.getString("id"), "DEPENDENCY_NOT_COMPLETED"); changed = true; break; }
            }
        } } while (changed);
        return new Plan(new ArrayList<>(selected.values()), directIds, blocked);
    }
    private static List<String> dependencies(JSONObject row) {
        var values = row.getJSONObject("data").getJSONArray("dependencies");
        return values == null ? List.of() : values.toJavaList(String.class);
    }
}
