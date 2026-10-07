package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import java.util.Map;
import java.util.Set;

/** 只重写声明为对象引用的字段；正文、脚本、表达式和普通字符串不作子串替换。 */
public final class WorkspaceReferences {
    private static final Map<String, String> FIELDS = Map.ofEntries(
        Map.entry("applicationId", "application"), Map.entry("applicationCode", "application"),
        Map.entry("moduleId", "module"), Map.entry("preModuleId", "module"),
        Map.entry("pageId", "page"), Map.entry("pageCode", "page"),
        Map.entry("optApiId", "api"), Map.entry("apiId", "api"), Map.entry("moduleOptId", "api"),
        Map.entry("expireCallApi", "api"), Map.entry("flowCode", "flow"), Map.entry("subFlowCode", "flow"),
        Map.entry("docId", "document"), Map.entry("resourceId", "service"), Map.entry("serviceId", "service"),
        Map.entry("draftTableId", "draftTable"), Map.entry("metadataTableId", "metadataTable"),
        Map.entry("tableId", "table"), Map.entry("parentTableId", "table"), Map.entry("childTableId", "table"),
        Map.entry("viewId", "table"), Map.entry("catalogCode", "catalog"), Map.entry("referenceData", "catalog"),
        Map.entry("relationId", "relation"), Map.entry("checkRuleId", "rule"), Map.entry("ruleId", "rule"), Map.entry("formulaCode", "formula"),
        Map.entry("fileId", "file"), Map.entry("pageFileId", "file"), Map.entry("gatewayFileId", "file"),
        Map.entry("targetFileId", "file"), Map.entry("logoFileId", "file"), Map.entry("folderId", "folder"));
    private static final Set<String> JSON_FIELDS = Set.of(
        "pageDefinition", "appPageDefinition", "dataStructure", "flowJsonDesc", "dataOptDescJson",
        "schemaProps", "extProps", "moduleConfig", "optParam");

    private WorkspaceReferences() { }

    public static Object rewrite(Object value, Map<String, Map<String, String>> mappings) {
        if (value instanceof JSONArray array) {
            JSONArray result = new JSONArray();
            for (Object item : array) result.add(rewrite(item, mappings));
            return result;
        }
        if (!(value instanceof JSONObject object)) return value;
        JSONObject result = new JSONObject();
        for (Map.Entry<String, Object> entry : object.entrySet()) {
            String field = entry.getKey();
            Object item = entry.getValue();
            String family = FIELDS.get(field);
            if ("refId".equals(field)) family = switch (object.getString("type") == null ? "" : object.getString("type")) {
                case "file" -> "file";
                case "application" -> "application";
                case "menu" -> "module";
                default -> null;
            };
            if (ApplicationConfigurationFields.PAGE_REF_FIELDS.contains(field) && item instanceof JSONObject reference) {
                JSONObject rewritten = JSON.parseObject(reference.toJSONString());
                if ("platform".equals(reference.getString("source")) && reference.get("id") instanceof String id) {
                    rewritten.put("id", mappings.getOrDefault("page", Map.of()).getOrDefault(id, id));
                }
                item = rewritten;
            } else if (family != null && item instanceof String id) {
                item = mappings.getOrDefault(family, Map.of()).getOrDefault(id, id);
            } else if ("sourceKey".equals(field) && item instanceof String key) {
                String[] parts = key.split(":", 3);
                if (parts.length >= 2 && Set.of("file", "schema", "action", "fetch").contains(parts[0]))
                    item = parts[0] + ":" + mappings.getOrDefault("file", Map.of()).getOrDefault(parts[1], parts[1])
                        + (parts.length == 3 ? ":" + parts[2] : "");
            } else if (JSON_FIELDS.contains(field) && item instanceof String json && JSON.isValid(json)) {
                item = JSON.toJSONString(rewrite(JSON.parse(json), mappings));
            } else if ("sources".equals(field) && item instanceof JSONObject sources) {
                JSONObject rewritten = (JSONObject) rewrite(sources, mappings);
                for (String source : java.util.List.of("draft", "metadata")) {
                    JSONObject ref = rewritten.getJSONObject(source);
                    if (ref == null || ref.getString("id") == null) continue;
                    String id = ref.getString("id");
                    Map<String, String> ids = mappings.getOrDefault(source + "Table", Map.of());
                    if ("metadata".equals(source) && mappings.containsKey("metadataTable") && !ids.containsKey(id)) {
                        // Imported formal definitions are provenance, not facts about the target database.
                        rewritten.put("importedMetadata", sources.getJSONObject(source));
                        rewritten.remove(source);
                        String draftId = mappings.getOrDefault("draftTable", Map.of()).get(id);
                        if (draftId != null && rewritten.getJSONObject("draft") == null) {
                            JSONObject draft = JSON.parseObject(ref.toJSONString());
                            draft.put("id", draftId); draft.put("publishStatus", "N");
                            rewritten.put("draft", draft);
                        }
                    } else ref.put("id", ids.getOrDefault(id, id));
                }
                item = rewritten;
            } else {
                item = rewrite(item, mappings);
            }
            result.put(field, item);
        }
        return result;
    }

    public static String family(String fileType) {
        return switch (fileType) {
            case "page", "mobile", "react-page" -> "page";
            case "api", "flow" -> fileType;
            default -> "document";
        };
    }
}
