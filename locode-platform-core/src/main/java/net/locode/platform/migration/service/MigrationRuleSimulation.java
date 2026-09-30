package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** Validates and applies decisions only to private copies; persistence belongs to the coordinator. */
public final class MigrationRuleSimulation {
    private MigrationRuleSimulation() { }
    public static final List<String> PRESETS = List.of("EMPTY_STATUS_T", "KNOWN_TAGS_T", "NATIVE_CATALOGS", "IDENTICAL_DUPLICATES", "JSDQ_ROOT", "EQUIPMENT_ROOT");
    public record Result(JSONObject config, Map<String, JSONObject> mappings, Set<String> touched,
                         Set<String> direct, List<JSONObject> groups) { }

    public static Result apply(JSONObject request, List<JSONObject> rows, JSONObject originalConfig,
            Map<String, JSONObject> originals, Map<MigrationObjectType, Map<String, JSONObject>> targets,
            String actor) {
        JSONObject config = MigrationEvaluation.copy(originalConfig);
        Map<String, JSONObject> maps = MigrationEvaluation.copyMappings(originals);
        Set<String> touched = new HashSet<>(), direct = new HashSet<>(), usedGroups = new HashSet<>();
        List<JSONObject> previews = new ArrayList<>();
        List<String> presets = request.getJSONArray("presets") == null ? List.of() : request.getJSONArray("presets").toJavaList(String.class);
        if (new HashSet<>(presets).size() != presets.size() || !PRESETS.containsAll(presets)) { throw MigrationPolicy.error("invalid_request"); }
        for (String preset : presets) {
            Set<String> affected = new HashSet<>();
            if ("EMPTY_STATUS_T".equals(preset)) {
                config.put("dictionaryEmptyStatus", "T");
                rows.stream().filter(MigrationRuleSimulation::dictionaryItem).filter(r -> {
                    String tag = extra(r).getString("datatag"); return tag == null || tag.isBlank();
                }).forEach(r -> affected.add(r.getString("id")));
            } else if ("KNOWN_TAGS_T".equals(preset)) {
                for (String[] rule : new String[][]{{"SYSPARAM", "F"}, {"WFNotice", "F"}, {"WTPG", "F"}, {"WFExpireOpt", "N"}, {"SYSPARAM", "1"}, {"processName", "S"}}) {
                    // Existing explicit directory rules take precedence over recommendations.
                    rules(config).putIfAbsent(MigrationProjection.ruleKey(rule[0], "status", rule[1]),
                            JSONObject.of("catalog", rule[0], "rawValue", rule[1], "value", "T", "operator", actor));
                    rows.stream().filter(MigrationRuleSimulation::dictionaryItem).filter(r -> rule[0].equals(extra(r).getString("catalogcode")) && rule[1].equals(extra(r).getString("datatag"))).forEach(r -> affected.add(r.getString("id")));
                }
            } else if ("IDENTICAL_DUPLICATES".equals(preset)) {
                config.put("dictionaryDedupeIdentical", true);
                rows.stream().filter(r -> r.getJSONObject("data").getJSONArray("duplicateSourceRows") != null)
                        .filter(r -> r.getJSONObject("data").getJSONArray("duplicateSourceRows").stream().map(MigrationFingerprint::of).distinct().count() == 1)
                        .forEach(r -> affected.add(r.getString("id")));
            } else if ("NATIVE_CATALOGS".equals(preset)) {
                for (JSONObject row : rows) {
                    JSONObject d = row.getJSONObject("data");
                    if (!"POSITION".equals(d.getString("objectType")) || MigrationEffects.parts(d.getString("sourceKey")).length != 1) { continue; }
                    String targetKey = MigrationNativeAdapter.key(MigrationProjection.catalog(extra(row).getString("catalogcode")));
                    if (!targets.get(MigrationObjectType.POSITION).containsKey(targetKey)) { continue; }
                    // Do not replace an earlier explicit field decision or a committed baseline.
                    JSONObject existing = maps.get(mapId(d));
                    if (existing != null && (existing.getJSONObject("data").get("sourceBaseline") != null || existing.getJSONObject("data").get("fieldPolicy") != null)) { continue; }
                    bind(row, targetKey, true, maps, targets, touched, actor);
                    affected.add(row.getString("id"));
                }
            } else {
                String catalog = "JSDQ_ROOT".equals(preset) ? "jsdq" : "equipment";
                String code = "JSDQ_ROOT".equals(preset) ? "321000" : "equipment";
                String parent = "JSDQ_ROOT".equals(preset) ? "321000" : "0";
                for (JSONObject row : rows) {
                    if (catalog.equals(extra(row).getString("catalogcode")) && code.equals(extra(row).getString("datacode"))) {
                        if (!parent.equals(extra(row).getString("extracode"))) { throw MigrationPolicy.error("source_changed"); }
                        exactRoot(config, catalog, code, parent, actor); affected.add(row.getString("id"));
                    }
                }
            }
            direct.addAll(affected);
            previews.add(JSONObject.of("preset", preset, "count", affected.size()));
        }
        if (request.containsKey("initialRelationRule")) {
            if (!(request.get("initialRelationRule") instanceof Boolean)) { throw MigrationPolicy.error("invalid_request"); }
            config.put("initialRelationRule", request.getBooleanValue("initialRelationRule"));
            config.put("initialRelationRulesOperator", actor);
            Set<String> affected = new HashSet<>();
            rows.stream().filter(r -> "USER".equals(r.getJSONObject("data").getString("objectType"))
                    && "INITIAL_UNIT_CONFIRMATION".equals(r.getJSONObject("data").getString("problem")))
                    .forEach(r -> affected.add(r.getString("id")));
            direct.addAll(affected);
            previews.add(JSONObject.of("rule", "INITIAL_RELATION_RULE", "count", affected.size()));
        }
        var decisions = request.getJSONArray("decisions");
        if (decisions != null) {
            if (decisions.size() > 500) { throw MigrationPolicy.error("invalid_request"); }
            List<JSONObject> ordered = decisions.toJavaList(JSONObject.class).stream().sorted(Comparator.comparing(d -> Objects.toString(d.getString("groupId"), ""))).toList();
            for (JSONObject decision : ordered) {
                String group = decision.getString("groupId"), action = decision.getString("decision");
                if (group == null || !usedGroups.add(group) || action == null) { throw MigrationPolicy.error("invalid_request"); }
                List<JSONObject> selected = rows.stream().filter(MigrationEvaluation::issue).filter(r -> group.equals(MigrationWorkbench.groupId(r))).toList();
                if (selected.isEmpty()) { throw MigrationPolicy.error("not_found"); }
                for (JSONObject row : selected) { applyDecision(row, selected, action, decision, config, maps, targets, touched, actor); direct.add(row.getString("id")); }
                previews.add(JSONObject.of("groupId", group, "decision", action, "count", selected.size()));
            }
        }
        if (!request.containsKey("initialRelationRule") && presets.isEmpty() && (decisions == null || decisions.isEmpty())) { throw MigrationPolicy.error("invalid_request"); }
        config.put("dictionaryRulesOperator", actor);
        return new Result(config, maps, touched, direct, previews);
    }

