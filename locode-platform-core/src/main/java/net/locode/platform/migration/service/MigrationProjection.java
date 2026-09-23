package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.*;

/** Converts only fields with equivalent target semantics; retains the allowlisted source row separately. */
public final class MigrationProjection {
    private MigrationProjection() { }
    public static String mappingKey(MigrationObjectType type, String key) {
        return MigrationFingerprint.of(List.of(MigrationPolicy.TENANT, MigrationPolicy.SOURCE, (type == MigrationObjectType.ROLE || type == MigrationObjectType.USER_ROLE) ? MigrationPolicy.APPLICATION : "TENANT", type.name(), key));
    }
    public static String mapped(Map<String, JSONObject> mappings, MigrationObjectType type, String key) {
        if (key == null) { return null; }
        JSONObject mapping = mappings.get(mappingKey(type, key));
        return mapping == null ? null : mapping.getJSONObject("data").getString("targetKey");
    }
    public static String catalog(String source) {
        return switch (source) {
            case "StationType" -> MigrationPolicy.TENANT + "-ST";
            case "RankType" -> MigrationPolicy.TENANT + "-RT";
            case "UnitType" -> MigrationPolicy.TENANT + "-DT";
            default -> null;
        };
    }
    public static List<JSONObject> project(Map<LegacyMigrationReader.Table, JSONObject> input,
                                          Map<String, JSONObject> mappings, JSONObject config) {
        List<JSONObject> records = new ArrayList<>();
        Map<String, JSONObject> units = new HashMap<>();
        for (JSONObject row : rows(input, LegacyMigrationReader.Table.UNIT)) { units.put(row.getString("unitcode"), row); }
        JSONObject placements = config.getJSONObject("rootPlacements") == null ? new JSONObject() : config.getJSONObject("rootPlacements");
        Set<String> roots = new HashSet<>(placements.keySet());
        if (config.getJSONObject("roots") != null) { roots.addAll(config.getJSONObject("roots").keySet()); }
        for (LegacyMigrationReader.Table table : LegacyMigrationReader.Table.values()) {
            JSONObject read = input.get(table);
            if (read == null || !"READY".equals(read.getString("status"))) {
                JSONObject failed = record(type(table, null), "READ:" + table, new JSONObject(), new JSONObject());
                failed.put("problem", "READ_FAILED"); records.add(failed);
                if (table == LegacyMigrationReader.Table.CATALOG || table == LegacyMigrationReader.Table.DICTIONARY) {
                    JSONObject positionFailure = record(MigrationObjectType.POSITION, "READ:" + table, new JSONObject(), new JSONObject());
                    positionFailure.put("problem", "READ_FAILED"); records.add(positionFailure);
                }
                continue;
            }
            for (JSONObject row : rows(input, table)) {
                MigrationObjectType type = type(table, row);
                JSONObject fields = new JSONObject(); String key; String problem = null;
                JSONObject dictionaryCatalog = null; boolean treeDictionary = false;
                switch (table) {
                    case UNIT -> {
                        key = row.getString("unitcode");
                        problem = MigrationPolicy.hierarchyProblem(key, units, roots);
                        fields = rename(row, "unitname", "unitName", "unitshortname", "unitShortName", "unitdesc", "unitDesc",
                                "unitorder", "unitOrder", "isvalid", "unitStatus", "depno", "depNo");
                        if (placements.containsKey(key)) {
                            JSONObject placement = placements.getJSONObject(key);
                            fields.put("parentUnit", "ROOT".equals(placement.getString("mode")) ? null : placement.getString("parentUnit"));
                        } else if (!roots.contains(key)) {
                            fields.put("parentUnit", mapped(mappings, MigrationObjectType.UNIT, row.getString("parentunit")));
                            if (fields.get("parentUnit") == null && problem == null) { problem = "DEPENDENCY"; }
                        }
                        String legacyType = row.getString("unittype");
                        if (legacyType != null && !legacyType.isBlank()) {
                            String mappedType = mapped(mappings, MigrationObjectType.POSITION, MigrationNativeAdapter.key("UnitType", legacyType));
                            if (mappedType == null) { problem = "DEPENDENCY"; }
                            else { fields.put("unitType", com.alibaba.fastjson2.JSON.parseArray(mappedType).getString(1)); }
                        }
                    }
                    case USER -> {
                        key = row.getString("usercode");
                        fields = rename(row, "loginname", "loginName", "username", "userName", "userdesc", "userDesc",
                                "userorder", "userOrder", "isvalid", "userStatus", "regemail", "emailId");
                        if (row.getString("loginname") == null || row.getString("loginname").isBlank()) { problem = "MISSING_LOGIN"; }
                        long duplicates = rows(input, table).stream().filter(r -> Objects.equals(row.getString("loginname"), r.getString("loginname"))).count();
                        if (duplicates > 1) { problem = "DUPLICATE_LOGIN"; }
                        List<JSONObject> relations = rows(input, LegacyMigrationReader.Table.USER_UNIT).stream()
                                .filter(r -> key.equals(r.getString("usercode"))).toList();
                        if (relations.isEmpty()) { problem = "NO_INITIAL_UNIT"; }
                        if (input.get(LegacyMigrationReader.Table.USER_UNIT) == null || !"READY".equals(input.get(LegacyMigrationReader.Table.USER_UNIT).getString("status"))) { problem = "READ_FAILED"; }
                        if (MigrationInitialRelation.multipleProblem(relations) != null && MigrationInitialRelation.confirmed(row, relations, mappings) == null) { problem = MigrationInitialRelation.multipleProblem(relations); }
                    }
                    case ROLE -> {
                        key = row.getString("rolecode"); fields = rename(row, "rolename", "roleName", "roledesc", "roleDesc");
                        if (!"T".equals(row.getString("isvalid"))) { problem = "HISTORICAL"; }
                    }
                    case CATALOG -> {
                        key = MigrationNativeAdapter.key(row.getString("catalogcode"));
                        fields = rename(row, "catalogname", "catalogName", "catalogtype", "catalogType", "catalogdesc", "catalogDesc");
                        if (!Set.of("T", "L").contains(Objects.toString(row.get("catalogtype"), ""))) { problem = "CATALOG_SEMANTICS"; }
                    }
                    case DICTIONARY -> {
                        key = MigrationNativeAdapter.key(row.getString("catalogcode"), row.getString("datacode"));
                        fields = rename(row, "datavalue", "dataValue", "datadesc", "dataDesc", "extracode", "extraCode");
                        String status = row.getString("datatag");
                        {
                            JSONObject mapping = mappings.get(mappingKey(type, key));
                            JSONObject decision = mapping == null ? null : mapping.getJSONObject("data");
                            if (decision != null && MigrationFingerprint.of(row).equals(decision.getString("semanticSourceFingerprint"))
                                    && decision.getJSONObject("semantics") != null) {
                                fields.put("dataStatus", decision.getJSONObject("semantics").getString("dataStatus"));
                            } else {
                                JSONObject rules = config.getJSONObject("dictionaryRules");
                                JSONObject rule = rules == null ? null : rules.getJSONObject(ruleKey(row.getString("catalogcode"), "status", status));
                                if (rule != null) { fields.put("dataStatus", rule.getString("value")); }
                                else if ("T".equals(status)) { fields.put("dataStatus", "T"); }
                                else if ("D".equals(status)) { fields.put("dataStatus", "F"); }
                                else if ((status == null || status.isBlank()) && "T".equals(config.getString("dictionaryEmptyStatus"))) { fields.put("dataStatus", "T"); }
                                else { problem = "DICTIONARY_STATUS_SEMANTICS"; }
                            }
                        }
                        if (mapped(mappings, type, MigrationNativeAdapter.key(row.getString("catalogcode"))) == null
                                && catalog(row.getString("catalogcode")) == null && problem == null) { problem = "DEPENDENCY"; }
                    }
                    case USER_UNIT -> {
                        key = MigrationNativeAdapter.key(row.getString("usercode"), row.getString("unitcode"), row.getString("userstation"), row.getString("userrank"));
                        fields = relation(row, mappings);
                        if (fields.containsValue(null)) { problem = "DEPENDENCY"; }
                        List<JSONObject> memberships = rows(input, table).stream().filter(r -> Objects.equals(r.get("usercode"), row.get("usercode"))).toList();
                        JSONObject owner = rows(input, LegacyMigrationReader.Table.USER).stream().filter(u -> Objects.equals(u.get("usercode"), row.get("usercode"))).findFirst().orElse(null);
                        String selected = owner == null ? null : MigrationInitialRelation.confirmed(owner, memberships, mappings);
                        if ("T".equals(row.getString("isprimary")) && MigrationInitialRelation.multipleProblem(memberships) != null && !key.equals(selected)) {
                            problem = MigrationInitialRelation.multipleProblem(memberships);
                        }
                    }
                    case USER_ROLE -> {
                        key = MigrationNativeAdapter.key(row.getString("usercode"), row.getString("rolecode"), Objects.toString(row.get("obtaindate"), ""));
                        fields.put("userCode", mapped(mappings, MigrationObjectType.USER, row.getString("usercode")));
                        fields.put("roleCode", mapped(mappings, MigrationObjectType.ROLE, row.getString("rolecode")));
                        fields.put("changeDesc", row.get("changedesc"));
                        if (fields.get("userCode") == null || fields.get("roleCode") == null) { problem = "DEPENDENCY"; }
                        String period = MigrationPolicy.rolePeriod(row.getDate("obtaindate"), row.getDate("secededate"), new Date());
                        if (!"ACTIVE".equals(period)) { problem = period.equals("CONFLICT") ? "FINITE_ROLE_PERIOD" : "HISTORICAL"; }
                    }
                    default -> throw MigrationPolicy.error("unsupported");
                }
                if (table == LegacyMigrationReader.Table.DICTIONARY) {
                    dictionaryCatalog = rows(input, LegacyMigrationReader.Table.CATALOG).stream()
                            .filter(c -> Objects.equals(c.get("catalogcode"), row.get("catalogcode"))).findFirst().orElse(null);
                    if (dictionaryCatalog == null) { problem = "DEPENDENCY"; }
                    else if ("T".equals(dictionaryCatalog.getString("catalogtype"))) {
                        treeDictionary = true;
                        String parent = parentCode(row, config);
                        fields.put("parentCode", null);
                        if (parent != null && !parent.isBlank()) {
                            Map<String, JSONObject> members = new HashMap<>();
                            for (JSONObject member : rows(input, table)) { if (Objects.equals(member.get("catalogcode"), row.get("catalogcode"))) { members.put(member.getString("datacode"), member); } }
                            Set<String> visited = new HashSet<>(); visited.add(row.getString("datacode")); String ancestor = parent;
                            while (ancestor != null && !ancestor.isBlank()) {
                                if (!visited.add(ancestor)) { problem = "DICTIONARY_CYCLE"; break; }
                                JSONObject member = members.get(ancestor);
                                if (member == null) { problem = "DICTIONARY_PARENT_MISSING"; break; }
                                ancestor = parentCode(member, config);
                            }
                            String mappedParent = mapped(mappings, type, MigrationNativeAdapter.key(row.getString("catalogcode"), parent));
                            if (mappedParent == null && problem == null) { problem = "DEPENDENCY"; }
                            if (mappedParent != null) { fields.put("parentCode", com.alibaba.fastjson2.JSON.parseArray(mappedParent).getString(1)); }
                        }
                    }
                }
                JSONObject projection = read.getJSONObject("projection");
                if (projection != null) {
                    for (String field : projection.keySet()) { fields.put(field, row.get(projection.getString(field))); }
                }
                for (String numeric : List.of("unitOrder", "userOrder")) {
                    if (fields.get(numeric) instanceof Number number) { fields.put(numeric, number.longValue()); }
                }
                JSONObject record = record(type, key, fields, row); record.put("problem", problem);
                if (dictionaryCatalog != null) { record.put("sourceFingerprint", MigrationFingerprint.of(List.of(row, dictionaryCatalog))); }
                if (table == LegacyMigrationReader.Table.UNIT && placements.containsKey(key)) { record.put("rootPlacement", placements.getJSONObject(key)); }
                record.put("treeDictionary", treeDictionary); record.put("semanticSourceFingerprint", MigrationFingerprint.of(row));
                records.add(record);
            }
        }
        // Some legacy catalogs lack enforced keys. Keep every occurrence visible as one blocking conflict.
        Map<String, JSONObject> unique = new LinkedHashMap<>();
        for (JSONObject record : records) {
            String identity = record.getString("objectType") + ":" + record.getString("sourceKey");
            JSONObject previous = unique.putIfAbsent(identity, record);
            if (previous == null) { continue; }
            com.alibaba.fastjson2.JSONArray duplicates = previous.getJSONArray("duplicateSourceRows");
            if (duplicates == null) { duplicates = new com.alibaba.fastjson2.JSONArray(); duplicates.add(previous.getJSONObject("extra")); previous.put("duplicateSourceRows", duplicates); }
            duplicates.add(record.getJSONObject("extra"));
            boolean identical = Set.of("DICTIONARY", "POSITION").contains(record.getString("objectType"))
                    && duplicates.stream().map(MigrationFingerprint::of).distinct().count() == 1;
            previous.put("duplicateCount", duplicates.size());
            previous.put("duplicateDigests", duplicates.stream().map(MigrationFingerprint::of).sorted().toList());
            if (!identical || !config.getBooleanValue("dictionaryDedupeIdentical")) { previous.put("problem", "DUPLICATE_SOURCE_KEY"); }
            else { previous.put("deduplicated", true); }
            previous.put("sourceFingerprint", MigrationFingerprint.of(duplicates.stream()
                    .map(MigrationFingerprint::of).sorted().toList()));
        }
        return new ArrayList<>(unique.values());
    }
    public static String ruleKey(String catalog, String kind, Object raw) {
        return MigrationFingerprint.of(Arrays.asList(catalog, kind, raw));
    }
    private static String parentCode(JSONObject row, JSONObject config) {
        String raw = row.getString("extracode"); JSONObject rules = config.getJSONObject("dictionaryRules");
        JSONObject exact = config.getJSONObject("dictionaryParentRules");
        String key = ruleKey(row.getString("catalogcode"), row.getString("datacode"), raw);
        if (exact != null && exact.containsKey(key)) { return exact.getJSONObject(key).getString("parentCode"); }
        return rules != null && rules.containsKey(ruleKey(row.getString("catalogcode"), "root", raw)) ? null : raw;
    }
    public static JSONObject relation(JSONObject row, Map<String, JSONObject> mappings) {
        JSONObject result = new JSONObject();
        result.put("userCode", mapped(mappings, MigrationObjectType.USER, row.getString("usercode")));
        result.put("unitCode", mapped(mappings, MigrationObjectType.UNIT, row.getString("unitcode")));
        String station = mapped(mappings, MigrationObjectType.POSITION, MigrationNativeAdapter.key("StationType", row.getString("userstation")));
        String rank = mapped(mappings, MigrationObjectType.POSITION, MigrationNativeAdapter.key("RankType", row.getString("userrank")));
        result.put("userStation", station == null ? null : com.alibaba.fastjson2.JSON.parseArray(station).getString(1));
        result.put("userRank", rank == null ? null : com.alibaba.fastjson2.JSON.parseArray(rank).getString(1));
        result.put("relType", row.get("isprimary")); result.put("rankMemo", Objects.toString(row.get("rankmemo"), ""));
        return result;
    }
    public static List<JSONObject> rows(Map<LegacyMigrationReader.Table, JSONObject> input, LegacyMigrationReader.Table table) {
        JSONObject data = input.get(table);
        if (data == null || !"READY".equals(data.getString("status"))) { return List.of(); }
        return data.getJSONArray("rows").toJavaList(JSONObject.class);
    }
    private static MigrationObjectType type(LegacyMigrationReader.Table table, JSONObject row) {
        return switch (table) {
            case CATALOG, DICTIONARY -> row != null && catalog(row.getString("catalogcode")) != null ? MigrationObjectType.POSITION : MigrationObjectType.DICTIONARY;
            default -> MigrationObjectType.valueOf(table.name());
        };
    }
    private static JSONObject record(MigrationObjectType type, String key, JSONObject fields, JSONObject row) {
        JSONObject record = new JSONObject(); record.put("objectType", type.name()); record.put("sourceKey", key);
        record.put("source", fields); record.put("extra", row); record.put("sourceFingerprint", MigrationFingerprint.of(row));
        record.put("active", !"F".equals(row.getString("isvalid")) && !"F".equals(fields.getString("dataStatus")));
        return record;
    }
    private static JSONObject rename(JSONObject row, String... fields) {
        JSONObject result = new JSONObject();
        for (int i = 0; i < fields.length; i += 2) { result.put(fields[i + 1], row.get(fields[i])); }
        return result;
    }
}
