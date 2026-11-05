package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.ontology.utils.OntologyIdentity;

import java.util.List;
import java.util.Set;
import java.util.function.Consumer;

/** Formal ontology snapshots rewrite only declared external identities, never semantic IDs or free text. */
final class OntologyArchiveReferences {
    private OntologyArchiveReferences() { }

    @FunctionalInterface
    interface Collector { void add(String kind, Object value, String path); }

    static void collect(JSONObject body, Collector collector, Consumer<String> unresolved) {
        if (!(body.get("definitionJson") instanceof JSONObject definition)) { unresolved.accept("$.definitionJson"); return; }
        rows(definition, "objects", "$.definitionJson", unresolved, (object, path) -> {
            JSONObject key = object(object, "key", path, unresolved);
            if (key != null) source(key, "source", path + ".key", collector, unresolved);
            rows(object, "properties", path, unresolved,
                    (property, propertyPath) -> source(property, "source", propertyPath, collector, unresolved));
        });
        for (String category : List.of("links", "lifecycles"))
            rows(definition, category, "$.definitionJson", unresolved,
                    (row, path) -> source(row, "source", path, collector, unresolved));
        rows(definition, "actions", "$.definitionJson", unresolved, (action, path) -> {
            JSONObject implementation = object(action, "implementation", path, unresolved);
            if (implementation == null) return;
            String implementationPath = path + ".implementation";
            if ("dde-api".equals(implementation.getString("kind")))
                collector.add("api", implementation.get("optApiId"), implementationPath + ".optApiId");
            else if ("workflow".equals(implementation.getString("kind"))) {
                collector.add("flow", implementation.get("flowCode"), implementationPath + ".flowCode");
                collector.add("api", implementation.get("startApiId"), implementationPath + ".startApiId");
            }
        });
        rows(definition, "projections", "$.definitionJson", unresolved, (projection, path) -> {
            collector.add("page", projection.get("pageId"), path + ".pageId");
            collector.add("api", projection.get("optApiId"), path + ".optApiId");
            collector.add("flow", projection.get("flowCode"), path + ".flowCode");
        });
        JSONObject provenance = object(definition, "provenance", "$.definitionJson", unresolved);
        if (provenance != null) for (String category : List.of("objects", "properties", "links", "actions", "lifecycles")) {
            String path = "$.definitionJson.provenance." + category;
            JSONObject entries = object(provenance, category, "$.definitionJson.provenance", unresolved);
            if (entries == null) continue;
            for (String elementId : entries.keySet()) {
                String entryPath = path + "[" + JSON.toJSONString(elementId) + "]";
                if (!(entries.get(elementId) instanceof JSONObject entry)) { unresolved.accept(entryPath); continue; }
                JSONObject requirement = object(entry, "requirementRef", entryPath, unresolved);
                if (requirement != null) collector.add("document", requirement.get("docId"), entryPath + ".requirementRef.docId");
            }
        }
        rows(body, "dependencyEvidence", "$", unresolved, (dependency, path) -> {
            String type = dependency.getString("toType");
            String kind = switch (type == null ? "" : type) {
                case "table", "column" -> "table";
                case "relation" -> "relation";
                case "dde-api" -> "api";
                case "workflow" -> "flow";
                case "page" -> "page";
                case "check-rule" -> "rule";
                case "requirement" -> "document";
                default -> null;
            };
            if (kind == null) return;
            Object value = dependency.get("toId");
            if (value instanceof String id) {
                int delimiter = "requirement".equals(type) ? id.indexOf(':')
                        : "column".equals(type) && "property".equals(dependency.getString("fromType")) ? id.lastIndexOf('.') : -1;
                if (delimiter >= 0) value = id.substring(0, delimiter);
            }
            collector.add(kind, value, path + ".toId");
        });
    }

    static void replace(JSONObject body, SnapshotReference reference, String original, String target) {
        if (reference.path().startsWith("$.dependencyEvidence[") && reference.path().endsWith(".toId")) {
            Object value = ProjectImportDeclaredPath.value(body, reference.path());
            if (!(value instanceof String id)) throw new IllegalArgumentException("Dependency identity is not a string");
            String delimiter = "document".equals(reference.kind()) ? ":" : "table".equals(reference.kind()) ? "." : null;
            if (!id.equals(original) && (delimiter == null || !id.startsWith(original + delimiter)))
                throw new IllegalArgumentException("Dependency identity differs");
            ProjectImportDeclaredPath.replace(body, reference.path(), id, target + id.substring(original.length()));
        } else ProjectImportDeclaredPath.replace(body, reference.path(), original, target);
    }

