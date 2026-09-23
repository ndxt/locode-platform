package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;

import java.util.*;

/** Read models over immutable comparison/run snapshots; never queries or mutates native business data. */
public final class MigrationEffects {
    private MigrationEffects() { }
    public static final List<String> ACTIONS = List.of("CREATE", "UPDATE", "UNCHANGED", "PRESERVE", "SKIP", "FAILED");
    private static JSONObject object(JSONObject parent, String key) { JSONObject result = parent.getJSONObject(key); return result == null ? new JSONObject() : result; }
    private static String name(JSONObject value, String fallback) {
        for (String key : List.of("catalogName", "dataValue", "unitName", "userName", "loginName", "roleName")) {
            if (value.getString(key) != null && !value.getString(key).isBlank()) { return value.getString(key); }
        }
        return Objects.toString(fallback, "—");
    }
    public static String action(JSONObject row, boolean inactive) {
        JSONObject d = row.getJSONObject("data");
        if (Set.of("SUCCESS", "FAILED", "SKIPPED").contains(row.getString("state"))) {
            return d.getString("action") != null ? d.getString("action") : "FAILED".equals(row.getString("state")) ? "FAILED" : "SKIPPED".equals(row.getString("state")) ? "SKIP" : Objects.equals(d.get("before"), d.get("after")) ? "UNCHANGED" : d.get("before") == null ? "CREATE" : "UPDATE";
        }
        if ("TARGET_ONLY".equals(row.getString("state"))) { return "PRESERVE"; }
        if (!MigrationScope.executable(row, inactive) || d.getString("scopeBlockReason") != null) { return "SKIP"; }
        if (d.getBooleanValue("createdWithUser")) { return "UNCHANGED"; }
        return switch (row.getString("state")) { case "NEW" -> "CREATE"; case "UPDATE" -> "UPDATE"; case "TARGET_PRESERVED" -> "PRESERVE"; default -> "UNCHANGED"; };
    }
    public static List<JSONObject> decorate(List<JSONObject> rows, boolean inactive) {
        Map<String, String> sourceNames = new HashMap<>(), targetNames = new HashMap<>(), catalogAliases = new HashMap<>();
        for (JSONObject row : rows) {
            JSONObject d = row.getJSONObject("data"); String type = d.getString("objectType");
            if (d.getString("sourceKey") != null) { sourceNames.put(type + ":" + d.getString("sourceKey"), name(object(d, "source"), d.getString("sourceKey"))); }
            if (d.getString("targetKey") != null) { targetNames.put(type + ":" + d.getString("targetKey"), name(object(d, "target"), name(object(d, "source"), d.getString("targetKey")))); }
            if (Set.of("DICTIONARY", "POSITION").contains(type) && parts(d.getString("sourceKey")).length == 1 && d.getString("targetKey") != null) {
                catalogAliases.put(type + ":" + parts(d.getString("targetKey"))[0], parts(d.getString("sourceKey"))[0]);
            }
        }
        Set<String> initialKeys = new HashSet<>();
        for (JSONObject row : rows) { JSONObject d = row.getJSONObject("data"); if ("USER".equals(d.getString("objectType")) && "NEW".equals(row.getString("state")) && d.getString("initialRelationKey") != null) { initialKeys.add(d.getString("initialRelationKey")); } }
        for (JSONObject row : rows) { JSONObject d = row.getJSONObject("data"); if ("USER_UNIT".equals(d.getString("objectType")) && "NEW".equals(row.getString("state")) && initialKeys.contains(d.getString("sourceKey"))) { d.put("createdWithUser", true); } }
        for (JSONObject row : rows) {
            JSONObject d = row.getJSONObject("data"), extra = object(d, "extra"), source = object(d, "source"), target = object(d, "target");
            String type = d.getString("objectType"), sourceKey = d.getString("sourceKey"), targetKey = d.getString("targetKey");
            String action = action(row, inactive); d.put("action", action);
            JSONObject expected = d.get("target") == null ? new JSONObject() : copy(target);
            if (Set.of("CREATE", "UPDATE").contains(action) || d.getBooleanValue("createdWithUser") && !"SKIP".equals(action)) { expected.putAll(object(d, "patch")); }
            d.put("expectedAfter", expected.isEmpty() && d.get("target") == null && !"CREATE".equals(action) ? null : expected);
            d.put("label", name(source.isEmpty() ? target : source, sourceKey == null ? targetKey : sourceKey));
            d.put("identityLabel", Objects.toString(sourceKey == null ? targetKey : sourceKey, "—"));
            d.put("entityKind", "RECORD");
            if (Set.of("DICTIONARY", "POSITION").contains(type)) {
                String[] identity = parts(sourceKey == null ? targetKey : sourceKey);
                if (identity.length > 0) {
                    String catalog = sourceKey == null ? catalogAliases.getOrDefault(type + ":" + identity[0], identity[0]) : identity[0];
                    d.put("catalogCode", catalog); d.put("catalogKey", MigrationNativeAdapter.key(type, catalog));
                    d.put("catalogName", sourceNames.getOrDefault(type + ":" + MigrationNativeAdapter.key(catalog), targetNames.getOrDefault(type + ":" + MigrationNativeAdapter.key(identity[0]), catalog)));
                    d.put("category", switch(catalog) { case "StationType" -> "ST"; case "RankType" -> "RT"; case "UnitType" -> "DT"; default -> catalog.equals(MigrationPolicy.TENANT + "-ST") ? "ST" : catalog.equals(MigrationPolicy.TENANT + "-RT") ? "RT" : catalog.equals(MigrationPolicy.TENANT + "-DT") ? "DT" : "ORDINARY"; });
                    d.put("entityKind", identity.length == 1 ? "CATALOG" : "ITEM"); d.put("identityLabel", identity[identity.length - 1]);
                    d.put("sourceParentKey", source.get("parentCode")); d.put("targetParentKey", target.get("parentCode"));
                }
            }
            if ("UNIT".equals(type)) { d.put("unitKey", sourceKey == null ? targetKey : sourceKey); d.put("sourceParentKey", extra.get("parentunit")); d.put("targetParentKey", target.get("parentUnit")); }
            if ("USER".equals(type)) { d.put("userKey", sourceKey == null ? targetKey : sourceKey); }
            if ("ROLE".equals(type)) { d.put("roleKey", sourceKey == null ? targetKey : sourceKey); }
            if (Set.of("USER_UNIT", "USER_ROLE").contains(type)) {
                d.put("userKey", extra.getOrDefault("usercode", target.get("userCode")));
                d.put("unitKey", extra.getOrDefault("unitcode", target.get("unitCode")));
                d.put("roleKey", extra.getOrDefault("rolecode", target.get("roleCode")));
                String user = sourceNames.getOrDefault("USER:" + d.getString("userKey"), targetNames.getOrDefault("USER:" + target.getString("userCode"), d.getString("userKey")));
                String other = "USER_UNIT".equals(type) ? sourceNames.getOrDefault("UNIT:" + d.getString("unitKey"), targetNames.getOrDefault("UNIT:" + target.getString("unitCode"), d.getString("unitKey"))) : sourceNames.getOrDefault("ROLE:" + d.getString("roleKey"), targetNames.getOrDefault("ROLE:" + target.getString("roleCode"), d.getString("roleKey")));
                d.put("groupName", "USER_UNIT".equals(type) ? user : other);
                d.put("label", Objects.toString(user, "—") + " · " + Objects.toString(other, "—"));
                d.put("identityLabel", Objects.toString(d.getString("userKey"), "—"));
            }
            JSONObject sourceDisplay = display(source, targetNames), targetDisplay = display(target, targetNames), expectedDisplay = display(expected, targetNames);
            if ("USER_UNIT".equals(type) || "USER_ROLE".equals(type)) {
                for (String[] pair : List.of(new String[]{"userCode", "usercode", "USER"}, new String[]{"unitCode", "unitcode", "UNIT"}, new String[]{"roleCode", "rolecode", "ROLE"})) {
                    if (extra.getString(pair[1]) != null) { sourceDisplay.put(pair[0], sourceNames.getOrDefault(pair[2] + ":" + extra.getString(pair[1]), extra.getString(pair[1]))); }
                }
            }
            if ("USER".equals(type)) {
                var initial = d.getJSONArray("initialRelations");
                if (initial != null) { sourceDisplay.put("initialRelations", initial.stream().map(value -> {
                    JSONObject relation = ((JSONObject)value).getJSONObject("extra");
                    return sourceNames.getOrDefault("UNIT:" + relation.getString("unitcode"), relation.getString("unitcode")) + " / " + sourceNames.getOrDefault("POSITION:" + MigrationNativeAdapter.key("StationType", relation.getString("userstation")), Objects.toString(relation.get("userstation"), "—"));
                }).toList()); }
                List<String> actual = new ArrayList<>();
                for (JSONObject rel : rows) { JSONObject rd = rel.getJSONObject("data"), rt = object(rd, "target"); if ("USER_UNIT".equals(rd.getString("objectType")) && targetKey != null && targetKey.equals(rt.getString("userCode"))) { actual.add(targetNames.getOrDefault("UNIT:" + rt.getString("unitCode"), Objects.toString(rt.get("unitCode"), "—")) + " / " + Objects.toString(display(rt, targetNames).get("userStation"), "—")); } }
                targetDisplay.put("initialRelations", actual);
                expectedDisplay.put("initialRelations", actual);
                if ("CREATE".equals(action) && initial != null) { for (Object value : initial) { JSONObject relation = (JSONObject)value; if (Objects.equals(d.get("initialRelationKey"), relation.get("sourceKey"))) { expectedDisplay.put("initialRelations", List.of(display(object(relation, "source"), targetNames))); } } }
            }
            if ("ROLE".equals(type)) {
                sourceDisplay.put("memberCount", rows.stream().filter(r -> "USER_ROLE".equals(r.getJSONObject("data").getString("objectType")) && Objects.equals(sourceKey, object(r.getJSONObject("data"), "extra").getString("rolecode")) && sourceKey != null).count());
                targetDisplay.put("memberCount", rows.stream().filter(r -> "USER_ROLE".equals(r.getJSONObject("data").getString("objectType")) && Objects.equals(targetKey, object(r.getJSONObject("data"), "target").getString("roleCode")) && targetKey != null).count());
                expectedDisplay.put("memberCount", targetDisplay.get("memberCount"));
            }
            d.put("sourceDisplay", sourceDisplay); d.put("targetDisplay", targetDisplay); d.put("expectedDisplay", expectedDisplay);
            Set<String> fields = new LinkedHashSet<>(source.keySet()); fields.addAll(target.keySet()); fields.removeIf(k -> k.startsWith("_"));
            d.put("changedFields", fields.stream().filter(k -> !MigrationDiff.same(source.get(k), target.get(k))).toList());
        }
        return rows;
    }
    private static JSONObject copy(JSONObject value) {
        return JSON.parseObject(JSON.toJSONString(value, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
    }
    public static JSONObject display(JSONObject values, Map<String, String> names) {
        JSONObject result = copy(values); result.keySet().removeIf(k -> k.startsWith("_"));
        for (String[] field : List.of(new String[]{"parentUnit", "UNIT"}, new String[]{"unitCode", "UNIT"}, new String[]{"userCode", "USER"}, new String[]{"roleCode", "ROLE"})) {
            if (result.getString(field[0]) != null) { result.put(field[0], names.getOrDefault(field[1] + ":" + result.getString(field[0]), result.getString(field[0]))); }
        }
        for (String[] field : List.of(new String[]{"userStation", "ST"}, new String[]{"userRank", "RT"}, new String[]{"unitType", "DT"})) {
            if (result.getString(field[0]) != null) { result.put(field[0], names.getOrDefault("POSITION:" + MigrationNativeAdapter.key(MigrationPolicy.TENANT + "-" + field[1], result.getString(field[0])), result.getString(field[0]))); }
        }
        return result;
    }
    public static String[] parts(String key) {
        if (key == null || !key.startsWith("[")) { return new String[0]; }
        try { return JSON.parseObject(key, String[].class); } catch (RuntimeException invalid) { return new String[0]; }
    }
    public static boolean issue(JSONObject row, boolean inactive) {
        JSONObject d = row.getJSONObject("data");
        if (Set.of("IGNORED", "HISTORICAL", "TARGET_ONLY").contains(row.getString("state"))) { return false; }
        return (inactive || d.get("source") == null || d.getBooleanValue("active") || "READ_FAILED".equals(row.getString("state")))
                && (MigrationEvaluation.issue(row) || d.getString("scopeBlockReason") != null);
    }
    public static JSONObject summary(List<JSONObject> rows, boolean inactive) {
        JSONObject counts = new JSONObject(); ACTIONS.forEach(a -> counts.put(a, 0));
        int sourceCount = 0, catalogs = 0, items = 0, issues = 0, catalogIssues = 0, itemIssues = 0, dependencyIssues = 0, withUser = 0; Set<String> targets = new HashSet<>();
        for (JSONObject row : rows) {
            JSONObject d = row.getJSONObject("data"); String action = action(row, inactive); counts.put(action, counts.getIntValue(action) + 1);
            if (d.get("source") != null && d.getString("sourceKey") != null && !d.getString("sourceKey").startsWith("READ:")) { sourceCount++; if ("CATALOG".equals(d.getString("entityKind"))) { catalogs++; } else if ("ITEM".equals(d.getString("entityKind"))) { items++; } }
            if (d.getBooleanValue("createdWithUser") && !"SKIP".equals(action)) { withUser++; }
            if (d.get("target") != null) { targets.add(d.getString("objectType") + ":" + d.getString("targetKey")); }
            if (issue(row, inactive)) {
                issues++; if ("CATALOG".equals(d.getString("entityKind"))) { catalogIssues++; } else if ("ITEM".equals(d.getString("entityKind"))) { itemIssues++; }
                if ("DEPENDENCY".equals(row.getString("state"))) { dependencyIssues++; }
            }
        }
        return JSONObject.of("source", sourceCount, "sourceCatalogs", catalogs, "sourceItems", items, "target", targets.size(), "expectedTarget", targets.size() + counts.getIntValue("CREATE") + withUser, "createdWithUser", withUser, "actions", counts, "issues", issues, "catalogIssues", catalogIssues, "itemIssues", itemIssues, "dependencyIssues", dependencyIssues, "total", rows.size());
    }
    public static List<JSONObject> collections(List<JSONObject> all, int stage, boolean inactive) {
        Map<String, List<JSONObject>> groups = new LinkedHashMap<>();
        for (JSONObject row : all) {
            if (MigrationScope.stage(row) != stage) { continue; }
            JSONObject d = row.getJSONObject("data"); String key = stage == 1 ? d.getString("catalogKey") : stage == 5 ? d.getString("userKey") : stage == 6 ? d.getString("roleKey") : null;
            if (key != null) { groups.computeIfAbsent(key, ignored -> new ArrayList<>()).add(row); }
        }
        List<JSONObject> result = new ArrayList<>();
        groups.forEach((key, rows) -> {
            JSONObject sample = rows.get(0).getJSONObject("data"); String name = stage == 1 ? sample.getString("catalogName") : key;
            if (stage == 5 || stage == 6) { String type = stage == 5 ? "USER" : "ROLE"; name = all.stream().map(r -> r.getJSONObject("data")).filter(d -> type.equals(d.getString("objectType")) && (key.equals(d.getString("sourceKey")) || key.equals(d.getString("targetKey")))).map(d -> d.getString("label")).findFirst().orElse(key); }
            result.add(JSONObject.of("key", key, "name", name, "code", stage == 1 ? sample.get("catalogCode") : key, "category", sample.get("category"), "summary", summary(rows, inactive), "tree", rows.stream().anyMatch(r -> r.getJSONObject("data").getBooleanValue("treeDictionary"))));
        });
        result.sort(Comparator.comparing(r -> r.getString("name"), Comparator.nullsLast(String::compareTo)));
        return result;
    }
}
