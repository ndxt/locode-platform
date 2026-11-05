package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportReferenceManager.Preflight;
import net.locode.platform.ontology.utils.OntologyIdentity;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

class OntologyArchiveReferencesTest {
    private static final String SOURCE = "source-ontology";
    private static final String TARGET = OntologyIdentity.storageId("target-tenant", "target-app", "target-module", "business-model");

    @Test
    void formalSnapshotMapsDeclaredExternalReferencesAndPreservesSemanticIdsAndEvidence() {
        JSONObject source = body(); String before = source.toJSONString();
        Preflight result = convert(source, bindings());
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        var converted = result.definitions().get(0);
        JSONObject actual = converted.body(), definition = actual.getJSONObject("definitionJson");
        Assertions.assertEquals("FORMAL_ONLY", converted.disposition());
        Assertions.assertEquals("4", converted.sourceVersion());
        Assertions.assertEquals(TARGET, actual.getString("ontologyId"));
        Assertions.assertEquals(4, actual.getIntValue("version"));
        Assertions.assertEquals("published", actual.getString("publishState"));
        Assertions.assertEquals("source-hash", actual.getString("dependencyHash"));
        Assertions.assertEquals("source-user", actual.getString("publishedBy"));
        Assertions.assertEquals("2026-11-05 10:00:00", actual.getString("publishTime"));
        Assertions.assertNull(actual.get("sourceDraftId"));
        Assertions.assertEquals(JSONObject.of("topUnit", "target-tenant", "applicationId", "target-app", "moduleId", "target-module"), definition.getJSONObject("scope"));
        Assertions.assertEquals("business-model", definition.getString("ontologyId"));
        Assertions.assertEquals(source.getJSONObject("definitionJson").getJSONObject("x-draft-revisions"), definition.getJSONObject("x-draft-revisions"));
        JSONObject object = definition.getJSONArray("objects").getJSONObject(0);
        Assertions.assertEquals("old-api", object.getString("id"));
        Assertions.assertEquals("new-table", object.getJSONObject("key").getJSONObject("source").getString("tableId"));
        Assertions.assertEquals("new-db", object.getJSONObject("key").getJSONObject("source").getString("serviceId"));
        JSONObject property = object.getJSONArray("properties").getJSONObject(0);
        Assertions.assertEquals("old-api", property.getString("id"));
        Assertions.assertEquals("new-rule", property.getJSONObject("source").getString("checkRuleId"));
        Assertions.assertEquals("new-dictionary", property.getJSONObject("source").getString("dictionaryCode"));
        Assertions.assertEquals("old-api", property.getJSONObject("computed").getString("functionRef"));
        Assertions.assertEquals("new-relation", definition.getJSONArray("links").getJSONObject(0).getJSONObject("source").getString("relationId"));
        Assertions.assertEquals("new-flow", definition.getJSONArray("lifecycles").getJSONObject(0).getJSONObject("source").getString("flowCode"));
        JSONObject implementation = definition.getJSONArray("actions").getJSONObject(0).getJSONObject("implementation");
        Assertions.assertEquals("new-flow", implementation.getString("flowCode"));
        Assertions.assertEquals("new-api", implementation.getString("startApiId"));
        JSONObject unknown = definition.getJSONArray("actions").getJSONObject(1).getJSONObject("implementation");
        Assertions.assertEquals("old-api", unknown.getString("optApiId"));
        Assertions.assertEquals("new-page", definition.getJSONArray("projections").getJSONObject(0).getString("pageId"));
        Assertions.assertEquals("new-document", definition.getJSONObject("provenance").getJSONObject("properties").getJSONObject("order.field[0]\"name").getJSONObject("requirementRef").getString("docId"));
        for (String field : List.of("description", "examples", "policies", "functions", "valueTypes"))
            Assertions.assertEquals(source.getJSONObject("definitionJson").get(field), definition.get(field));
        JSONArray dependencies = actual.getJSONArray("dependencyEvidence");
        Assertions.assertEquals(List.of("new-table", "new-table.column", "new-api", "new-flow", "new-page", "new-rule", "new-relation", "new-document:section:detail", "old-api", "old-api", "old-api", "old-api", "old-api"),
                dependencies.stream().map(row -> ((JSONObject) row).getString("toId")).toList());
        for (Object value : dependencies) {
            JSONObject row = (JSONObject) value;
            Assertions.assertEquals(TARGET, row.getString("ontologyId"));
            Assertions.assertEquals(4, row.getIntValue("version"));
            Assertions.assertEquals("old-api", row.getString("fromId"));
            Assertions.assertEquals("source-version", row.getString("requiredVersion"));
            Assertions.assertEquals("verified", row.getString("verificationState"));
        }
        Assertions.assertEquals(before, source.toJSONString(), "Conversion must not mutate the frozen source");
    }