    static void identity(JSONObject body, String sourceVersion, ApplicationInfo app,
                         ProjectImportBindingIndex index, Set<TypedKey> verified) {
        if (!(body.get("version") instanceof Integer version) || version <= 0 || !version.toString().equals(sourceVersion)
                || !(body.get("definitionJson") instanceof JSONObject definition)
                || !(definition.get("ontologyId") instanceof String slug) || slug.isBlank()
                || !(definition.get("scope") instanceof JSONObject scope)
                || !OntologyIdentity.storageId(app.getTopUnit(), app.getApplicationId(), body.getString("moduleId"), slug).equals(body.getString("ontologyId")))
            throw new IllegalArgumentException("Formal ontology identity differs");
        scope.put("topUnit", app.getTopUnit()); scope.put("applicationId", app.getApplicationId()); scope.put("moduleId", body.get("moduleId"));
        String sourceDraft = body.getString("sourceDraftId");
        if (sourceDraft != null) {
            TypedKey source = TypedKey.of("document", JSONObject.of("docId", sourceDraft));
            var binding = index.get(source);
            body.put("sourceDraftId", binding != null && verified.contains(source) ? binding.target().key().getString("docId") : null);
        }
        if (!(body.get("dependencyEvidence") instanceof JSONArray dependencies))
            throw new IllegalArgumentException("Formal ontology dependencies are missing");
        for (Object value : dependencies) {
            if (!(value instanceof JSONObject dependency)) throw new IllegalArgumentException("Formal ontology dependency is invalid");
            dependency.put("ontologyId", body.get("ontologyId")); dependency.put("version", version);
        }
    }

    private static void source(JSONObject parent, String field, String path, Collector collector, Consumer<String> unresolved) {
        JSONObject source = object(parent, field, path, unresolved); if (source == null) return;
        String sourcePath = path + "." + field;
        switch (source.getString("kind") == null ? "" : source.getString("kind")) {
            case "table", "column" -> {
                collector.add("service", source.get("serviceId"), sourcePath + ".serviceId");
                collector.add("table", source.get("tableId"), sourcePath + ".tableId");
                if ("column".equals(source.getString("kind"))) {
                    collector.add("rule", source.get("checkRuleId"), sourcePath + ".checkRuleId");
                    if ("1".equals(source.getString("referenceType"))) collector.add("catalog", source.get("dictionaryCode"), sourcePath + ".dictionaryCode");
                }
            }
            case "relation" -> {
                collector.add("service", source.get("serviceId"), sourcePath + ".serviceId");
                collector.add("relation", source.get("relationId"), sourcePath + ".relationId");
            }
            case "dde-api" -> collector.add("api", source.get("optApiId"), sourcePath + ".optApiId");
            case "workflow" -> collector.add("flow", source.get("flowCode"), sourcePath + ".flowCode");
            case "page" -> collector.add("page", source.get("pageId"), sourcePath + ".pageId");
            case "manual" -> { }
            default -> unresolved.accept(sourcePath + ".kind");
        }
    }

    private static JSONObject object(JSONObject parent, String field, String path, Consumer<String> unresolved) {
        Object value = parent.get(field); if (value == null) return null;
        if (value instanceof JSONObject object) return object;
        unresolved.accept(path + "." + field); return null;
    }

    @FunctionalInterface
    private interface RowConsumer { void accept(JSONObject value, String path); }

    private static void rows(JSONObject parent, String field, String path, Consumer<String> unresolved, RowConsumer consumer) {
        Object value = parent.get(field); if (value == null) return;
        if (!(value instanceof JSONArray rows)) { unresolved.accept(path + "." + field); return; }
        for (int i = 0; i < rows.size(); i++) {
            String rowPath = path + "." + field + "[" + i + "]";
            if (rows.get(i) instanceof JSONObject row) consumer.accept(row, rowPath); else unresolved.accept(rowPath);
        }
    }
}
