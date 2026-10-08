package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

class ProjectSnapshotDynamicReferencesTest {
    @Test void runtimeIdentityParametersAreNotValidatedByArchiveCollectionAndBodiesStayExact() {
        for (Object value : List.of("=${request.databaseId}", "${request.databaseId}", JSONObject.of("__type__", "variable", "value", "databaseId"),
                JSONObject.of("__type__", "template", "value", "${databaseId}"), JSONObject.of("__type__", "variable-template", "value", "databaseId"),
                JSONObject.of("__type__", "json-string-template", "value", "\"${databaseId}\""), JSONObject.of("__type__", "json-string", "value", "\"databaseId\""))) {
            JSONObject body = api(value); String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
            var references = ProjectSnapshotReferences.extract(definition(body), diagnostics);
            Assertions.assertTrue(references.stream().noneMatch(reference -> "service".equals(reference.kind())));
            Assertions.assertTrue(diagnostics.isEmpty()); Assertions.assertEquals(original, body.toJSONString());
        }
    }
    @Test void missingValuesUnknownWrappersAndUnterminatedExpressionsRemainEditorResponsibilities() {
        for (Object value : List.of("${broken", "=", JSONObject.of("__type__", "constant"), JSONObject.of("__type__", "variable", "value", 12), JSONObject.of("__type__", "unknown", "value", "db"))) {
            JSONArray diagnostics = new JSONArray(); ProjectSnapshotReferences.extract(definition(api(value)), diagnostics);
            Assertions.assertTrue(diagnostics.isEmpty());
        }
        JSONArray missing = new JSONArray(); ProjectSnapshotReferences.extract(definition(api(null)), missing); Assertions.assertTrue(missing.isEmpty());
        JSONObject unknown = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                JSONObject.of("type", "extension-node", "callParams", JSONObject.of("databaseId", "unclassified")),
                JSONObject.of("type", "sqlQuery", "callParams", null))));
        Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(unknown), missing).isEmpty()); Assertions.assertTrue(missing.isEmpty());
        Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(JSONObject.of("optApiId", "api")), missing).isEmpty());
        for (Object nodes : List.of("invalid-current-draft", new JSONObject(), 42)) {
            JSONObject raw = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", nodes));
            String original = raw.toJSONString();
            Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(raw), missing).isEmpty());
            Assertions.assertTrue(missing.isEmpty()); Assertions.assertEquals(original, raw.toJSONString());
        }
    }
    @Test void onlyImportReportsThatRuntimeIdentityCannotBeAutomaticallyRewritten() {
        JSONObject body = api(JSONObject.of("__type__", "variable-template", "value", "databaseId"));
        String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
        Assertions.assertTrue(ProjectSnapshotReferences.extractForImport(definition(body), diagnostics).isEmpty());
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("import.reference.path_unresolved", diagnostics.getJSONObject(0).getString("code"));
        Assertions.assertEquals(original, body.toJSONString());
    }
    @Test void applicationLogoIsAnExternalAttachmentRatherThanAProjectObjectOrCopiedFile() {
        JSONObject body = JSONObject.of("applicationId", "A", "logoFileId", "logo-file"); JSONArray diagnostics = new JSONArray();
        var references = ProjectSnapshotReferences.extract(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", body), diagnostics);
        Assertions.assertEquals(1, references.size()); Assertions.assertEquals("external-file", references.get(0).kind()); Assertions.assertEquals("$.logoFileId", references.get(0).path()); Assertions.assertEquals("EXTERNAL_FILE", references.get(0).dependencyType());
    }
    @Test void ontologyPoliciesDeclareExactRolePathsWithoutScanningProseOrChangingNativeBody() {
        JSONObject content = JSONObject.of("description", "prose-role", "policies", JSONArray.of(JSONObject.of(
                "roles", JSONArray.of("policy-role"), "propertyRules", JSONArray.of(JSONObject.of("roles", JSONArray.of("property-role"))))));
        for (String kind : List.of("document", "ontology")) {
            JSONObject body = "document".equals(kind) ? JSONObject.of("docId", "draft", "docType", "ontology", "docContent", content)
                    : JSONObject.of("ontologyId", "published", "definitionJson", content.toJSONString());
            String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
            var references = ProjectSnapshotReferences.extract(new SnapshotDefinition(kind, JSONObject.of("id", kind), "CURRENT", null, null, "PROJECT", body), diagnostics);
            Assertions.assertEquals(List.of("policy-role", "property-role"), references.stream().map(reference -> reference.sourceKey().getString("roleCode")).toList());
            String prefix = "document".equals(kind) ? "$.docContent" : "$.definitionJson";
            Assertions.assertEquals(List.of(prefix + ".policies[0].roles[0]", prefix + ".policies[0].propertyRules[0].roles[0]"), references.stream().map(SnapshotReference::path).toList());
            Assertions.assertTrue(diagnostics.isEmpty()); Assertions.assertEquals(original, body.toJSONString());
        }
    }
    private static JSONObject api(Object databaseId) { return JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(JSONObject.of("type", "sqlQuery", "callParams", JSONObject.of("databaseId", databaseId, "querySql", "select 1"))))); }
    private static SnapshotDefinition definition(JSONObject body) { return new SnapshotDefinition("api", JSONObject.of("optApiId", "api"), "DRAFT", "0", null, "PROJECT", body); }
}
