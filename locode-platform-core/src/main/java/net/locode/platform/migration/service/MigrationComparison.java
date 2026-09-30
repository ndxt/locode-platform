package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;

import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Matching never binds a candidate implicitly. Decisions are valid only for their exact snapshots. */
public final class MigrationComparison {
    private MigrationComparison() { }

    public static JSONObject compare(JSONObject projected, Map<String, JSONObject> targets,
                                     Map<String, JSONObject> mappings) {
        JSONObject result = JSONObject.parseObject(com.alibaba.fastjson2.JSON.toJSONString(projected, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
        MigrationObjectType type = MigrationObjectType.valueOf(result.getString("objectType"));
        String key = result.getString("sourceKey");
        JSONObject mapping = mappings.get(MigrationProjection.mappingKey(type, key));
        JSONObject data = mapping == null ? new JSONObject() : mapping.getJSONObject("data");
        String targetKey = data.getString("targetKey");
        JSONObject source = result.getJSONObject("source");
        JSONObject target = targetKey == null ? null : targets.get(targetKey);
        result.put("mappingVersion", mapping == null ? 0 : mapping.getLongValue("version"));
        result.put("targetKey", targetKey); result.put("target", target);
        result.put("targetFingerprint", MigrationFingerprint.of(target));
        String decisionFingerprint = MigrationFingerprint.of(List.of(result.getString("sourceFingerprint"), result.getString("targetFingerprint")));
        result.put("decisionFingerprint", decisionFingerprint);
        String problem = result.getString("problem");
        List<String> candidates = "READ_FAILED".equals(problem) ? List.of() : candidates(type, result, targets, mappings);
        result.put("candidates", candidates);
        if ("IGNORE".equals(data.getString("disposition"))) { result.put("status", "IGNORED"); }
        else if ("READ_FAILED".equals(problem)) { result.put("status", "READ_FAILED"); }
        else if (problem != null) {
            result.put("status", switch (problem) {
                case "DEPENDENCY", "NO_INITIAL_UNIT", "MISSING_PARENT", "ROOT_MAPPING_REQUIRED", "INITIAL_UNIT_CONFIRMATION" -> "DEPENDENCY";
                case "HISTORICAL" -> "HISTORICAL";
                default -> "CONFLICT";
            });
        } else if (targetKey != null && target == null && !data.getBooleanValue("planned")) {
            result.put("status", "CONFLICT"); result.put("problem", "MAPPED_TARGET_MISSING");
        } else if (target != null) {
            JSONObject decisions = new JSONObject();
            JSONObject policy = data.getJSONObject("fieldPolicy");
            if (policy != null) { decisions.putAll(policy); }
            if (decisionFingerprint.equals(data.getString("decisionFingerprint")) && data.getJSONObject("fields") != null) {
                decisions.putAll(data.getJSONObject("fields"));
            }
            JSONObject diff = MigrationDiff.compare(source, target, data.getJSONObject("sourceBaseline"),
                    data.getJSONObject("targetBaseline"), decisions);
            result.putAll(diff);
            if ((Boolean.TRUE.equals(target.getBoolean("_builtin")) || Boolean.TRUE.equals(target.getBoolean("_protected"))) && !result.getJSONObject("patch").isEmpty()) {
                result.put("status", "CONFLICT"); result.put("problem", "BUILTIN_PROTECTED");
            }
            // Changes to validity require an explicit snapshot-bound field decision.
            for (String field : List.of("userStatus", "unitStatus", "dataStatus")) {
                if (source.containsKey(field) && !Objects.equals(source.get(field), target.get(field))
                        && (decisions == null || !decisions.containsKey(field))) {
                    result.put("status", "CONFLICT"); result.put("problem", "STATUS_CHANGE_REVIEW");
                }
            }
        } else if (data.getBooleanValue("planned")) {
            result.put("status", "NEW"); result.put("patch", source);
        } else if (!candidates.isEmpty() && !"CREATE".equals(data.getString("disposition"))) {
            boolean dictionaryMeaningConflict = (type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION)
                    && com.alibaba.fastjson2.JSON.parseArray(key).size() == 2
                    && candidates.stream().anyMatch(candidate -> !Objects.equals(source.get("dataValue"), targets.get(candidate).get("dataValue")));
            result.put("status", candidates.size() > 1 || dictionaryMeaningConflict ? "CONFLICT" : "MATCH_REQUIRED");
            if (dictionaryMeaningConflict) { result.put("problem", "DICTIONARY_CODE_MEANING_CONFLICT"); }
        } else if (type == MigrationObjectType.POSITION && com.alibaba.fastjson2.JSON.parseArray(key).size() == 1) {
            result.put("status", "DEPENDENCY"); result.put("problem", "NATIVE_CATALOG_MISSING");
        } else {
            result.put("status", "NEW"); result.put("patch", source);
        }
        if (!result.getBooleanValue("active") && !"HISTORICAL".equals(result.getString("status"))) {
            result.put("inactive", true);
        }
        return result;
    }

    private static List<String> candidates(MigrationObjectType type, JSONObject sourceRecord,
                                           Map<String, JSONObject> targets, Map<String, JSONObject> mappings) {
        JSONObject source = sourceRecord.getJSONObject("source");
        List<String> fields = switch (type) {
            case USER -> List.of("loginName");
            case UNIT -> List.of("parentUnit", "unitName");
            case ROLE -> List.of("roleName");
            case USER_UNIT -> List.of("userCode", "unitCode", "userStation", "userRank");
            case USER_ROLE -> List.of("userCode", "roleCode");
            default -> List.of();
        };
        if (!fields.isEmpty()) {
            if (fields.stream().anyMatch(f -> !source.containsKey(f) || source.get(f) == null)) { return List.of(); }
            return targets.entrySet().stream().filter(e -> fields.stream().allMatch(f -> Objects.equals(source.get(f), e.getValue().get(f))))
                    .map(Map.Entry::getKey).toList();
        }
        String[] legacy = JSONObject.parseObject(sourceRecord.getString("sourceKey"), String[].class);
        String special = MigrationProjection.catalog(legacy[0]);
        if (legacy.length == 1) {
            if (special != null) { return targets.containsKey(MigrationNativeAdapter.key(special)) ? List.of(MigrationNativeAdapter.key(special)) : List.of(); }
            return targets.entrySet().stream().filter(e -> com.alibaba.fastjson2.JSON.parseArray(e.getKey()).size() == 1
                    && Objects.equals(e.getValue().get("catalogName"), source.get("catalogName")))
                    .map(Map.Entry::getKey).toList();
        }
        String catalogKey = MigrationProjection.mapped(mappings, type, MigrationNativeAdapter.key(legacy[0]));
        String catalog = catalogKey == null ? special : com.alibaba.fastjson2.JSON.parseArray(catalogKey).getString(0);
        String key = MigrationNativeAdapter.key(catalog, legacy[1]);
        return catalog != null && targets.containsKey(key) ? List.of(key) : List.of();
    }
}
