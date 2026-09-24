package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

public final class MigrationWorkbench {
    private MigrationWorkbench() { }
    public static List<JSONObject> stages(JSONObject totals) {
        String[][] definitions = {{"DICTIONARY", "POSITION"}, {"UNIT"}, {"USER"}, {"ROLE"}, {"USER_UNIT"}, {"USER_ROLE"}};
        String[] names = {"基础字典、岗位与职务", "机构树", "用户与初始机构岗位", "本应用角色", "其他机构岗位关系", "用户角色成员"};
        List<JSONObject> result = new ArrayList<>();
        for (int i = 0; i < definitions.length; i++) {
            JSONObject counts = new JSONObject();
            for (String type : definitions[i]) {
                JSONObject values = totals == null ? null : totals.getJSONObject(type);
                if (values != null) { for (String key : values.keySet()) { counts.put(key, counts.getIntValue(key) + values.getIntValue(key)); } }
            }
            result.add(JSONObject.of("step", i + 1, "name", names[i], "types", definitions[i], "counts", counts, "dependsOn", switch (i) { case 1 -> List.of(1); case 2 -> List.of(1, 2); case 4 -> List.of(1, 2, 3); case 5 -> List.of(3, 4); default -> List.of(); }));
        }
        return result;
    }
    private static String map(MigrationObjectType type, String key) { return key == null ? null : MigrationProjection.mappingKey(type, key); }
    private static void add(List<String> dependencies, MigrationObjectType type, String key) { if (key != null) { dependencies.add(map(type, key)); } }
    private static void relationDependencies(List<String> deps, JSONObject extra, boolean user) {
        if (user) { add(deps, MigrationObjectType.USER, extra.getString("usercode")); }
        add(deps, MigrationObjectType.UNIT, extra.getString("unitcode"));
        add(deps, MigrationObjectType.POSITION, MigrationNativeAdapter.key("StationType", extra.getString("userstation")));
        add(deps, MigrationObjectType.POSITION, MigrationNativeAdapter.key("RankType", extra.getString("userrank")));
    }
    public static void annotateDependencies(List<JSONObject> records, Map<String, JSONObject> planned, Map<MigrationObjectType, Map<String, JSONObject>> targets) {
        Map<String, JSONObject> indexed = new HashMap<>(); Map<String, Boolean> usable = new HashMap<>();
        for (JSONObject r : records) {
            MigrationObjectType type = MigrationObjectType.valueOf(r.getString("objectType"));
            String id = map(type, r.getString("sourceKey")); indexed.put(id, r);
            String status = MigrationComparison.compare(r, targets.get(type), planned).getString("status");
            usable.put(id, Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(status));
            List<String> deps = new ArrayList<>(); JSONObject extra = r.getJSONObject("extra");
            switch (type) {
                case UNIT -> {
                    // Confirmed root bindings deliberately have no source-parent dependency.
                    if (r.getJSONObject("source").containsKey("parentUnit") && !r.containsKey("rootPlacement")) { add(deps, MigrationObjectType.UNIT, extra.getString("parentunit")); }
                    if (extra.getString("unittype") != null && !extra.getString("unittype").isBlank()) { add(deps, MigrationObjectType.POSITION, MigrationNativeAdapter.key("UnitType", extra.getString("unittype"))); }
                }
                case USER -> {
                    String initial = r.getString("initialRelationKey");
                    if (initial != null) { records.stream().filter(v -> "USER_UNIT".equals(v.getString("objectType")) && initial.equals(v.getString("sourceKey"))).findFirst().ifPresent(v -> relationDependencies(deps, v.getJSONObject("extra"), false)); }
                }
                case USER_UNIT -> relationDependencies(deps, extra, true);
                case USER_ROLE -> { add(deps, MigrationObjectType.USER, extra.getString("usercode")); add(deps, MigrationObjectType.ROLE, extra.getString("rolecode")); }
                case DICTIONARY, POSITION -> {
                    if (extra.containsKey("datacode")) {
                        add(deps, type, MigrationNativeAdapter.key(extra.getString("catalogcode")));
                        String parent = extra.getString("extracode");
                        if (r.getBooleanValue("treeDictionary") && r.getJSONObject("source").get("parentCode") != null && parent != null && !parent.isBlank()) { add(deps, type, MigrationNativeAdapter.key(extra.getString("catalogcode"), parent)); }
                    }
                }
                default -> { }
            }
            r.put("dependencies", deps);
        }
        boolean changed;
        do {
            changed = false;
            for (var e : indexed.entrySet()) {
                if (!Boolean.TRUE.equals(usable.get(e.getKey()))) { continue; }
                for (String dep : e.getValue().getJSONArray("dependencies").toJavaList(String.class)) {
                    if (!Boolean.TRUE.equals(usable.get(dep))) { usable.put(e.getKey(), false); e.getValue().put("problem", "DEPENDENCY"); changed = true; break; }
                }
            }
        } while (changed);
        for (JSONObject r : records) {
            List<String> waiting = r.getJSONArray("dependencies").toJavaList(String.class).stream()
                    .filter(id -> planned.containsKey(id) && planned.get(id).getJSONObject("data").getBooleanValue("planned")).toList();
            r.put("waitingFor", waiting);
        }
    }
    public static String groupId(JSONObject row) {
        JSONObject data = row.getJSONObject("data"); String type = data.getString("objectType");
        String reason = Objects.toString(data.getString("problem"), row.getString("state"));
        String catalog = data.getJSONObject("extra") == null ? "" : Objects.toString(data.getJSONObject("extra").getString("catalogcode"), "");
        return MigrationFingerprint.of(Arrays.asList(type, reason, catalog, ruleValue(data)));
    }
    public static Object ruleValue(JSONObject data) {
        JSONObject extra = data.getJSONObject("extra");
        if (extra == null) { return null; }
        String reason = data.getString("problem");
        if ("DICTIONARY_STATUS_SEMANTICS".equals(reason)) { return extra.get("datatag"); }
        if (Set.of("DICTIONARY_PARENT_MISSING", "DICTIONARY_CYCLE").contains(Objects.toString(reason, ""))) { return extra.get("extracode"); }
        return null;
    }
    public static List<JSONObject> groups(List<JSONObject> rows) {
        Map<String, JSONObject> groups = new LinkedHashMap<>();
        for (JSONObject row : rows) {
            if (!Set.of("CONFLICT", "MATCH_REQUIRED", "DEPENDENCY").contains(row.getString("state"))) { continue; }
            JSONObject data = row.getJSONObject("data"); String id = groupId(row);
            JSONObject group = groups.computeIfAbsent(id, ignored -> JSONObject.of("groupId", id, "objectType", data.get("objectType"), "reason", Objects.toString(data.getString("problem"), row.getString("state")), "rawValue", ruleValue(data), "catalog", data.getJSONObject("extra") == null ? null : data.getJSONObject("extra").get("catalogcode"), "count", 0, "samples", new com.alibaba.fastjson2.JSONArray()));
            group.put("count", group.getIntValue("count") + 1);
            if (group.getJSONArray("samples").size() < 5) { group.getJSONArray("samples").add(JSONObject.of("itemId", row.get("id"), "sourceKey", data.get("sourceKey"), "source", data.get("source"), "target", data.get("target"), "fields", data.get("fields"), "candidates", data.get("candidates"))); }
        }
        return new ArrayList<>(groups.values());
    }
}
