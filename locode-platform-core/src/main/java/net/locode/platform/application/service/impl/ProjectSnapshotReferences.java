package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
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

    static boolean requiresFormalMetadataReference(SnapshotDefinition definition, SnapshotReference reference) {
        if (!"document".equals(definition.kind()) || !"tableDesign".equals(definition.body().getString("docType"))) return false;
        return "table".equals(reference.kind()) && reference.path().matches("\\$\\.docContent\\.tables\\[[0-9]+\\]\\.sources\\.metadata\\.id")
                || "relation".equals(reference.kind()) && reference.path().matches("\\$\\.docContent\\.(graph\\.)?relations\\[[0-9]+\\]\\.(data\\.)?metadataRelationId");
    }

    static List<SnapshotReference> extract(SnapshotDefinition definition) {
        return extract(definition, null, false);
    }

    static List<SnapshotReference> extractForImport(SnapshotDefinition definition, JSONArray diagnostics) {
        return extract(definition, diagnostics, true);
    }

    private static List<SnapshotReference> extract(SnapshotDefinition definition, JSONArray diagnostics, boolean importMapping) {
        List<SnapshotReference> references = new ArrayList<>();
        JSONObject body = definition.body();
        RefCollector collector = new RefCollector(definition, references, diagnostics, importMapping);
        if (!Set.of("application", "service", "catalog", "rule", "formula", "directory", "file-node", "resource-binding").contains(definition.kind())) {
            collector.add("module", body.get("moduleId"), "$.moduleId", null);
        }
        switch (definition.kind()) {
            case "application" -> {
                collector.add("external-file", body.get("logoFileId"), "$.logoFileId", null);
                JSONObject setup = object(body.get("appSetUp"), "$.appSetUp", collector);
                if (setup != null) {
                    collector.add("page", setup.get("pageCode"), "$.appSetUp.pageCode", null);
                    for (String field : ApplicationConfigurationFields.PAGE_REF_FIELDS) {
                        Object value = setup.get(field);
                        if (!setup.containsKey(field)) continue;
                        if (!(value instanceof JSONObject reference)) { collector.unresolved("$.appSetUp." + field); continue; }
                        if ("platform".equals(reference.getString("source"))) {
                            collector.add("page", reference.get("id"), "$.appSetUp." + field + ".id", null);
                        }
                    }
                }
            }
            case "module" -> {
                collector.add("module", body.get("preModuleId"), "$.preModuleId", null);
                collector.add("page", body.get("pageCode"), "$.pageCode", null);
                if (body.get("moduleConfig") instanceof JSONObject config && !config.isEmpty()) collector.unresolved("$.moduleConfig");
            }
            case "page" -> {
                for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
                    JSONObject content = object(body.get(field));
                    if (content != null) {
                        collector.add("module", content.get("moduleId"), "$." + field + ".moduleId", null);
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
                    } else collector.unresolved("$.powerType");
                }
            }
            case "resource-binding" -> {
                String kind = Map.of("1", "service", "2", "catalog", "3", "rule", "4", "formula").get(body.getString("resourceType"));
                if (kind == null) collector.unresolved("$.resourceType");
                else collector.add(kind, body.get("resourceId"), "$.resourceId", null);
            }
            case "table" -> {
                collector.add("service", body.get("serviceId"), "$.serviceId", null);
                JSONObject metadata = object(body.get("metadataJson"));
                JSONArray columns = array(body.get("columns"), "$.columns", collector);
                String columnPrefix = "$.columns";
                if (columns == null && metadata != null) { columns = array(metadata.get("columns"), "$.metadataJson.columns", collector); columnPrefix = "$.metadataJson.columns"; }
                for (int i = 0; columns != null && i < columns.size(); i++) {
                    String path = columnPrefix + "[" + i + "]";
                    JSONObject column = object(columns.get(i), path, collector);
                    if (column == null) continue;
                    collector.add("rule", column.get("checkRuleId"), path + ".checkRuleId", null);
                    if ("1".equals(column.getString("referenceType"))) collector.add("catalog", column.get("referenceData"), path + ".referenceData", null);
                    else if (Set.of("2", "3", "4").contains(StringUtils.defaultString(column.getString("referenceType")))
                            && StringUtils.isNotBlank(column.getString("referenceData"))) collector.unresolved(path + ".referenceData");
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
            case "sql-query", "sql-run", "schema-inspect", "serial-number", "commit" -> "D";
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
        if ("serial-number".equals(kind)) {
            JSONObject serialConfig = object(node.get(node.containsKey("kind") ? "config" : "callParams"));
            return serialConfig != null && "view".equals(serialConfig.get("optTye")) ? "R" : "W";
        }
        return Set.of("sql-run", "redis-write", "es-write", "commit").contains(StringUtils.defaultString(kind)) ? "W" : "R";
    }

    private static void gateway(JSONObject body, RefCollector collector) {
        JSONObject schema = object(body.get("schemaProps"));
        JSONObject document = schema == null ? null : object(schema.get("gatewayEditorDocument"));
        JSONObject backend = object(body.get("dataOptDescJson"));
        if (backend != null) gatewayGraph(backend, "$.dataOptDescJson", collector);
        if (document != null) {
            if (document.containsKey("id")) collector.add("api", body.get("optApiId"), "$.schemaProps.gatewayEditorDocument.id", null);
            JSONObject meta = object(document.get("meta"));
            if (meta != null) collector.add("module", meta.get("moduleId"), "$.schemaProps.gatewayEditorDocument.meta.moduleId", null);
            gatewayGraph(document, "$.schemaProps.gatewayEditorDocument", collector);
        }
        JSONObject ext = object(body.get("extProps")); JSONObject job = ext == null ? null : object(ext.get("job"));
        if (job != null && job.get("upstreamDeps") instanceof List<?> ids) for (int i = 0; i < ids.size(); i++)
            collector.add("api", ids.get(i), "$.extProps.job.upstreamDeps[" + i + "]", null);
    }

    private static void gatewayGraph(JSONObject graph, String prefix, RefCollector collector) {
        boolean editor = "api-gateway".equals(graph.getString("type"));
        JSONArray nodes = graph.get("nodes") instanceof JSONArray array ? array : null;
        if (nodes == null && graph.get("nodes") != null) collector.unresolved(prefix + ".nodes");
        for (int i = 0; nodes != null && i < nodes.size(); i++) {
            if (!(nodes.get(i) instanceof JSONObject node)) { collector.unresolved(prefix + ".nodes[" + i + "]"); continue; }
            String kind = editor ? node.getString("kind") : backendKind(node.getString("type"));
            JSONObject config = object(node.get(editor ? "config" : "callParams"));
            String path = prefix + ".nodes[" + i + "]." + (editor ? "config" : "callParams");
            if (kind == null || !GATEWAY_CONTRACTS.containsKey(kind)) { collector.unresolved(path); continue; }
            if (config == null) { collector.unresolved(path); continue; }
            if (OptNodeParamUtil.isOpaqueParameter(config)) { collector.unresolved(path); continue; }
            switch (StringUtils.defaultString(kind)) {
                case "call-module", "job-submit", "job-run-query" -> collector.add("api", config.get("optApiId"), path + ".optApiId", null);
                case "query", "update", "record-match" -> collector.add("table", config.get("tableId"), path + ".tableId", null);
                case "sql-query", "sql-run", "schema-inspect", "serial-number", "redis-read", "redis-write", "es-query", "es-write" ->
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
                    if (config.get("checkRules") != null && rules == null) collector.unresolved(path + ".checkRules");
                    for (int r = 0; rules != null && r < rules.size(); r++) if (rules.get(r) instanceof JSONObject rule)
                        collector.add("rule", rule.get("ruleId"), path + ".checkRules[" + r + "].ruleId", null);
                    Object tables = config.get("ruleRefTableMate");
                    if (tables instanceof List<?> list) for (int t = 0; t < list.size(); t++)
                        collector.add("table", list.get(t), path + ".ruleRefTableMate[" + t + "]", null);
                    else if (tables instanceof String text) for (String id : text.split(",")) collector.add("table", id.trim(), path + ".ruleRefTableMate", null);
                    else if (tables != null) collector.unresolved(path + ".ruleRefTableMate");
                }
                default -> { }
            }
        }
    }

    /** These query DTOs filter native FLOW_CODE; other query values are not inferred references. */
    private static void workflowQueryFlow(Object parameters, String path, RefCollector collector) {
        OptionValue flow = option(parameters, "flowCode", path, collector);
        if (flow != null) collector.add("flow", flow.value(), flow.path(), null);
    }

    /** Native application roots are context, not a synthetic F_MODULE_INFO row. */
    static List<String> applicationRootPaths(String kind, JSONObject body) {
        List<String> declaredPaths = switch (kind) {
            case "document" -> List.of("$.moduleId");
            case "module" -> List.of("$.preModuleId");
            case "api" -> List.of("$.moduleId", "$.schemaProps.gatewayEditorDocument.meta.moduleId");
            case "page" -> List.of("$.moduleId", "$.pageDefinition.moduleId", "$.appPageDefinition.moduleId", "$.dataStructure.moduleId");
            default -> List.of();
        };
        Object applicationId = body.get("applicationId");
        if (!(applicationId instanceof String id) || StringUtils.isBlank(id)) return List.of();
        List<String> paths = new ArrayList<>();
        for (String path : declaredPaths) {
            try { if (id.equals(ProjectImportDeclaredPath.value(body, path))) paths.add(path); }
            catch (IllegalArgumentException absentPath) { }
        }
        return List.copyOf(paths);
    }

    private record OptionValue(Object value, String path) { }

    /** Locate the last native map entry exactly as the runtime resolver does; never evaluate a template. */
    private static OptionValue option(Object parameters, String field, String path, RefCollector collector) {
        return option(parameters, field, path, collector, true);
    }

    private static OptionValue option(Object parameters, String field, String path, RefCollector collector, boolean declaredReference) {
        if (parameters == null) return null;
        if (!(parameters instanceof JSONObject map)) { if (declaredReference) collector.unresolved(path); return null; }
        if ("list-as-map".equals(map.getString("__type__"))) {
            if (!(map.get("value") instanceof JSONArray entries)) { if (declaredReference) collector.unresolved(path); return null; }
            for (int i = entries.size() - 1; i >= 0; i--) {
                if (!(entries.get(i) instanceof JSONObject pair) || !field.equals(pair.getString("key"))) continue;
                String valuePath = path + ".value[" + i + "]";
                if (pair.get("template") != null) {
                    if (declaredReference && (!(pair.get("template") instanceof String text) || !text.isBlank())) collector.unresolved(valuePath + ".template");
                    return null;
                }
                return new OptionValue(pair.get("value"), valuePath + ".value");
            }
            return null;
        }
        if (OptNodeParamUtil.isOpaqueParameter(map)) { if (declaredReference) collector.unresolved(path); return null; }
        return new OptionValue(map.get(field), path + "." + field);
    }

    private static void flow(JSONObject body, RefCollector collector) {
        collector.add("api", body.get("expireCallApi"), "$.expireCallApi", null);
        JSONObject graph = object(body.get("flowJsonDesc"), "$.flowJsonDesc", collector);
        JSONArray nodes = graph == null ? null : array(graph.get("nodeList"), "$.flowJsonDesc.nodeList", collector);
        flowNodes(nodes, "$.flowJsonDesc.nodeList", collector);
        flowNodes(array(body.get("nodeList"), "$.nodeList", collector), "$.nodeList", collector);
    }

    private static void flowNodes(JSONArray nodes, String prefix, RefCollector collector) {
        for (int i = 0; nodes != null && i < nodes.size(); i++) {
            String path = prefix + "[" + i + "]";
            JSONObject node = object(nodes.get(i), path, collector);
            if (node == null) continue;
            collector.add("module", node.get("moduleId"), path + ".moduleId", null);
            collector.add("api", node.get("expireCallApi"), path + ".expireCallApi", null);
            String roleType = StringUtils.defaultString(node.getString("roleType"));
            if ("RO".equals(roleType)) collector.add("role", node.get("roleCode"), path + ".roleCode", null);
            else if ("SF".equals(roleType)) collector.add("formula", node.get("roleCode"), path + ".roleCode", null);
            else if (Set.of("GW", "XZ").contains(roleType) && StringUtils.isNotBlank(node.getString("roleCode"))) collector.unresolved(path + ".roleCode");
            else if ("EN".equals(roleType) && StringUtils.isNotBlank(node.getString("powerExp"))) collector.unresolved(path + ".powerExp");
            if ("C".equals(node.getString("nodeType"))) {
                collector.add("page", node.get("optCode"), path + ".optCode", null);
                JSONObject param = object(node.get("optParam"), path + ".optParam", collector);
                if (param != null) collector.add("page", param.get("viewPageId"), path + ".optParam.viewPageId", null);
            } else if ("D".equals(node.getString("nodeType")) && "C".equals(node.getString("optType"))) {
                collector.add("api", node.get("optCode"), path + ".optCode", null);
            }
            // 当前NodeInfo没有subFlowVersion，执行器取子流程最新正式版本，不能猜不存在的精确版本字段。
            collector.add("flow", node.get("subFlowCode"), path + ".subFlowCode", null);
        }
    }

    private static String flowOptionVersion(Object options, String path, RefCollector collector) {
        OptionValue option = option(options, "flowVersion", path, collector);
        if (option == null || option.value() == null) return null;
        Object value = option.value();
        if (!(value instanceof Number) && !OptNodeParamUtil.isStaticReference(value)) { collector.unresolved(option.path()); return null; }
        Integer version = NumberBaseOpt.castObjectToInteger(value);
        return version == null || version < 1 ? null : version.toString();
    }

    private static void flowModuleOption(Object options, String path, RefCollector collector) {
        OptionValue module = option(options, "moduleId", path, collector);
        if (module != null) collector.add("module", module.value(), module.path(), null);
        if (collector.importMapping) for (String field : List.of("parentNodeInstId", "parentFlowInstId", "flowGroupId")) {
            OptionValue runtimeIdentity = option(options, field, path, collector, false);
            if (runtimeIdentity != null && OptNodeParamUtil.isStaticReference(runtimeIdentity.value())) collector.unresolved(runtimeIdentity.path());
        }
    }

    private static void literalList(String kind, Object value, String path, RefCollector collector) {
        if (value == null) return;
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
        JSONArray objects = array(content.get("objects"), prefix + ".objects", collector);
        for (int i = 0; objects != null && i < objects.size(); i++) {
            String path = prefix + ".objects[" + i + "]";
            JSONObject object = object(objects.get(i), path, collector);
            if (object == null) continue;
            JSONObject key = object(object.get("key"), path + ".key", collector);
            source(key == null ? null : object(key.get("source"), path + ".key.source", collector), path + ".key.source", collector);
            JSONArray properties = array(object.get("properties"), path + ".properties", collector);
            for (int j = 0; properties != null && j < properties.size(); j++) {
                String propertyPath = path + ".properties[" + j + "]";
                JSONObject property = object(properties.get(j), propertyPath, collector);
                if (property != null) source(object(property.get("source"), propertyPath + ".source", collector), propertyPath + ".source", collector);
            }
        }
        for (String collection : List.of("links", "actions", "projections")) {
            JSONArray entries = array(content.get(collection), prefix + "." + collection, collector);
            for (int i = 0; entries != null && i < entries.size(); i++) {
                String path = prefix + "." + collection + "[" + i + "]";
                JSONObject entry = object(entries.get(i), path, collector);
                if (entry == null) continue;
                String field = "links".equals(collection) ? "source" : "implementation";
                JSONObject reference = object(entry.get(field), path + "." + field, collector);
                if ("actions".equals(collection)) {
                    // Pending metadata is preserved during import/export, never remapped as a verified reference.
                    if (OntologyDocumentValues.hasImplementationReference(reference)) {
                        String kind = reference.getString("kind");
                        if ("dde-api".equals(kind)) collector.add("api", reference.get("optApiId"), path + ".implementation.optApiId", reference.getString("version"));
                        if ("workflow".equals(kind)) {
                            collector.add("flow", reference.get("flowCode"), path + ".implementation.flowCode", reference.getString("version"));
                            collector.add("api", reference.get("startApiId"), path + ".implementation.startApiId", null);
                        }
                    }
                } else {
                    source(reference, path + "." + field, collector);
                }
                if ("projections".equals(collection)) source(entry, path, collector);
            }
        }
        JSONArray lifecycles = array(content.get("lifecycles"), prefix + ".lifecycles", collector);
        for (int i = 0; lifecycles != null && i < lifecycles.size(); i++) {
            String path = prefix + ".lifecycles[" + i + "]";
            JSONObject lifecycle = object(lifecycles.get(i), path, collector);
            if (lifecycle != null) source(object(lifecycle.get("source"), path + ".source", collector), path + ".source", collector);
        }
        JSONArray functions = array(content.get("functions"), prefix + ".functions", collector);
        for (int i = 0; functions != null && i < functions.size(); i++) {
            String path = prefix + ".functions[" + i + "]";
            JSONObject function = object(functions.get(i), path, collector);
            JSONObject implementation = function == null ? null : object(function.get("implementation"), path + ".implementation", collector);
            if (implementation != null && "dde-api".equals(implementation.getString("kind"))) collector.add("api", implementation.get("optApiId"), prefix + ".functions[" + i + "].implementation.optApiId", null);
        }
        JSONArray policies = array(content.get("policies"), prefix + ".policies", collector);
        for (int i = 0; policies != null && i < policies.size(); i++) {
            String path = prefix + ".policies[" + i + "]";
            JSONObject policy = object(policies.get(i), path, collector);
            if (policy == null) continue;
            roles(array(policy.get("roles"), path + ".roles", collector), path + ".roles", collector);
            JSONArray propertyRules = array(policy.get("propertyRules"), path + ".propertyRules", collector);
            for (int j = 0; propertyRules != null && j < propertyRules.size(); j++) {
                String rulePath = path + ".propertyRules[" + j + "]";
                JSONObject rule = object(propertyRules.get(j), rulePath, collector);
                if (rule != null) roles(array(rule.get("roles"), rulePath + ".roles", collector), rulePath + ".roles", collector);
            }
        }
        JSONObject provenance = object(content.get("provenance"), prefix + ".provenance", collector);
        if (provenance != null) for (String category : List.of("objects", "properties", "links", "actions", "lifecycles")) {
            JSONObject entries = object(provenance.get(category), prefix + ".provenance." + category, collector);
            if (entries != null) for (String key : entries.keySet()) {
                String path = fieldPath(prefix + ".provenance." + category, key);
                JSONObject entry = object(entries.get(key), path, collector);
                JSONObject ref = entry == null ? null : object(entry.get("requirementRef"), path + ".requirementRef", collector);
                if (ref != null) collector.add("document", ref.get("docId"), path + ".requirementRef.docId", null);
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
    private static JSONObject object(Object value, String path, RefCollector collector) {
        JSONObject result = object(value);
        if (value != null && result == null) collector.unresolved(path);
        return result;
    }
    private static JSONArray array(Object value, String path, RefCollector collector) {
        if (value instanceof JSONArray array) return array;
        if (value != null) collector.unresolved(path);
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
        private final boolean importMapping;
        private final List<String> applicationRootPaths;
        private RefCollector(SnapshotDefinition definition, List<SnapshotReference> references, JSONArray diagnostics, boolean importMapping) {
            this.definition = definition; this.references = references; this.diagnostics = diagnostics; this.importMapping = importMapping;
            this.applicationRootPaths = applicationRootPaths(definition.kind(), definition.body());
        }
        private void add(String kind, Object value, String path, String version) {
            if ("module".equals(kind) && applicationRootPaths.contains(path)) return;
            if (value == null || value instanceof String text && text.isBlank()) return;
            if (!OptNodeParamUtil.isStaticReference(value)) { unresolved(path); return; }
            String id = (String) value;
            String type = "external-file".equals(kind) ? "EXTERNAL_FILE" : Set.of("service", "catalog", "rule", "formula").contains(kind) ? "RESOURCE" : "PROJECT";
            SnapshotReference reference = new SnapshotReference(kind, JSONObject.of(PRIMARY_FIELDS.get(kind), id), path, type, true, version);
            // Self calls still need a declared rewrite path, even though closure traversal already has this object.
            if (!references.contains(reference)) references.add(reference);
        }
        private void unresolved(String path) {
            if (!importMapping) return;
            JSONObject value = JSONObject.of("code", "import.reference.path_unresolved", "severity", "ERROR",
                    "message", net.locode.platform.framework.common.I18nSupport.getMessage("import.reference.path_unresolved"),
                    "objectKey", definition.objectKey(), "referencePath", path);
            if (!diagnostics.contains(value)) diagnostics.add(value);
        }
    }
    private static void tableDesign(JSONObject design, RefCollector collector) {
        if (design == null) return;
        JSONArray tables = array(design.get("tables"), "$.docContent.tables", collector);
        boolean unified = "unified".equals(design.getString("format"));
        for (int i = 0; tables != null && i < tables.size(); i++) {
            String path = "$.docContent.tables[" + i + "]";
            JSONObject table = object(tables.get(i), path, collector);
            if (table == null) continue;
            if (unified) {
                JSONObject sources = object(table.get("sources"), path + ".sources", collector);
                for (String source : List.of("draft", "metadata")) {
                    JSONObject ref = sources == null ? null : object(sources.get(source), path + ".sources." + source, collector);
                    if (ref != null) collector.add("table", ref.get("id"), path + ".sources." + source + ".id", null);
                }
            } else {
                JSONObject info = object(table.get("info"), path + ".info", collector);
                if (info != null) collector.add("table", info.get("tableId"), path + ".info.tableId", null);
            }
        }
        JSONObject graph = object(design.get("graph"), "$.docContent.graph", collector);
        String prefix = graph == null ? "$.docContent.relations" : "$.docContent.graph.relations";
        JSONArray relations = array(graph == null ? design.get("relations") : graph.get("relations"), prefix, collector);
        for (int i = 0; relations != null && i < relations.size(); i++) {
            JSONObject relation = object(relations.get(i), prefix + "[" + i + "]", collector);
            if (relation == null) continue;
            collector.add("relation", relation.get("metadataRelationId"), prefix + "[" + i + "].metadataRelationId", null);
            JSONObject data = object(relation.get("data"), prefix + "[" + i + "].data", collector);
            if (data != null) collector.add("relation", data.get("metadataRelationId"), prefix + "[" + i + "].data.metadataRelationId", null);
        }
    }
}