    @Test
    void missingFormalExternalBindingsBlockAndIdentifyTheirDeclaredPaths() {
        List<Binding> missing = bindings().stream().filter(value -> !"table".equals(value.source().kind()) && !"document".equals(value.source().kind())).toList();
        Preflight result = convert(body(), missing);
        Assertions.assertFalse(result.canExecute());
        Assertions.assertTrue(result.definitions().isEmpty());
        for (String path : List.of("$.definitionJson.objects[0].key.source.tableId", "$.dependencyEvidence[1].toId", "$.dependencyEvidence[7].toId"))
            Assertions.assertTrue(result.diagnostics().stream().anyMatch(value -> "ERROR".equals(value.severity()) && path.equals(value.referencePath()) && value.code().endsWith("dependency_unbound")), result.diagnostics().toString());
    }

    @Test
    void optionalSourceDraftReceiptUsesOnlyAVerifiedDocumentMapping() {
        List<Binding> bindings = new ArrayList<>(bindings());
        bindings.add(binding("document", "docId", "source-root-document", "target-root-document"));
        Preflight mapped = convert(body(), bindings);
        Assertions.assertTrue(mapped.canExecute(), mapped.diagnostics().toString());
        Assertions.assertEquals("target-root-document", mapped.definitions().get(0).body().getString("sourceDraftId"));
        Assertions.assertNull(convert(body(), bindings()).definitions().get(0).body().get("sourceDraftId"));
    }

    @Test
    void formalIdentityCannotUseAnArbitraryStorageIdOrLoseItsVersion() {
        List<Binding> arbitrary = new ArrayList<>(bindings());
        arbitrary.set(0, binding("ontology", "ontologyId", SOURCE, "arbitrary-id"));
        Assertions.assertFalse(convert(body(), arbitrary).canExecute());
        JSONObject body = body(); body.put("version", 0);
        Assertions.assertFalse(convert(body, bindings()).canExecute());
    }

    @Test
    void referenceExtractionFindsCompositeNativeKeysWithoutScanningOrdinaryText() {
        JSONObject body = body(); JSONArray diagnostics = new JSONArray();
        var references = ProjectSnapshotReferences.extractForImport(new SnapshotDefinition("ontology", JSONObject.of("ontologyId", SOURCE), "PUBLISHED", "4", null, "PROJECT", body), diagnostics);
        Assertions.assertTrue(diagnostics.isEmpty(), diagnostics.toString());
        Assertions.assertEquals(JSONObject.of("tableId", "old-db:SCHEMA.TABLE"), references.stream().filter(value -> "$.dependencyEvidence[1].toId".equals(value.path())).findFirst().orElseThrow().sourceKey());
        Assertions.assertEquals(JSONObject.of("docId", "old-document"), references.stream().filter(value -> "$.dependencyEvidence[7].toId".equals(value.path())).findFirst().orElseThrow().sourceKey());
        Assertions.assertTrue(references.stream().noneMatch(value -> value.path().contains("examples") || value.path().contains("policies") || value.path().contains("sourceDraftId")));
        Assertions.assertTrue(references.stream().filter(value -> "service".equals(value.kind())).allMatch(value -> "D".equals(ProjectSnapshotReferences.requiredServiceType(new SnapshotDefinition("ontology", JSONObject.of("ontologyId", SOURCE), "PUBLISHED", "4", null, "PROJECT", body), value))));
    }