    private static void applyDecision(JSONObject row, List<JSONObject> group, String action, JSONObject decision,
            JSONObject config, Map<String, JSONObject> maps, Map<MigrationObjectType, Map<String, JSONObject>> targets,
            Set<String> touched, String actor) {
        JSONObject d = row.getJSONObject("data"); String reason = Objects.toString(d.getString("problem"), row.getString("state"));
        var type = MigrationObjectType.valueOf(d.getString("objectType"));
        String key = d.getString("sourceKey"), targetKey = d.getString("targetKey");
        if (key == null || d.getJSONObject("source") == null) { throw MigrationPolicy.error("unsupported"); }
        if (action.startsWith("STATUS_")) {
            if (!Set.of("STATUS_T", "STATUS_F").contains(action) || !"DICTIONARY_STATUS_SEMANTICS".equals(reason)) { throw MigrationPolicy.error("unsupported"); }
            String raw = extra(row).getString("datatag"), catalog = extra(row).getString("catalogcode");
            rules(config).put(MigrationProjection.ruleKey(catalog, "status", raw), JSONObject.of("catalog", catalog, "rawValue", raw, "value", action.substring(7), "operator", actor));
            return;
        }
        if ("ROOT_PARENT".equals(action)) {
            if (!Set.of("DICTIONARY_PARENT_MISSING", "DICTIONARY_CYCLE").contains(reason)) { throw MigrationPolicy.error("unsupported"); }
            // Legacy group action remains explicit, but is stored as exact record selectors.
            exactRoot(config, extra(row).getString("catalogcode"), extra(row).getString("datacode"), extra(row).getString("extracode"), actor); return;
        }
        if (Set.of("BIND_UNIQUE", "BIND_KEEP_TARGET").contains(action)) {
            if (decision.getString("targetKey") != null) { targetKey = decision.getString("targetKey"); }
            else {
                var candidates = d.getJSONArray("candidates");
                if (candidates == null || candidates.size() != 1) { throw MigrationPolicy.error("scope_or_dependency"); }
                targetKey = candidates.getString(0);
            }
            bind(row, targetKey, "BIND_KEEP_TARGET".equals(action), maps, targets, touched, actor); return;
        }
        if ("IGNORE".equals(action)) { mapping(d, maps, touched, actor).getJSONObject("data").put("disposition", "IGNORE"); return; }
        if ("NEW_ID".equals(action)) {
            if (!Set.of("PRIMARY_KEY_OCCUPIED", "INVALID_PRIMARY_KEY", "PRIMARY_KEY_EQUIVALENT").contains(reason)
                    || !Set.of(MigrationObjectType.USER, MigrationObjectType.UNIT, MigrationObjectType.ROLE, MigrationObjectType.DICTIONARY).contains(type)) { throw MigrationPolicy.error("unsupported"); }
            JSONObject existing = maps.get(mapId(d));
            if (existing != null && existing.getJSONObject("data").get("sourceBaseline") != null) { throw MigrationPolicy.error("root_in_use"); }
            String allocated = allocated(key, row.getJSONObject("data").getString("comparisonId"));
            if (type == MigrationObjectType.DICTIONARY) {
                String[] parts = MigrationEffects.parts(key); String catalog = parts[0];
                String catalogId = MigrationProjection.mappingKey(type, MigrationNativeAdapter.key(catalog));
                boolean wholeCatalog = parts.length == 1 || "PRIMARY_KEY_OCCUPIED".equals(reason)
                        || group.stream().anyMatch(r -> MigrationEffects.parts(r.getJSONObject("data").getString("sourceKey")).length == 1);
                JSONObject catalogMap = maps.get(catalogId);
                if (wholeCatalog) {
                    String next = allocated(MigrationNativeAdapter.key(catalog), d.getString("comparisonId"));
                    if (catalogMap != null) {
                        if (catalogMap.getJSONObject("data").get("sourceBaseline") != null) { throw MigrationPolicy.error("root_in_use"); }
                        String mapped = catalogMap.getJSONObject("data").getString("targetKey");
                        if (mapped != null && !MigrationNativeAdapter.key(catalog).equals(mapped)) { next = MigrationEffects.parts(mapped)[0]; }
                    }
                    if (parts.length == 2 && catalogMap == null) {
                        JSONObject cd = JSONObject.of("objectType", type.name(), "sourceKey", MigrationNativeAdapter.key(catalog));
                        JSONObject md = mapping(cd, maps, touched, actor).getJSONObject("data"); md.put("targetKey", MigrationNativeAdapter.key(next)); md.put("planned", true);
                    }
                    allocated = parts.length == 1 ? MigrationNativeAdapter.key(next) : MigrationNativeAdapter.key(next, parts[1]);
                } else {
                    if (catalogMap != null && catalogMap.getJSONObject("data").getString("targetKey") != null) { catalog = MigrationEffects.parts(catalogMap.getJSONObject("data").getString("targetKey"))[0]; }
                    allocated = MigrationNativeAdapter.key(catalog, allocated);
                }
            }
            if (targets.get(type).containsKey(allocated)) { throw MigrationPolicy.error("stale"); }
            JSONObject md = mapping(d, maps, touched, actor).getJSONObject("data"); md.put("targetKey", allocated); md.put("planned", true); return;
        }
        if (!Set.of("SOURCE", "TARGET").contains(action) || d.getJSONObject("target") == null) { throw MigrationPolicy.error("unsupported"); }
        bind(row, targetKey, false, maps, targets, touched, actor);
        JSONObject data = maps.get(mapId(d)).getJSONObject("data"); JSONObject fields = new JSONObject(), policy = data.getJSONObject("fieldPolicy");
        if (policy == null) { policy = new JSONObject(); }
        for (String field : d.getJSONObject("source").keySet()) { fields.put(field, action); if ("TARGET".equals(action)) { policy.put(field, action); } else { policy.remove(field); } }
        data.put("fields", fields); data.put("fieldPolicy", policy);
    }
    private static String allocated(String key, String comparison) { return "m" + MigrationFingerprint.of(Arrays.asList(MigrationPolicy.TENANT, MigrationPolicy.SOURCE, comparison, key)).substring(0, 21); }
    private static void bind(JSONObject row, String key, boolean keep, Map<String, JSONObject> maps,
            Map<MigrationObjectType, Map<String, JSONObject>> targets, Set<String> touched, String actor) {
        JSONObject d = row.getJSONObject("data"); var type = MigrationObjectType.valueOf(d.getString("objectType"));
        JSONObject target = targets.get(type).get(key); if (target == null) { throw MigrationPolicy.error("scope_or_dependency"); }
        JSONObject source = d.getJSONObject("source"); String[] parts = MigrationEffects.parts(d.getString("sourceKey"));
        if (Set.of(MigrationObjectType.DICTIONARY, MigrationObjectType.POSITION).contains(type) && parts.length == 1) {
            if (MigrationEffects.parts(key).length != 1 || !Objects.equals(source.get("catalogType"), target.get("catalogType"))) { throw MigrationPolicy.error("catalog_structure"); }
            if (type == MigrationObjectType.POSITION && !MigrationNativeAdapter.key(MigrationProjection.catalog(parts[0])).equals(key)) { throw MigrationPolicy.error("scope_or_dependency"); }
        }
        JSONObject existing = maps.get(mapId(d));
        if (existing != null && existing.getJSONObject("data").get("sourceBaseline") != null && !Objects.equals(key, existing.getJSONObject("data").getString("targetKey"))) { throw MigrationPolicy.error("root_in_use"); }
        JSONObject data = mapping(d, maps, touched, actor).getJSONObject("data");
        data.put("targetKey", key); data.put("planned", false); data.put("disposition", "BIND");
        data.put("decisionFingerprint", MigrationFingerprint.of(List.of(d.getString("sourceFingerprint"), MigrationFingerprint.of(target))));
        if (keep) {
            JSONObject policy = new JSONObject(); for (String field : source.keySet()) { policy.put(field, "TARGET"); }
            data.put("fieldPolicy", policy); data.put("fields", policy);
        }
    }
    private static JSONObject mapping(JSONObject d, Map<String, JSONObject> maps, Set<String> touched, String actor) {
        String id = mapId(d); JSONObject m = maps.get(id);
        if (m == null) { m = JSONObject.of("id", id, "version", 0L, "state", "CONFIRMED", "data", JSONObject.of("objectType", d.get("objectType"), "sourceKey", d.get("sourceKey"))); maps.put(id, m); }
        if (touched.add(id)) { m.put("version", m.getLongValue("version") + 1); }
        m.getJSONObject("data").put("operator", actor); return m;
    }
    private static String mapId(JSONObject d) { return MigrationProjection.mappingKey(MigrationObjectType.valueOf(d.getString("objectType")), d.getString("sourceKey")); }
    private static JSONObject extra(JSONObject row) { JSONObject v = row.getJSONObject("data").getJSONObject("extra"); return v == null ? new JSONObject() : v; }
    private static boolean dictionaryItem(JSONObject row) { JSONObject d = row.getJSONObject("data"); return Set.of("DICTIONARY", "POSITION").contains(d.getString("objectType")) && MigrationEffects.parts(d.getString("sourceKey")).length == 2; }
    private static JSONObject rules(JSONObject config) { if (config.getJSONObject("dictionaryRules") == null) { config.put("dictionaryRules", new JSONObject()); } return config.getJSONObject("dictionaryRules"); }
    private static void exactRoot(JSONObject config, String catalog, String code, String parent, String actor) {
        if (config.getJSONObject("dictionaryParentRules") == null) { config.put("dictionaryParentRules", new JSONObject()); }
        config.getJSONObject("dictionaryParentRules").putIfAbsent(MigrationProjection.ruleKey(catalog, code, parent),
                JSONObject.of("catalog", catalog, "code", code, "rawParent", parent, "parentCode", null, "operator", actor));
    }
}
