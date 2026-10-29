package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportApplyManager.ObjectAction;
import net.locode.platform.application.utils.ProjectArchiveIO;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Read-only presentation of KEEP_TARGET decisions, using only the frozen package and bindings. */
final class ProjectImportRetentionReport {
    private static final String TARGET_CONFIG = "TARGET_CONFIG";
    private static final String EXISTING_RESOURCE = "EXISTING_RESOURCE";
    private static final String SOURCE_CONTEXT = "SOURCE_CONTEXT";
    private static final Set<String> SHARED_RESOURCES = Set.of("service", "catalog", "rule", "formula", "external-file");

    private ProjectImportRetentionReport() { }

    /** The operation journal keeps only bounded counts; the session plan retains the object details. */
    static JSONObject summaryOf(FrozenPlan plan) { return JSONObject.of("counts", of(plan).getJSONObject("counts")); }

    static JSONObject of(FrozenPlan plan) {
        JSONObject counts = JSONObject.of(TARGET_CONFIG, 0, EXISTING_RESOURCE, 0, SOURCE_CONTEXT, 0);
        JSONArray objects = new JSONArray();
        List<ObjectAction> retained = plan.actions().stream().filter(action -> action.decision() == Decision.KEEP_TARGET)
                .sorted(Comparator.comparing(action -> action.sourceKey().kind() + ":" + action.sourceKey().keyJson())).toList();
        if (retained.isEmpty()) return JSONObject.of("counts", counts, "objects", objects);
        Map<TypedKey, JSONObject> definitions = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(plan.archive())) {
            TypedKey key = TypedKey.of(definition.objectKey().getString("kind"), definition.sourceKey());
            definitions.putIfAbsent(key, definition.body());
        }
        for (ObjectAction action : retained) {
            TypedKey source = action.sourceKey(); JSONObject body = definitions.getOrDefault(source, new JSONObject());
            Binding binding = plan.bindings().get(source); Classification classification = classify(source, body, binding);
            JSONObject row = JSONObject.of("category", classification.category(), "reason", classification.reason(), "sourceKey", key(source));
            String name = name(source.kind(), body); if (name != null && !name.isBlank()) row.put("name", name);
            if (binding != null) row.put("targetKey", key(binding.target()));
            objects.add(row); counts.put(classification.category(), counts.getIntValue(classification.category()) + 1);
        }
        return JSONObject.of("counts", counts, "objects", objects);
    }

    private static Classification classify(TypedKey source, JSONObject body, Binding binding) {
        String kind = source.kind();
        if ("application".equals(kind)) return new Classification(TARGET_CONFIG, "APPLICATION_CONFIG");
        if ("document".equals(kind) && !ApplicationDocument.isFileDocType(body.getString("docType")))
            return new Classification(TARGET_CONFIG, ApplicationDocument.DOC_TYPE_WORKSPACE.equals(body.getString("docType")) ? "WORKSPACE_CONTAINER" : "TARGET_DOCUMENT");
        if ("module".equals(kind) && "C".equals(body.getString("moduleType"))) return new Classification(TARGET_CONFIG, "COMMON_MODULE");
        if ("resource-binding".equals(kind)) return new Classification(SOURCE_CONTEXT, "RESOURCE_BINDING_CONTEXT");
        if ("ontology".equals(kind)) return new Classification(SOURCE_CONTEXT, "FORMAL_ONTOLOGY_CONTEXT");
        boolean externalRole = "role".equals(kind) && source.key().size() == 1 && !"S".equals(body.getString("roleType"));
        if (SHARED_RESOURCES.contains(kind) || externalRole) {
            if (binding == null) return new Classification(SOURCE_CONTEXT, "UNBOUND_RESOURCE_CONTEXT");
            return new Classification(EXISTING_RESOURCE, externalRole ? "EXISTING_EXTERNAL_ROLE"
                    : "service".equals(kind) ? "EXISTING_SERVICE" : "EXISTING_SHARED_RESOURCE");
        }
        return new Classification(SOURCE_CONTEXT, "SOURCE_CONTEXT");
    }

    private static String name(String kind, JSONObject body) {
        String field = switch (kind) {
            case "application" -> "appName";
            case "document" -> "docName";
            case "module" -> "moduleName";
            case "service" -> "serviceName";
            case "role" -> "roleName";
            case "catalog" -> "catalogName";
            case "rule" -> "ruleName";
            case "formula" -> "formulaName";
            default -> "name";
        };
        return body.get(field) instanceof String value ? value : null;
    }

    private static JSONObject key(TypedKey key) { return JSONObject.of("kind", key.kind(), "key", key.key()); }
    private record Classification(String category, String reason) { }
}