    private static JSONObject body() {
        JSONObject source = JSONObject.of("kind", "column", "serviceId", "old-db", "tableId", "old-db:SCHEMA.TABLE", "column", "column", "checkRuleId", "old-rule", "referenceType", "1", "dictionaryCode", "old-dictionary");
        JSONObject definition = JSONObject.of("ontologyId", "business-model", "scope", JSONObject.of("topUnit", "source-tenant", "applicationId", "source-app", "moduleId", "old-module"),
                "description", "old-api old-db:SCHEMA.TABLE old-document\r\n中文", "examples", JSONArray.of(JSONObject.of("optApiId", "old-api")),
                "x-draft-revisions", JSONObject.of("root", 7, "group", 3),
                "objects", JSONArray.of(JSONObject.of("id", "old-api", "key", JSONObject.of("source", JSONObject.of("kind", "table", "serviceId", "old-db", "tableId", "old-db:SCHEMA.TABLE")),
                        "properties", JSONArray.of(JSONObject.of("id", "old-api", "source", source, "computed", JSONObject.of("functionRef", "old-api"))))),
                "links", JSONArray.of(JSONObject.of("id", "old-api", "source", JSONObject.of("kind", "relation", "serviceId", "old-db", "relationId", "old-relation"))),
                "lifecycles", JSONArray.of(JSONObject.of("id", "old-api", "source", JSONObject.of("kind", "workflow", "flowCode", "old-flow"))),
                "actions", JSONArray.of(JSONObject.of("id", "old-api", "implementation", JSONObject.of("kind", "workflow", "flowCode", "old-flow", "startApiId", "old-api")),
                        JSONObject.of("id", "unknown", "implementation", JSONObject.of("kind", "future-kind", "optApiId", "old-api"))),
                "projections", JSONArray.of(JSONObject.of("kind", "list", "pageId", "old-page", "optApiId", "old-api", "flowCode", "old-flow", "object", "old-api")),
                "policies", JSONArray.of(JSONObject.of("id", "old-api", "roles", JSONArray.of("old-api"))),
                "functions", JSONArray.of(JSONObject.of("id", "old-api")), "valueTypes", JSONArray.of(JSONObject.of("id", "old-api")),
                "provenance", JSONObject.of("properties", JSONObject.of("order.field[0]\"name", JSONObject.of("requirementRef", JSONObject.of("docId", "old-document", "sectionId", "section:detail")))));
        JSONArray dependencies = new JSONArray();
        for (var entry : List.of(Map.entry("table", "old-db:SCHEMA.TABLE"), Map.entry("column", "old-db:SCHEMA.TABLE.column"), Map.entry("dde-api", "old-api"),
                Map.entry("workflow", "old-flow"), Map.entry("page", "old-page"), Map.entry("check-rule", "old-rule"), Map.entry("relation", "old-relation"),
                Map.entry("requirement", "old-document:section:detail"), Map.entry("object", "old-api"), Map.entry("policy", "old-api"), Map.entry("function", "old-api"),
                Map.entry("valueType", "old-api"), Map.entry("future-kind", "old-api")))
            dependencies.add(JSONObject.of("ontologyId", SOURCE, "version", 4, "fromType", "column".equals(entry.getKey()) ? "property" : "object", "fromId", "old-api",
                    "toType", entry.getKey(), "toId", entry.getValue(), "dependencyKind", "source", "requiredVersion", "source-version", "verificationState", "verified"));
        return JSONObject.of("ontologyId", SOURCE, "version", 4, "topUnit", "source-tenant", "applicationId", "source-app", "moduleId", "old-module", "publishState", "published",
                "sourceDraftId", "source-root-document", "dependencyHash", "source-hash", "publishedBy", "source-user", "publishTime", "2026-11-05 10:00:00",
                "definitionJson", definition, "dependencyEvidence", dependencies);
    }

    private static List<Binding> bindings() {
        return List.of(binding("ontology", "ontologyId", SOURCE, TARGET), binding("module", "moduleId", "old-module", "target-module"),
                binding("service", "serviceId", "old-db", "new-db"), binding("table", "tableId", "old-db:SCHEMA.TABLE", "new-table"),
                binding("rule", "ruleId", "old-rule", "new-rule"), binding("catalog", "catalogCode", "old-dictionary", "new-dictionary"),
                binding("relation", "relationId", "old-relation", "new-relation"), binding("api", "optApiId", "old-api", "new-api"),
                binding("flow", "flowCode", "old-flow", "new-flow"), binding("page", "pageId", "old-page", "new-page"),
                binding("document", "docId", "old-document", "new-document"));
    }

    private static Binding binding(String kind, String field, String source, String target) {
        boolean resource = Set.of("service", "rule", "catalog").contains(kind);
        return new Binding(TypedKey.of(kind, JSONObject.of(field, source)), TypedKey.of(kind, JSONObject.of(field, target)),
                resource ? "RESOURCE" : "NEW", "W", resource ? "a".repeat(64) : null);
    }

    private static Preflight convert(JSONObject body, List<Binding> bindings) {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("target-app"); app.setTopUnit("target-tenant"); app.setProjectIdentity("T".repeat(22));
        var source = ProjectImportDefinition.of("ontology", JSONObject.of("ontologyId", SOURCE), "PUBLISHED", "4", "PROJECT", null, body);
        return new ProjectImportReferenceManagerImpl().convert(app, List.of(source), new ProjectImportBindingIndex(bindings), (application, user, definitions, values) -> {
            Map<TypedKey, BindingProof> proofs = new LinkedHashMap<>();
            for (Binding binding : values) proofs.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(),
                    true, true, true, !"NEW".equals(binding.mode()), false, binding.expectedTargetDigest(), "W"));
            return proofs;
        }, null);
    }
}
