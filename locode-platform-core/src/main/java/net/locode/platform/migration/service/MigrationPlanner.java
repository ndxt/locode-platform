package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** Plans identities before relationships. Provisional identities are never persisted as completed mappings. */
public final class MigrationPlanner {
    private MigrationPlanner() { }
    public record Plan(List<JSONObject> records, Map<String, JSONObject> mappings) { }
    public static Plan plan(Map<LegacyMigrationReader.Table, JSONObject> source, Map<String, JSONObject> confirmed,
                            JSONObject config, Map<MigrationObjectType, Map<String, JSONObject>> targets,
                            MigrationNativeAdapter nativeTarget) {
        Map<String, JSONObject> planned = new HashMap<>(confirmed);
        Map<String, String> occupancy = new HashMap<>();
        List<JSONObject> records = MigrationProjection.project(source, planned, config);
        // Catalogs and parent entities get deterministic identities first. Relationships then resolve to them.
        for (int pass = 0; pass < 3; pass++) {
            records = MigrationProjection.project(source, planned, config);
            for (JSONObject record : records) {
                MigrationObjectType type = MigrationObjectType.valueOf(record.getString("objectType"));
                String key = record.getString("sourceKey"), mapId = MigrationProjection.mappingKey(type, key);
                if (planned.containsKey(mapId) || "READ_FAILED".equals(record.getString("problem"))) { continue; }
                String identity = identity(type, key, planned);
                if (identity == null) { continue; }
                var targetRows = targets.get(type);
                String collision = keyProblem(nativeTarget, type, identity, record.getJSONObject("source"), occupancy);
                if (collision != null) { record.put("identityProblem", collision); continue; }
                JSONObject candidate = MigrationComparison.compare(record, targetRows, confirmed);
                // A unique candidate with a different key remains an explicit, batch-confirmable binding.
                if (!targetRows.containsKey(identity) && candidate.getJSONArray("candidates") != null && !candidate.getJSONArray("candidates").isEmpty()) { continue; }
                JSONObject data = JSONObject.of("objectType", type.name(), "sourceKey", key, "targetKey", identity,
                        "planned", !targetRows.containsKey(identity), "primaryMatch", targetRows.containsKey(identity));
                planned.put(mapId, JSONObject.of("id", mapId, "version", 0L, "state", "PLANNED", "data", data));
            }
        }
        records = MigrationProjection.project(source, planned, config);
        Map<String, List<JSONObject>> identities = new HashMap<>();
        for (JSONObject record : records) {
            MigrationObjectType type = MigrationObjectType.valueOf(record.getString("objectType"));
            if (type != MigrationObjectType.DICTIONARY && type != MigrationObjectType.POSITION || "READ_FAILED".equals(record.getString("problem"))) { continue; }
            String identity = identity(type, record.getString("sourceKey"), planned);
            JSONObject binding = planned.get(MigrationProjection.mappingKey(type, record.getString("sourceKey")));
            if (binding != null && "IGNORE".equals(binding.getJSONObject("data").getString("disposition"))) { continue; }
            if (binding != null) { identity = binding.getJSONObject("data").getString("targetKey"); }
            String token = nativeTarget.dictionaryIdentityToken(identity);
            identities.computeIfAbsent(Objects.toString(token, identity), ignored -> new ArrayList<>()).add(record);
        }
        Set<String> collisions = new HashSet<>();
        for (List<JSONObject> group : identities.values()) {
            if (group.stream().map(r -> r.getString("sourceKey")).distinct().count() < 2) { continue; }
            for (JSONObject row : group) {
                String id = MigrationProjection.mappingKey(MigrationObjectType.valueOf(row.getString("objectType")), row.getString("sourceKey"));
                if (!confirmed.containsKey(id)) { collisions.add(id); }
            }
        }
        for (JSONObject record : records) {
            MigrationObjectType type = MigrationObjectType.valueOf(record.getString("objectType"));
            JSONObject map = planned.get(MigrationProjection.mappingKey(type, record.getString("sourceKey")));
            String identity = map == null ? identity(type, record.getString("sourceKey"), planned) : map.getJSONObject("data").getString("targetKey");
            if (identity != null && !"READ_FAILED".equals(record.getString("problem"))) {
                String problem = keyProblem(nativeTarget, type, identity, record.getJSONObject("source"), occupancy);
                if (problem != null) { record.put("problem", problem); }
            }
            if (type == MigrationObjectType.USER) {
                List<JSONObject> relations = records.stream().filter(r -> "USER_UNIT".equals(r.getString("objectType")) && Objects.equals(record.getString("sourceKey"), r.getJSONObject("extra").getString("usercode"))).toList();
                record.put("initialRelations", relations);
                if (map != null && map.getJSONObject("data").getBooleanValue("planned")) {
                    JSONObject data = map.getJSONObject("data");
                    List<JSONObject> raw = relations.stream().map(r -> r.getJSONObject("extra")).toList();
                    String chosen = MigrationInitialRelation.confirmed(record.getJSONObject("extra"), raw, planned);
                    boolean staleChoice = data.getString("initialRelationSourceFingerprint") != null && chosen == null;
                    if (staleChoice) { record.put("problem", "INITIAL_RELATION_STALE"); }
                    if (chosen == null && !staleChoice && config.getBooleanValue("initialRelationRule")) {
                        List<JSONObject> primary = relations.stream().filter(r -> "T".equals(r.getJSONObject("extra").getString("isprimary"))).toList();
                        // Never discard a blocked primary membership in favour of a secondary department.
                        if (primary.size() == 1) { chosen = primary.get(0).getString("sourceKey"); }
                        else if (primary.isEmpty()) {
                            List<JSONObject> usable = new ArrayList<>();
                            for (JSONObject relation : relations) {
                                if (MigrationInitialRelation.available(relation, records, planned, targets)) { usable.add(relation); }
                            }
                            if (usable.size() == 1) { chosen = usable.get(0).getString("sourceKey"); }
                            else if (record.getString("problem") == null) { record.put("problem", usable.isEmpty() ? "INITIAL_RELATION_DEPENDENCY" : "INITIAL_RELATION_REQUIRED"); }
                        }
                    }
                    if (chosen == null && record.getString("problem") == null) { record.put("problem", "INITIAL_UNIT_CONFIRMATION"); }
                    if (chosen != null) {
                        data.put("initialRelationKey", chosen);
                        data.put("initialRelationSourceFingerprint", MigrationInitialRelation.fingerprint(record.getJSONObject("extra"), raw));
                    }
                    record.put("initialRelationKey", chosen);
                    record.put("initialRelationSourceFingerprint", MigrationInitialRelation.fingerprint(record.getJSONObject("extra"), raw));
                }
                if (nativeTarget.isForeignLogin(record.getJSONObject("source").getString("loginName"))) { record.put("problem", "CROSS_TENANT_LOGIN"); }
            }
            record.put("plannedTargetKey", identity);
            if (collisions.contains(MigrationProjection.mappingKey(type, record.getString("sourceKey")))) { record.put("problem", "PRIMARY_KEY_EQUIVALENT"); }
        }
        return new Plan(records, planned);
    }
    private static String keyProblem(MigrationNativeAdapter target, MigrationObjectType type, String identity, JSONObject source, Map<String, String> cache) {
        String key = type + ":" + identity;
        if (type == MigrationObjectType.USER) { key += ":" + source.getString("loginName"); }
        if (!cache.containsKey(key)) { cache.put(key, target.keyProblem(type, identity, source)); }
        return cache.get(key);
    }
    public static String identity(MigrationObjectType type, String key, Map<String, JSONObject> mappings) {
        if (key == null || key.startsWith("READ:")) { return null; }
        if (type == MigrationObjectType.UNIT || type == MigrationObjectType.USER || type == MigrationObjectType.ROLE) { return key; }
        String[] parts = JSON.parseObject(key, String[].class);
        if (type == MigrationObjectType.USER_UNIT) { return MigrationFingerprint.of(List.of(MigrationPolicy.TENANT, MigrationPolicy.SOURCE, "USER_UNIT", key)).substring(0, 32); }
        if (type == MigrationObjectType.USER_ROLE) {
            String user = MigrationProjection.mapped(mappings, MigrationObjectType.USER, parts[0]);
            String role = MigrationProjection.mapped(mappings, MigrationObjectType.ROLE, parts[1]);
            return user == null || role == null ? null : MigrationNativeAdapter.key(user, role);
        }
        String catalog = MigrationProjection.catalog(parts[0]);
        if (catalog == null) {
            String mapped = MigrationProjection.mapped(mappings, type, MigrationNativeAdapter.key(parts[0]));
            catalog = mapped == null ? parts[0] : JSON.parseArray(mapped).getString(0);
        }
        return parts.length == 1 ? MigrationNativeAdapter.key(catalog) : MigrationNativeAdapter.key(catalog, parts[1]);
    }
}
