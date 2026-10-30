package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.service.MigrationSqlRegistry;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

class ProjectSnapshotDynamicReferencesTest {
    @Test void malformedMigrationDeclarationCannotThrowOrExemptAnOrdinarySqlReference() {
        JSONObject extra = JSONObject.of("migration", JSONObject.of("schemaVersion", 2));
        JSONObject node = JSONObject.of("id", "target_CATALOG", "kind", "sql-query", "config", JSONObject.of("databaseId", "PLATFORM_TRANSACTION"));
        JSONObject graph = JSONObject.of("type", "api-gateway", "nodes", "not-an-array");
        Assertions.assertFalse(MigrationSqlRegistry.isPlatformTransactionReference(extra, graph, node));
        graph.put("nodes", JSONArray.of(JSONObject.of("kind", "basic-data-migration", "config", "not-an-object")));
        Assertions.assertFalse(MigrationSqlRegistry.isPlatformTransactionReference(extra, graph, node));
        graph.put("nodes", JSONArray.of(JSONObject.of("kind", "basic-data-migration", "config", JSONObject.of("action", "script-definition"))));
        node.put("config", 42);
        Assertions.assertFalse(MigrationSqlRegistry.isPlatformTransactionReference(extra, graph, node));
        extra.put("migration", "not-an-object");
        Assertions.assertFalse(MigrationSqlRegistry.isPlatformTransactionReference(extra, graph, node));
        extra.put("migration", JSONObject.of("schemaVersion", "invalid"));
        Assertions.assertFalse(MigrationSqlRegistry.isPlatformTransactionReference(extra, graph, node));
    }
    @Test void platformTransactionIsContextOnlyInsideDeclaredGuardedMigrationSqlDefinitions() {
        for (boolean editor : List.of(false, true)) {
            String config = editor ? "config" : "callParams";
            JSONObject node = JSONObject.of("id", "target_CATALOG", editor ? "kind" : "type", editor ? "sql-query" : "sqlQuery",
                    config, JSONObject.of("databaseId", "PLATFORM_TRANSACTION", "querySql", "select catalog_code from F_DATA_CATALOG"));
            JSONObject guard = JSONObject.of("id", "guard", editor ? "kind" : "type", editor ? "basic-data-migration" : "basicDataMigration",
                    config, JSONObject.of("action", "script-definition"));
            JSONObject graph = JSONObject.of("nodes", JSONArray.of(guard, node));
            if (editor) graph.put("type", "api-gateway");
            JSONObject body = JSONObject.of("optApiId", "api", "extProps", JSONObject.of("migration", JSONObject.of("schemaVersion", 2)));
            if (editor) body.put("schemaProps", JSONObject.of("gatewayEditorDocument", graph)); else body.put("dataOptDescJson", graph);
            Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(body)).isEmpty());
            guard.getJSONObject(config).put("action", "preview");
            Assertions.assertEquals("PLATFORM_TRANSACTION", ProjectSnapshotReferences.extract(definition(body)).get(0).sourceKey().getString("serviceId"));
            guard.getJSONObject(config).put("action", "script-definition"); body.remove("extProps");
            Assertions.assertEquals(1, ProjectSnapshotReferences.extract(definition(body)).size());
            body.put("extProps", JSONObject.of("migration", JSONObject.of("schemaVersion", 2))); node.put("id", "ordinary_sql");
            Assertions.assertEquals(1, ProjectSnapshotReferences.extract(definition(body)).size());
        }
    }

    @Test void dynamicFlowCatalogVersionAndMapTemplatesKeepTheirExactNativeValuesWithoutStaticWarnings() {
        JSONObject expression = JSONObject.of("__type__", "variable", "value", "selectedFlow");
        JSONObject body = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                JSONObject.of("type", "createFlow", "callParams", JSONObject.of("flowCode", expression,
                        "optParams", JSONObject.of("flowVersion", JSONObject.of("__type__", "variable", "value", "version")))),
                JSONObject.of("type", "dictionary", "callParams", JSONObject.of("catalog", expression)))));
        String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
        Assertions.assertTrue(ProjectSnapshotReferences.extractForImport(definition(body), diagnostics).isEmpty());
        Assertions.assertTrue(diagnostics.isEmpty(), diagnostics.toJSONString());
        Assertions.assertEquals(original, body.toJSONString());
    }
    @Test void runtimeIdentityParametersAreNotValidatedByArchiveCollectionAndBodiesStayExact() {
        for (Object value : List.of("=${request.databaseId}", "${request.databaseId}", JSONObject.of("__type__", "variable", "value", "databaseId"),
                JSONObject.of("__type__", "template", "value", "${databaseId}"), JSONObject.of("__type__", "variable-template", "value", "databaseId"),
                JSONObject.of("__type__", "json-string-template", "value", "\"${databaseId}\""), JSONObject.of("__type__", "json-string", "value", "\"databaseId\""))) {
            JSONObject body = api(value); String original = body.toJSONString();
            var references = ProjectSnapshotReferences.extract(definition(body));
            Assertions.assertTrue(references.stream().noneMatch(reference -> "service".equals(reference.kind())));
            Assertions.assertEquals(original, body.toJSONString());
        }
    }
    @Test void missingValuesUnknownWrappersAndUnterminatedExpressionsRemainEditorResponsibilities() {
        for (Object value : List.of("${broken", "=", JSONObject.of("__type__", "constant"), JSONObject.of("__type__", "variable", "value", 12), JSONObject.of("__type__", "unknown", "value", "db"))) {
            JSONObject body = api(value); String original = body.toJSONString();
            ProjectSnapshotReferences.extract(definition(body)); Assertions.assertEquals(original, body.toJSONString());
        }
        Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(api(null))).isEmpty());
        JSONObject unknown = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                JSONObject.of("type", "extension-node", "callParams", JSONObject.of("databaseId", "unclassified")),
                JSONObject.of("type", "sqlQuery", "callParams", null))));
        Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(unknown)).isEmpty());
        Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(JSONObject.of("optApiId", "api"))).isEmpty());
        for (Object nodes : List.of("invalid-current-draft", new JSONObject(), 42)) {
            JSONObject raw = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", nodes));
            String original = raw.toJSONString();
            Assertions.assertTrue(ProjectSnapshotReferences.extract(definition(raw)).isEmpty());
            Assertions.assertEquals(original, raw.toJSONString());
        }
    }
    @Test void declaredRuntimeIdentityNeedsNoStaticBindingWhileUnknownWrappersStillReport() {
        JSONObject body = api(JSONObject.of("__type__", "variable-template", "value", "databaseId"));
        String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
        Assertions.assertTrue(ProjectSnapshotReferences.extractForImport(definition(body), diagnostics).isEmpty());
        Assertions.assertTrue(diagnostics.isEmpty());
        Assertions.assertEquals(original, body.toJSONString());
        ProjectSnapshotReferences.extractForImport(definition(api(JSONObject.of("__type__", "unknown", "value", "databaseId"))), diagnostics);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("import.reference.path_unresolved", diagnostics.getJSONObject(0).getString("code"));
    }
    @Test void applicationRootReferencesAreLimitedToDeclaredNativeContextPaths() {
        JSONObject document = JSONObject.of("docId", "requirement", "applicationId", "A", "moduleId", "A", "docType", "requirement", "docContent", "A stays in prose");
        SnapshotDefinition rootDocument = new SnapshotDefinition("document", JSONObject.of("docId", "requirement"), "CURRENT", null, "md", "PROJECT", document);
        Assertions.assertTrue(ProjectSnapshotReferences.extract(rootDocument).isEmpty());
        JSONObject common = JSONObject.of("moduleId", "A_common", "applicationId", "A", "preModuleId", "A", "moduleType", "C");
        var references = ProjectSnapshotReferences.extract(new SnapshotDefinition("module", JSONObject.of("moduleId", "A_common"), "CURRENT", null, null, "PROJECT", common));
        Assertions.assertEquals(List.of("$.moduleId"), references.stream().map(SnapshotReference::path).toList());
        Assertions.assertEquals("A_common", references.get(0).sourceKey().getString("moduleId"));
        JSONObject page = JSONObject.of("pageId", "page", "applicationId", "A", "moduleId", "A");
        Assertions.assertTrue(ProjectSnapshotReferences.extract(new SnapshotDefinition("page", JSONObject.of("pageId", "page"), "DRAFT", "0", null, "PROJECT", page)).isEmpty());
        JSONObject variable = JSONObject.of("__type__", "variable", "value", "A");
        document.put("moduleId", variable); String raw = document.toJSONString(); JSONArray diagnostics = new JSONArray();
        Assertions.assertTrue(ProjectSnapshotReferences.applicationRootPaths("document", document).isEmpty());
        ProjectSnapshotReferences.extractForImport(rootDocument, diagnostics);
        Assertions.assertEquals("$.moduleId", diagnostics.getJSONObject(0).getString("referencePath"));
        Assertions.assertEquals(raw, document.toJSONString());
    }
    @Test void applicationLogoIsAnExternalAttachmentRatherThanAProjectObjectOrCopiedFile() {
        JSONObject body = JSONObject.of("applicationId", "A", "logoFileId", "logo-file");
        var references = ProjectSnapshotReferences.extract(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", body));
        Assertions.assertEquals(1, references.size()); Assertions.assertEquals("external-file", references.get(0).kind()); Assertions.assertEquals("$.logoFileId", references.get(0).path()); Assertions.assertEquals("EXTERNAL_FILE", references.get(0).dependencyType());
    }

    @Test void persistedEditorIdentitiesAreCollectedOnlyAtDeclaredNativePaths() {
        JSONObject graph = JSONObject.of("id", "api", "meta", JSONObject.of("moduleId", "module"), "type", "api-gateway", "nodes", new JSONArray());
        JSONObject api = JSONObject.of("optApiId", "api", "applicationId", "A", "schemaProps", JSONObject.of("gatewayEditorDocument", graph));
        var references = ProjectSnapshotReferences.extract(new SnapshotDefinition("api", JSONObject.of("optApiId", "api"), "DRAFT", "0", "api", "PROJECT", api));
        Assertions.assertEquals(List.of("$.schemaProps.gatewayEditorDocument.id", "$.schemaProps.gatewayEditorDocument.meta.moduleId"), references.stream().map(SnapshotReference::path).toList());
        Assertions.assertEquals("api", references.get(0).sourceKey().getString("optApiId"));
        graph.getJSONObject("meta").put("moduleId", "A");
        Assertions.assertEquals(List.of("$.schemaProps.gatewayEditorDocument.meta.moduleId"), ProjectSnapshotReferences.applicationRootPaths("api", api));
        Assertions.assertTrue(ProjectSnapshotReferences.extract(new SnapshotDefinition("api", JSONObject.of("optApiId", "api"), "DRAFT", "0", "api", "PROJECT", api)).stream().noneMatch(value -> "module".equals(value.kind())));
        JSONObject page = JSONObject.of("pageId", "page", "applicationId", "A", "pageDefinition", "{\"moduleId\":\"module\",\"body\":{\"moduleId\":\"local\"}}", "appPageDefinition", JSONObject.of("moduleId", "module"), "dataStructure", JSONObject.of("moduleId", "module"));
        var pageReferences = ProjectSnapshotReferences.extract(new SnapshotDefinition("page", JSONObject.of("pageId", "page"), "DRAFT", "0", "page", "PROJECT", page));
        Assertions.assertEquals(List.of("$.pageDefinition.moduleId", "$.appPageDefinition.moduleId", "$.dataStructure.moduleId"), pageReferences.stream().map(SnapshotReference::path).toList());
    }
    @Test void ontologyPoliciesRemainAuxiliaryJsonAndOnlyNativeModuleOwnershipIsReferenced() {
        JSONObject content = JSONObject.of("description", "prose-role", "policies", JSONArray.of(JSONObject.of(
                "roles", JSONArray.of("policy-role"), "propertyRules", JSONArray.of(JSONObject.of("roles", JSONArray.of("property-role"))))));
        for (String kind : List.of("document", "ontology")) {
            JSONObject body = "document".equals(kind) ? JSONObject.of("docId", "draft", "moduleId", "module", "docType", "ontology", "docContent", content)
                    : JSONObject.of("ontologyId", "published", "moduleId", "module", "definitionJson", content.toJSONString());
            String original = body.toJSONString();
            var references = ProjectSnapshotReferences.extract(new SnapshotDefinition(kind, JSONObject.of("id", kind), "CURRENT", null, null, "PROJECT", body));
            Assertions.assertEquals(List.of("module"), references.stream().map(SnapshotReference::kind).toList());
            Assertions.assertEquals(List.of("$.moduleId"), references.stream().map(SnapshotReference::path).toList());
            Assertions.assertEquals(original, body.toJSONString());
        }
    }
    @Test void ontologyTrackingPreservesUnknownAndCanonicalMetadataWithoutApplicationDependencies() {
        JSONObject pending = JSONObject.of("kind", "gateway-node", "gatewayFileId", "gateway-file",
                "nodeId", "record", "optApiId", "unverified-api", "note", "preserve this hint");
        JSONObject canonical = JSONObject.of("kind", "dde-api", "optApiId", "verified-api", "nodeId", "node-local");
        JSONObject content = JSONObject.of("actions", JSONArray.of(
                JSONObject.of("id", "pending", "implementation", pending),
                JSONObject.of("id", "canonical", "implementation", canonical)));
        JSONObject body = JSONObject.of("docId", "draft", "docType", "ontology", "docContent", content);
        SnapshotDefinition definition = new SnapshotDefinition("document", JSONObject.of("docId", "draft"),
                "CURRENT", null, null, "PROJECT", body);
        String before = body.toJSONString();
        var references = ProjectSnapshotReferences.extract(definition);
        Assertions.assertTrue(references.isEmpty());
        Assertions.assertEquals(before, body.toJSONString());
        JSONArray diagnostics = new JSONArray();
        Assertions.assertEquals(references, ProjectSnapshotReferences.extractForImport(definition, diagnostics));
        Assertions.assertTrue(diagnostics.isEmpty());
        Assertions.assertEquals("node-local", canonical.getString("nodeId"));
        Assertions.assertEquals(before, body.toJSONString());
    }
    private static JSONObject api(Object databaseId) { return JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(JSONObject.of("type", "sqlQuery", "callParams", JSONObject.of("databaseId", databaseId, "querySql", "select 1"))))); }
    private static SnapshotDefinition definition(JSONObject body) { return new SnapshotDefinition("api", JSONObject.of("optApiId", "api"), "DRAFT", "0", null, "PROJECT", body); }
}
