package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import org.apache.commons.lang3.StringUtils;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;

/** S03只读引用提取：明确路径和类型判别；S07转换必须复用这些规则，不全文替换。 */
final class ProjectSnapshotReferences {
    private static final Map<String, String> PRIMARY_FIELDS = Map.ofEntries(Map.entry("application", "applicationId"),
            Map.entry("module", "moduleId"), Map.entry("page", "pageId"), Map.entry("api", "optApiId"),
            Map.entry("flow", "flowCode"), Map.entry("document", "docId"), Map.entry("ontology", "ontologyId"),
            Map.entry("table", "tableId"), Map.entry("relation", "relationId"), Map.entry("role", "roleCode"),
            Map.entry("data-scope", "optScopeCode"), Map.entry("service", "serviceId"), Map.entry("catalog", "catalogCode"),
            Map.entry("rule", "ruleId"), Map.entry("formula", "formulaCode"), Map.entry("directory", "id"),
            Map.entry("file-node", "id"), Map.entry("external-file", "fileId"));
    private static final JSONObject GATEWAY_CONTRACTS = contracts();

    private ProjectSnapshotReferences() { }

    static List<SnapshotReference> extract(SnapshotDefinition definition, JSONArray diagnostics) {
        List<SnapshotReference> references = new ArrayList<>();
        JSONObject body = definition.body();
        RefCollector collector = new RefCollector(definition, references, diagnostics);
        if (!Set.of("application", "service", "catalog", "rule", "formula", "directory", "file-node", "resource-binding").contains(definition.kind())) {
            collector.add("module", body.get("moduleId"), "$.moduleId", null);
        }
        switch (definition.kind()) {
            case "application" -> {
                collector.add("external-file", body.get("logoFileId"), "$.logoFileId", null);
                JSONObject setup = body.getJSONObject("appSetUp");
                if (setup != null) {
                    collector.add("page", setup.get("pageCode"), "$.appSetUp.pageCode", null);
                    for (String field : ApplicationConfigurationFields.PAGE_REF_FIELDS) {
                        Object value = setup.get(field);
                        if (!setup.containsKey(field)) continue;
                        try { ApplicationConfigurationFields.validatePageRef(value, field); }
                        catch (RuntimeException error) { collector.error("application_page_ref_invalid", "$.appSetUp." + field); continue; }
                        JSONObject reference = (JSONObject) value;
                        if ("platform".equals(reference.getString("source"))) {
                            collector.add("page", reference.get("id"), "$.appSetUp." + field + ".id", null);
                        }
                    }
                }
            }
            case "module" -> {
                collector.add("module", body.get("preModuleId"), "$.preModuleId", null);
                collector.add("page", body.get("pageCode"), "$.pageCode", null);
                if (body.get("moduleConfig") instanceof JSONObject config && !config.isEmpty()) collector.unverified("$.moduleConfig");
            }
            case "page" -> {
                for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
                    JSONObject content = object(body.get(field));
                    if (content != null) {
                        page(content, "$." + field, collector);
                        externalFiles(content, "$." + field, collector);
                    }
                }
            }
            case "api" -> gateway(body, collector);
            case "flow" -> flow(body, collector);
            case "flow-role" -> collector.add("formula", body.get("formulaCode"), "$.formulaCode", null);
            case "flow-stage" -> collector.add("api", body.get("expireCallApi"), "$.expireCallApi", null);
            case "role" -> {
                if (body.containsKey("optApiId")) {
                    String type = body.getString("powerType");
                    collector.add("role", body.get("roleCode"), "$.roleCode", null);
                    if ("A".equals(type)) {
                        collector.add("api", body.get("optApiId"), "$.optApiId", null);
                        String scopes = body.getString("optScopeCodes");
                        if (StringUtils.isNotBlank(scopes) && !"all".equals(scopes)) for (String scope : scopes.split(","))
                            collector.add("data-scope", scope.trim(), "$.optScopeCodes", null);
                    } else if ("M".equals(type)) {
                        collector.add("module", body.get("optApiId"), "$.optApiId", null);
                        if (body.get("optScopeCodes") != null) collector.error("module_scope_invalid", "$.optScopeCodes");
                    } else collector.error("power_type_invalid", "$.powerType");
                }
            }
            case "resource-binding" -> {
                String kind = Map.of("1", "service", "2", "catalog", "3", "rule", "4", "formula").get(body.getString("resourceType"));
                if (kind == null) collector.error("resource_type_invalid", "$.resourceType");
                else collector.add(kind, body.get("resourceId"), "$.resourceId", null);
            }
            case "table" -> {
                collector.add("service", body.get("serviceId"), "$.serviceId", null);
                JSONObject metadata = object(body.get("metadataJson"));
                JSONArray columns = body.getJSONArray("columns");
                String columnPrefix = "$.columns";
                if (columns == null && metadata != null) { columns = metadata.getJSONArray("columns"); columnPrefix = "$.metadataJson.columns"; }
                for (int i = 0; columns != null && i < columns.size(); i++) {
                    JSONObject column = columns.getJSONObject(i); String path = columnPrefix + "[" + i + "]";
                    collector.add("rule", column.get("checkRuleId"), path + ".checkRuleId", null);
                    if ("1".equals(column.getString("referenceType"))) collector.add("catalog", column.get("referenceData"), path + ".referenceData", null);
                    else if (Set.of("2", "3", "4").contains(StringUtils.defaultString(column.getString("referenceType")))
                            && StringUtils.isNotBlank(column.getString("referenceData"))) collector.unverified(path + ".referenceData");
                }
            }
            case "relation" -> {
                collector.add("table", body.get("parentTableId"), "$.parentTableId", null);
                collector.add("table", body.get("childTableId"), "$.childTableId", null);
            }
            case "document" -> {
                if (ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(body.getString("docType"))) {
                    JSONObject design = object(body.get("docContent"));
                    tableDesign(design, collector);
                } else if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(body.getString("docType"))) ontology(object(body.get("docContent")), "$.docContent", collector);
            }
            case "ontology" -> {
                collector.add("document", body.get("sourceDraftId"), "$.sourceDraftId", null);
                ontology(object(body.get("definitionJson")), "$.definitionJson", collector);
            }
            default -> { }
        }
        externalFiles(body, "$", collector);
        return references;
    }

    /** Capability is derived from the same declared native operator path, never from an import client's claim. */
    static String requiredServiceType(SnapshotDefinition definition, SnapshotReference reference) {
        if (!"service".equals(reference.kind())) return null;
        if ("table".equals(definition.kind()) && "$.serviceId".equals(reference.path())) return "D";
        if (("ontology".equals(definition.kind()) || "document".equals(definition.kind())) && reference.path().endsWith(".source.serviceId")) return "D";
        if (!"api".equals(definition.kind())) return null;
        String path = reference.path(); int config = path.indexOf(".config.");
        if (config < 0) config = path.indexOf(".callParams.");
        if (config < 0) return null;
        JSONObject node = (JSONObject) ProjectImportDeclaredPath.value(definition.body(), path.substring(0, config));
        String kind = node.containsKey("kind") ? node.getString("kind") : backendKind(node.getString("type"));
        return switch (StringUtils.defaultString(kind)) {
            case "sql-query", "sql-run", "schema-inspect", "commit" -> "D";
            case "redis-read", "redis-write" -> "R";
            case "es-query", "es-write" -> "E";
            default -> null;
        };
    }

    static String requiredResourceAccess(SnapshotDefinition definition, SnapshotReference reference) {
        if (!"RESOURCE".equals(reference.dependencyType())) return null;
        if ("resource-binding".equals(definition.kind())) return definition.body().getString("associationType");
        if (!"api".equals(definition.kind()) || !"service".equals(reference.kind())) return "R";
        String path = reference.path(); int config = path.indexOf(".config.");
        if (config < 0) config = path.indexOf(".callParams.");
        if (config < 0) return "R";
        JSONObject node = (JSONObject) ProjectImportDeclaredPath.value(definition.body(), path.substring(0, config));
        String kind = node.containsKey("kind") ? node.getString("kind") : backendKind(node.getString("type"));
        return Set.of("sql-run", "redis-write", "es-write", "commit").contains(StringUtils.defaultString(kind)) ? "W" : "R";
    }

    private static void gateway(JSONObject body, RefCollector collector) {
        JSONObject schema = object(body.get("schemaProps"));
        JSONObject document = schema == null ? null : object(schema.get("gatewayEditorDocument"));
        JSONObject backend = object(body.get("dataOptDescJson"));
        if (document == null && backend == null) { collector.error("gateway_definition_missing", "$.dataOptDescJson"); return; }
        if (backend != null) gatewayGraph(backend, "$.dataOptDescJson", collector);
        if (document != null) gatewayGraph(document, "$.schemaProps.gatewayEditorDocument", collector);
        JSONObject ext = object(body.get("extProps")); JSONObject job = ext == null ? null : ext.getJSONObject("job");
        if (job != null && job.get("upstreamDeps") instanceof List<?> ids) for (int i = 0; i < ids.size(); i++)
            collector.add("api", ids.get(i), "$.extProps.job.upstreamDeps[" + i + "]", null);
    }

    private static void gatewayGraph(JSONObject graph, String prefix, RefCollector collector) {
        boolean editor = "api-gateway".equals(graph.getString("type"));
        JSONArray nodes = graph.getJSONArray("nodes");
        for (int i = 0; nodes != null && i < nodes.size(); i++) {
            JSONObject node = nodes.getJSONObject(i);
            String kind = editor ? node.getString("kind") : backendKind(node.getString("type"));
            JSONObject config = object(node.get(editor ? "config" : "callParams"));
            String path = prefix + ".nodes[" + i + "]." + (editor ? "config" : "callParams");
            if (kind == null) collector.error("gateway_node_unknown", path);
            String required = switch (StringUtils.defaultString(kind)) {
                case "call-module" -> "optApiId"; case "query", "update", "record-match" -> "tableId";
                case "sql-query", "sql-run", "schema-inspect", "redis-read", "redis-write", "es-query", "es-write" -> "databaseId";
                case "create-flow" -> "flowCode"; default -> null;
            };
            if (config == null) { if (required != null) collector.error("dynamic_reference", path); continue; }
            if (required != null && (config.get(required) == null || config.get(required) instanceof String text && text.isBlank())) collector.error("dynamic_reference", path + "." + required);
            switch (StringUtils.defaultString(kind)) {
                case "call-module", "job-submit", "job-run-query" -> collector.add("api", config.get("optApiId"), path + ".optApiId", null);
                case "query", "update", "record-match" -> collector.add("table", config.get("tableId"), path + ".tableId", null);
                case "sql-query", "sql-run", "schema-inspect", "redis-read", "redis-write", "es-query", "es-write" ->
                    collector.add("service", config.get("databaseId"), path + ".databaseId", null);
                case "commit" -> literalList("service", config.get("databaseCodes"), path + ".databaseCodes", collector);
                case "dictionary" -> collector.add("catalog", config.get("catalog"), path + ".catalog", null);
                case "create-flow" -> {
                    // CreateFlowOperation经optParams.loadFromMap读取flowVersion，顶层flowVersion没有运行合同。
                    String version = flowOptionVersion(config.get("optParams"), path + ".optParams", collector);
                    collector.add("flow", config.get("flowCode"), path + ".flowCode", version);
                    flowModuleOption(config.get("optParams"), path + ".optParams", collector);
                }
                case "task-list", "flow-query" -> workflowQueryFlow(config.get("queryParams"), path + ".queryParams", collector);
                case "user-filter", "unit-filter" -> collector.add("formula", config.get("formulaCode"), path + ".formulaCode", null);
                case "check" -> {
                    JSONArray rules = config.get("checkRules") instanceof JSONArray array ? array : null;
                    if (config.get("checkRules") != null && rules == null) collector.error("dynamic_reference", path + ".checkRules");
                    for (int r = 0; rules != null && r < rules.size(); r++) collector.add("rule", rules.getJSONObject(r).get("ruleId"), path + ".checkRules[" + r + "].ruleId", null);
                    Object tables = config.get("ruleRefTableMate");
                    if (tables instanceof List<?> list) for (int t = 0; t < list.size(); t++)
                        collector.add("table", list.get(t), path + ".ruleRefTableMate[" + t + "]", null);
                    else if (tables instanceof String text) for (String id : text.split(",")) collector.add("table", id.trim(), path + ".ruleRefTableMate", null);
                    else if (tables != null) collector.error("dynamic_reference", path + ".ruleRefTableMate");
                }
                default -> { }
            }
        }
    }

    /** These query DTOs filter native FLOW_CODE; other query values are not inferred references. */
    private static void workflowQueryFlow(Object parameters, String path, RefCollector collector) {
        if (parameters == null) return;
        if (legalDynamic(parameters)) { collector.dynamic(path); return; }
        if (!(parameters instanceof JSONObject map)) { collector.error("dynamic_reference", path); return; }
        if (!map.containsKey("__type__")) {
            workflowQueryFlowValue(map.get("flowCode"), path + ".flowCode", collector);
        } else if ("list-as-map".equals(map.getString("__type__")) && map.get("value") instanceof JSONArray entries) {
            boolean found = false;
            for (int i = 0; i < entries.size(); i++) {
                if (!(entries.get(i) instanceof JSONObject pair)) { collector.error("dynamic_reference", path + ".value[" + i + "]"); continue; }
                if (!"flowCode".equals(pair.getString("key"))) continue;
                String valuePath = path + ".value[" + i + "]";
                if (found) collector.error("dynamic_reference", valuePath);
                found = true;
                Object template = pair.get("template");
                if (template != null) {
                    // OptNodeParamUtil transforms this explicit template; do not guess its runtime flow identity.
                    if (!(template instanceof String text) || !text.isBlank()) collector.dynamic(valuePath + ".template");
                } else workflowQueryFlowValue(pair.get("value"), valuePath + ".value", collector);
            }
        } else collector.error("dynamic_reference", path);
    }

    private static void workflowQueryFlowValue(Object value, String path, RefCollector collector) {
        // flowCode is an optional filter, including an explicitly empty typed constant.
        if (value instanceof JSONObject wrapped && "constant".equals(wrapped.getString("__type__"))
                && wrapped.containsKey("value") && (wrapped.get("value") == null || wrapped.get("value") instanceof String text && text.isBlank())) return;
        collector.add("flow", value, path, null);
    }

    private static void flow(JSONObject body, RefCollector collector) {
        collector.add("api", body.get("expireCallApi"), "$.expireCallApi", null);
        JSONObject graph = object(body.get("flowJsonDesc")); JSONArray nodes = graph == null ? null : graph.getJSONArray("nodeList");
        flowNodes(nodes, "$.flowJsonDesc.nodeList", collector);
        flowNodes(body.getJSONArray("nodeList"), "$.nodeList", collector);
    }

    private static void flowNodes(JSONArray nodes, String prefix, RefCollector collector) {
        for (int i = 0; nodes != null && i < nodes.size(); i++) {
            JSONObject node = nodes.getJSONObject(i); String path = prefix + "[" + i + "]";
            collector.add("module", node.get("moduleId"), path + ".moduleId", null);
            collector.add("api", node.get("expireCallApi"), path + ".expireCallApi", null);
            String roleType = StringUtils.defaultString(node.getString("roleType"));
            if ("RO".equals(roleType)) collector.add("role", node.get("roleCode"), path + ".roleCode", null);
            else if ("SF".equals(roleType)) collector.add("formula", node.get("roleCode"), path + ".roleCode", null);
            else if (Set.of("GW", "XZ").contains(roleType) && StringUtils.isNotBlank(node.getString("roleCode"))) collector.unverified(path + ".roleCode");
            else if ("EN".equals(roleType) && StringUtils.isNotBlank(node.getString("powerExp"))
                    && !node.getString("powerExp").matches("U\\([PFLC]\\)")) collector.unverified(path + ".powerExp");
            if ("C".equals(node.getString("nodeType"))) {
                collector.add("page", node.get("optCode"), path + ".optCode", null);
                JSONObject param = object(node.get("optParam"));
                if (param != null) collector.add("page", param.get("viewPageId"), path + ".optParam.viewPageId", null);
            } else if ("D".equals(node.getString("nodeType")) && "C".equals(node.getString("optType"))) {
                collector.add("api", node.get("optCode"), path + ".optCode", null);
            }
            // 当前NodeInfo没有subFlowVersion，执行器取子流程最新正式版本，不能猜不存在的精确版本字段。
            collector.add("flow", node.get("subFlowCode"), path + ".subFlowCode", null);
        }
    }

    private static String flowOptionVersion(Object options, String path, RefCollector collector) {
        if (options == null) return null;
        Object version = null;
        if (options instanceof JSONObject wrapped && "list-as-map".equals(wrapped.getString("__type__"))
                && wrapped.get("value") instanceof JSONArray entries) {
            boolean found = false;
            for (int i = 0; i < entries.size(); i++) if (entries.get(i) instanceof JSONObject pair && "flowVersion".equals(pair.getString("key"))) {
                if (found) collector.error("dynamic_reference", path + ".value[" + i + "]");
                found = true;
                if (pair.get("template") != null) { if (legalDynamic(pair.get("template"))) collector.dynamic(path + ".value[" + i + "].template"); else collector.error("dynamic_reference", path + ".value[" + i + "].template"); }
                version = pair.get("template") == null ? pair.get("value") : null;
            }
        } else if (options instanceof JSONObject map && !map.containsKey("__type__")) version = map.get("flowVersion");
        else { collector.error("dynamic_reference", path); return null; }
        if (legalDynamic(version)) { collector.dynamic(path + ".flowVersion"); return null; }
        if (version instanceof JSONObject wrapped && "constant".equals(wrapped.getString("__type__"))) {
            if (!wrapped.containsKey("value") || wrapped.get("value") == null) { collector.error("dynamic_reference", path + ".flowVersion"); return null; }
            version = wrapped.get("value");
        }
        if (version == null || "".equals(version)) return null;
        if (!(version instanceof String || version instanceof Integer || version instanceof Long)
                || !version.toString().matches("-?(0|[1-9][0-9]*)")) { collector.error("dynamic_reference", path + ".flowVersion"); return null; }
        if (version.toString().startsWith("-") || "0".equals(version.toString())) return null; // 执行器<1选择最新正式版本。
        return version.toString();
    }

    private static void flowModuleOption(Object options, String path, RefCollector collector) {
        if (options instanceof JSONObject wrapped && "list-as-map".equals(wrapped.getString("__type__"))
                && wrapped.get("value") instanceof JSONArray entries) {
            boolean moduleFound = false;
            for (int i = 0; i < entries.size(); i++) {
                JSONObject pair = entries.getJSONObject(i);
                if ("moduleId".equals(pair.getString("key"))) {
                    if (moduleFound) collector.error("dynamic_reference", path + ".value[" + i + "].value");
                    moduleFound = true;
                    if (pair.get("template") != null) { if (legalDynamic(pair.get("template"))) collector.dynamic(path + ".value[" + i + "].template"); else collector.error("dynamic_reference", path + ".value[" + i + "].template"); }
                    else collector.add("module", pair.get("value"), path + ".value[" + i + "].value", null);
                }
                runtimeFlowOption(pair.getString("key"), pair.get("value"), path + ".value[" + i + "].value", collector);
                runtimeFlowOption(pair.getString("key"), pair.get("template"), path + ".value[" + i + "].template", collector);
            }
        } else if (options instanceof JSONObject map && !map.containsKey("__type__")) {
            collector.add("module", map.get("moduleId"), path + ".moduleId", null);
            for (String field : List.of("parentNodeInstId", "parentFlowInstId", "flowGroupId")) runtimeFlowOption(field, map.get(field), path + "." + field, collector);
        }
    }

    private static void runtimeFlowOption(String field, Object value, String path, RefCollector collector) {
        if (!Set.of("parentNodeInstId", "parentFlowInstId", "flowGroupId").contains(StringUtils.defaultString(field))) return;
        if (value instanceof JSONObject wrapped && "constant".equals(wrapped.getString("__type__"))) value = wrapped.get("value");
        if (value instanceof String id && !id.isBlank() && !id.startsWith("=") && !id.contains("${") && !id.contains("{{"))
            collector.error("runtime_identity_literal", path);
    }

    private static void literalList(String kind, Object value, String path, RefCollector collector) {
        if (value == null) return;
        if (value instanceof JSONObject constant && "constant".equals(constant.getString("__type__"))) {
            literalList(kind, constant.get("value"), path + ".value", collector); return;
        }
        if (value instanceof List<?> entries) for (int i = 0; i < entries.size(); i++) collector.add(kind, entries.get(i), path + "[" + i + "]", null);
        else collector.add(kind, value, path, null); // 原生执行器将静态标量视为一个ID，不任意按逗号切开。
    }

    private static void page(Object value, String path, RefCollector collector) {
        if (value instanceof JSONObject object) {
            if (Set.of("callGateway", "downloadGateway").contains(StringUtils.defaultString(object.getString("type")))) {
                collector.add("file-node", object.get("gatewayFileId"), path + ".gatewayFileId", null);
            }
            // 只识别 action-contract 的type+gatewayFileId；文本、componentId及任意apiId字段不会命中。
            for (String field : object.keySet()) page(object.get(field), fieldPath(path, field), collector);
        } else if (value instanceof List<?> items) {
            for (int i = 0; i < items.size(); i++) page(items.get(i), path + "[" + i + "]", collector);
        }
    }

    private static void externalFiles(Object value, String path, RefCollector collector) {
        if (value instanceof JSONObject object) {
            if ("fileId".equals(object.getString("__type__"))) collector.add("external-file", object.get("value"), path + ".value", null);
            for (String field : object.keySet()) externalFiles(object.get(field), fieldPath(path, field), collector);
        } else if (value instanceof Collection<?> values) {
            int index = 0;
            for (Object item : values) externalFiles(item, path + "[" + index++ + "]", collector);
        }
    }

    private static void ontology(JSONObject content, String prefix, RefCollector collector) {
        if (content == null) return;
        JSONArray objects = content.getJSONArray("objects");
        for (int i = 0; objects != null && i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i); String path = prefix + ".objects[" + i + "]";
            JSONObject key = object.getJSONObject("key"); source(key == null ? null : key.getJSONObject("source"), path + ".key.source", collector);
            JSONArray properties = object.getJSONArray("properties");
            for (int j = 0; properties != null && j < properties.size(); j++) source(properties.getJSONObject(j).getJSONObject("source"), path + ".properties[" + j + "].source", collector);
        }
        for (String collection : List.of("links", "actions", "projections")) {
            JSONArray entries = content.getJSONArray(collection);
            for (int i = 0; entries != null && i < entries.size(); i++) {
                JSONObject entry = entries.getJSONObject(i); String path = prefix + "." + collection + "[" + i + "]";
                String field = "links".equals(collection) ? "source" : "implementation";
                source(entry.getJSONObject(field), path + "." + field, collector);
                if ("actions".equals(collection) && entry.getJSONObject("implementation") != null)
                    collector.add("api", entry.getJSONObject("implementation").get("startApiId"), path + ".implementation.startApiId", null);
                if ("projections".equals(collection)) source(entry, path, collector);
            }
        }
        JSONArray lifecycles = content.getJSONArray("lifecycles");
        for (int i = 0; lifecycles != null && i < lifecycles.size(); i++)
            source(lifecycles.getJSONObject(i).getJSONObject("source"), prefix + ".lifecycles[" + i + "].source", collector);
        JSONArray functions = content.getJSONArray("functions");
        for (int i = 0; functions != null && i < functions.size(); i++) {
            JSONObject implementation = functions.getJSONObject(i).getJSONObject("implementation");
            if (implementation != null) collector.add("api", implementation.get("optApiId"), prefix + ".functions[" + i + "].implementation.optApiId", null);
        }
        JSONArray policies = content.getJSONArray("policies");
        for (int i = 0; policies != null && i < policies.size(); i++) {
            JSONObject policy = policies.getJSONObject(i); String path = prefix + ".policies[" + i + "]";
            roles(policy.getJSONArray("roles"), path + ".roles", collector);
            JSONArray propertyRules = policy.getJSONArray("propertyRules");
            for (int j = 0; propertyRules != null && j < propertyRules.size(); j++)
                roles(propertyRules.getJSONObject(j).getJSONArray("roles"), path + ".propertyRules[" + j + "].roles", collector);
        }
        JSONObject provenance = content.getJSONObject("provenance");
        if (provenance != null) for (String category : List.of("objects", "properties", "links", "actions", "lifecycles")) {
            JSONObject entries = provenance.getJSONObject(category);
            if (entries != null) for (String key : entries.keySet()) {
                JSONObject entry = entries.getJSONObject(key); JSONObject ref = entry == null ? null : entry.getJSONObject("requirementRef");
                if (ref != null) collector.add("document", ref.get("docId"), fieldPath(prefix + ".provenance." + category, key) + ".requirementRef.docId", null);
            }
        }
    }

    private static void roles(JSONArray roles, String path, RefCollector collector) {
        for (int i = 0; roles != null && i < roles.size(); i++) collector.add("role", roles.get(i), path + "[" + i + "]", null);
    }

    private static String fieldPath(String parent, String field) {
        return field.matches("[A-Za-z_][A-Za-z0-9_-]*") ? parent + "." + field : parent + "[" + JSON.toJSONString(field) + "]";
    }

    private static void source(JSONObject source, String path, RefCollector collector) {
        if (source == null) return;
        for (String kind : List.of("table", "relation", "api", "flow", "page")) {
            String field = PRIMARY_FIELDS.get(kind);
            // 表/列的原生receipt连同准确路径保留，目标adapter按source.kind/column分型证明。
            // 只有flow会把version作为精确历史定义选择，不能把列摘要冒充table定义版本。
            String version = source.getString("version");
            collector.add(kind, source.get(field), path + "." + field, version);
        }
        collector.add("rule", source.get("checkRuleId"), path + ".checkRuleId", null);
        collector.add("catalog", source.get("dictionaryCode"), path + ".dictionaryCode", null);
        collector.add("service", source.get("serviceId"), path + ".serviceId", null);
    }

    private static JSONObject object(Object value) {
        if (value instanceof JSONObject object) return object;
        if (value instanceof String text && JSON.isValidObject(text)) return JSON.parseObject(text);
        return null;
    }
    private static String backendKind(String backend) {
        for (String kind : GATEWAY_CONTRACTS.keySet()) if (Objects.equals(backend, GATEWAY_CONTRACTS.getJSONObject(kind).getString("backendType"))) return kind;
        return null;
    }
    private static JSONObject contracts() {
        try (InputStream stream = ProjectSnapshotReferences.class.getResourceAsStream("/workspace/gateway-codec-contracts.json")) {
            if (stream == null) throw new IllegalStateException("Gateway contract registry is missing");
            return JSON.parseObject(stream.readAllBytes()).getJSONObject("contracts");
        } catch (IOException error) { throw new IllegalStateException(error); }
    }

    private static class RefCollector {
        private final SnapshotDefinition definition;
        private final List<SnapshotReference> references;
        private final JSONArray diagnostics;
        private RefCollector(SnapshotDefinition definition, List<SnapshotReference> references, JSONArray diagnostics) {
            this.definition = definition; this.references = references; this.diagnostics = diagnostics;
        }
        private void add(String kind, Object value, String path, String version) {
            if (value == null || value instanceof String text && text.isBlank()) return;
            if (legalDynamic(value)) { dynamic(path); return; }
            if (value instanceof JSONObject wrapped && "constant".equals(wrapped.getString("__type__"))) {
                if (!wrapped.containsKey("value") || !(wrapped.get("value") instanceof String text) || text.isBlank()) { error("dynamic_reference", path); return; }
                value = wrapped.get("value");
            }
            if (!(value instanceof String id) || id.startsWith("=") || id.contains("${") || id.contains("{{")) { error("dynamic_reference", path); return; }
            String type = "external-file".equals(kind) ? "EXTERNAL_FILE" : Set.of("service", "catalog", "rule", "formula").contains(kind) ? "RESOURCE" : "PROJECT";
            SnapshotReference reference = new SnapshotReference(kind, JSONObject.of(PRIMARY_FIELDS.get(kind), id), path, type, true, version);
            // Self calls still need a declared rewrite path, even though closure traversal already has this object.
            if (!references.contains(reference)) references.add(reference);
        }
        private void error(String code, String path) { diagnostic(code, "ERROR", path); }
        private void dynamic(String path) { diagnostic("dynamic_reference", "WARN", path); }
        private void unverified(String path) { diagnostic("reference_paths_unverified", "WARN", path); }
        private void diagnostic(String code, String severity, String path) {
            JSONObject value = JSONObject.of("code", "snapshot." + code, "severity", severity,
                    "message", net.locode.platform.framework.common.I18nSupport.getMessage("snapshot.diagnostic." + code),
                    "objectKey", definition.objectKey(), "referencePath", path);
            if (!diagnostics.contains(value)) diagnostics.add(value);
        }
    }
    /** Recognized dynamic value shapes retain their raw body. Cross-project conversion promotes this warning to ERROR. */
    private static boolean legalDynamic(Object value) {
        if (value instanceof JSONObject wrapped) return Set.of("variable", "template", "function", "expression").contains(String.valueOf(wrapped.get("__type__")))
                && wrapped.get("value") instanceof String text && !text.isBlank();
        if (!(value instanceof String text)) return false;
        if (text.startsWith("=")) return !text.substring(1).isBlank();
        if (text.contains("${")) return placeholdersWellFormed(text, "${", "}");
        if (text.contains("{{")) return placeholdersWellFormed(text, "{{", "}}");
        return false;
    }
    private static boolean placeholdersWellFormed(String text, String opening, String closing) {
        int from = 0, start;
        while ((start = text.indexOf(opening, from)) >= 0) {
            int end = text.indexOf(closing, start + opening.length()); if (end < 0) return false;
            String expression = text.substring(start + opening.length(), end);
            if (expression.isBlank() || expression.indexOf('{') >= 0 || expression.indexOf('}') >= 0) return false;
            from = end + closing.length();
        }
        return true;
    }
    private static void tableDesign(JSONObject design, RefCollector collector) {
        if (design == null) return;
        JSONArray tables = design.getJSONArray("tables");
        for (int i = 0; tables != null && i < tables.size(); i++) {
            JSONObject table = tables.getJSONObject(i); String path = "$.docContent.tables[" + i + "]";
            if (TableDesignJsonUtils.isUnifiedTableDesign(design)) {
                for (String source : List.of("draft", "metadata")) {
                    JSONObject ref = TableDesignJsonUtils.extraUnifiedTableSource(table, source);
                    if (ref != null) collector.add("table", ref.get("id"), path + ".sources." + source + ".id", null);
                }
            } else {
                JSONObject info = table.getJSONObject("info");
                if (info != null) collector.add("table", info.get("tableId"), path + ".info.tableId", null);
            }
        }
        JSONObject graph = design.getJSONObject("graph");
        JSONArray relations = graph == null ? design.getJSONArray("relations") : graph.getJSONArray("relations");
        String prefix = graph == null ? "$.docContent.relations" : "$.docContent.graph.relations";
        for (int i = 0; relations != null && i < relations.size(); i++) {
            JSONObject relation = relations.getJSONObject(i);
            collector.add("relation", relation.get("metadataRelationId"), prefix + "[" + i + "].metadataRelationId", null);
        }
    }
}
