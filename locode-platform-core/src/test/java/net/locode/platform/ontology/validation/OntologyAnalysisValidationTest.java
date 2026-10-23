package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.ontology.binding.WorkflowOntologyBindingAdapter;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.service.OntologyDraftStore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class OntologyAnalysisValidationTest {
    private JSONObject model() {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"analysis","displayName":"Analysis",
                 "scope":{"topUnit":"tenant","applicationId":"app","moduleId":"module"},
                 "version":{"number":1,"state":"draft","baseVersion":0},
                 "objects":[{"id":"request","displayName":"Request"}],
                 "actions":[{"id":"submit","displayName":"Submit","kind":"command","target":"request"}]}
                """);
    }

    @Test
    void partialRequirementsNeedNoKeysPropertiesSecurityImplementationOrTransitions() {
        JSONObject model = model();
        model.put("functions", JSONArray.of(JSONObject.of("id", "balance", "displayName", "Balance")));
        model.put("lifecycles", JSONArray.of(JSONObject.of("id", "process", "object", "request")));
        model.put("policies", JSONArray.of(JSONObject.of("id", "owner", "object", "request")));
        model.put("provenance", JSONObject.of("objects", JSONObject.of("request",
                JSONObject.of("source", "llm-inferred", "status", "inferred"))));
        String before = model.toJSONString();
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).isEmpty());
        Assertions.assertTrue(new SemanticGraphValidator().validate(model).isEmpty());
        Assertions.assertTrue(new ReferenceValidator().validate(model).isEmpty());
        Assertions.assertTrue(new ImplementationValidator().validate(model).isEmpty());
        Assertions.assertEquals(before, model.toJSONString());
    }

    @Test
    void malformedRowsDoNotHideIndependentIssuesOrChangeSourceIndexes() {
        JSONObject model = model();
        model.put("objects", JSONArray.of("unfinished", JSONObject.of("id", "request", "displayName", "Request",
                "properties", "unfinished"), JSONObject.of("id", "request", "displayName", "Other")));
        model.put("links", JSONArray.of(JSONObject.of("id", "missing", "displayName", "Missing",
                "from", "request", "to", "absent", "cardinality", "one-to-many")));
        String before = model.toJSONString();
        List<OntologyDiagnostic> diagnostics = service(Mockito.mock(OntologySourceScope.class),
                new ImplementationValidator()).validate(model);
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && "$.objects[0]".equals(d.getPath())));
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-SEM-001".equals(d.getCode())
                && "objects[2].id".equals(d.getPath())));
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-REF-202".equals(d.getCode())
                && "links.missing.to".equals(d.getPath())));
        Assertions.assertEquals(before, model.toJSONString());
    }

    @Test
    void invalidCollectionsSkipDependentReferencesButKeepOtherChecks() {
        JSONObject model = model();
        model.put("objects", "unfinished");
        model.put("groups", JSONArray.of(JSONObject.of("id", "same", "label", "First"),
                JSONObject.of("id", "same", "label", "Second")));
        List<OntologyDiagnostic> diagnostics = service(Mockito.mock(OntologySourceScope.class),
                new ImplementationValidator()).validate(model);
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())));
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-SEM-001".equals(d.getCode())));
        Assertions.assertFalse(diagnostics.stream().anyMatch(d -> "actions.submit.target".equals(d.getPath())));
    }

    @Test
    void explicitlyNullFieldsRemainSchemaErrorsBeforeAndAfterPureMerge() {
        JSONObject model = model();
        model.put("scope", null);
        model.getJSONArray("actions").getJSONObject(0).put("implementation", null);
        JSONObject merged = OntologyDraftStore.mergeDocuments(Map.of("", model));
        for (JSONObject input : List.of(model, merged)) {
            List<OntologyDiagnostic> diagnostics = new DefinitionSchemaValidator().validate(input);
            Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                    && "$.scope".equals(d.getPath())));
            Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                    && "$.actions[0].implementation".equals(d.getPath())));
            Assertions.assertTrue(input.containsKey("scope"));
            Assertions.assertTrue(input.getJSONArray("actions").getJSONObject(0).containsKey("implementation"));
        }
    }

    @Test
    void invalidOrDeniedScopeNeverReadsImplementationDetails() {
        OntologySourceScope scope = Mockito.mock(OntologySourceScope.class);
        ImplementationValidator implementation = Mockito.mock(ImplementationValidator.class);
        JSONObject model = model();
        model.put("scope", "wrong-shape");
        Assertions.assertFalse(service(scope, implementation).validate(model).isEmpty());
        Mockito.verifyNoInteractions(scope, implementation);
        model = model();
        Mockito.when(scope.validate(Mockito.any())).thenReturn(List.of(new OntologyDiagnostic(
                "error", "ONT-SEC-502", "$.actions[0].implementation.optApiId", "denied", "test")));
        service(scope, implementation).validate(model);
        Mockito.verifyNoInteractions(implementation);
    }

    @Test
    void duplicateIdsRemainErrorsWhileNamesAndCrossObjectPoliciesAreWarnings() {
        JSONObject model = model();
        model.getJSONArray("objects").add(JSONObject.of("id", "record", "displayName", "Request"));
        model.put("policies", JSONArray.of(JSONObject.of("id", "owner", "object", "record")));
        model.getJSONArray("actions").getJSONObject(0).put("security", JSONObject.of("policy", "owner", "risk", "approval"));
        Assertions.assertTrue(new SemanticGraphValidator().validate(model).stream().anyMatch(d ->
                "ONT-SEM-108".equals(d.getCode()) && "warning".equals(d.getSeverity())));
        Assertions.assertTrue(new CrossArtifactValidator().validate(model).stream().anyMatch(d ->
                "ONT-SEM-109".equals(d.getCode()) && "warning".equals(d.getSeverity())));
        model.getJSONArray("policies").add(JSONObject.of("id", "owner", "object", "record"));
        Assertions.assertTrue(new SemanticGraphValidator().validate(model).stream().anyMatch(d ->
                "ONT-SEM-001".equals(d.getCode()) && "error".equals(d.getSeverity())));
        Assertions.assertTrue(new ReferenceValidator().validate(model).stream().anyMatch(d ->
                "ONT-REF-202".equals(d.getCode()) && "actions.submit.security.policy".equals(d.getPath())));
        Assertions.assertFalse(new CrossArtifactValidator().validate(model).stream().anyMatch(d ->
                "ONT-SEM-109".equals(d.getCode())));
    }

    @Test
    void schemaPreservesUnknownTrackingAsOneWarningWithoutSemanticDuplicate() {
        JSONObject model = model();
        model.getJSONArray("actions").getJSONObject(0).put("implementation",
                JSONObject.of("kind", "gateway-node", "gatewayFileId", "old", "nodeId", "old"));
        List<OntologyDiagnostic> diagnostics = service(Mockito.mock(OntologySourceScope.class),
                new ImplementationValidator()).validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("ONT-IMPL-407", diagnostics.get(0).getCode());
        Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
        Assertions.assertEquals("$.actions[0].implementation", diagnostics.get(0).getPath());
        Assertions.assertEquals(3, diagnostics.get(0).getSource().getJSONArray("details").size());
        Assertions.assertFalse(diagnostics.stream().anyMatch(d -> "ONT-REF-201".equals(d.getCode())));
    }

    @Test
    void analysisExpressionsMayMentionSqlWhileCredentialLiteralsStillFail() {
        JSONObject model = model();
        JSONObject function = JSONObject.of("id", "summary", "displayName", "Summary",
                "implementation", JSONObject.of("kind", "expression", "expression", "select(request.amount)"));
        model.put("functions", JSONArray.of(function));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).isEmpty());
        function.getJSONObject("implementation").put("expression", "token = 'do-not-share'");
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).stream().anyMatch(d ->
                "ONT-SEC-501".equals(d.getCode()) && "error".equals(d.getSeverity())));
    }

    @Test
    void implementationDifferencesWarnAndUnboundActionsStayQuiet() {
        JSONObject model = model();
        ImplementationValidator validator = new ImplementationValidator();
        Assertions.assertTrue(validator.validate(model).isEmpty());
        DdeOntologyBindingAdapter dde = Mockito.mock(DdeOntologyBindingAdapter.class);
        ReflectionTestUtils.setField(validator, "ddeOntologyBindingAdapter", dde);
        ReflectionTestUtils.setField(validator, "pageOntologyBindingAdapter", Mockito.mock(PageOntologyBindingAdapter.class));
        ReflectionTestUtils.setField(validator, "workflowOntologyBindingAdapter", Mockito.mock(WorkflowOntologyBindingAdapter.class));
        JSONObject action = model.getJSONArray("actions").getJSONObject(0);
        action.put("implementation", JSONObject.of("kind", "dde-api", "optApiId", "missing"));
        List<OntologyDiagnostic> diagnostics = validator.validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("ONT-REF-201", diagnostics.get(0).getCode());
        Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
    }

    @ParameterizedTest
    @ValueSource(strings = {"table", "column", "relation", "dde-api", "workflow", "page", "function"})
    void declaredNativeSourceCannotHideMissingIdentityAsAnUnboundRequirement(String kind) {
        JSONObject model = model();
        model.getJSONArray("objects").getJSONObject(0).put("key",
                JSONObject.of("properties", new JSONArray(), "source", JSONObject.of("kind", kind)));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).stream().anyMatch(d ->
                "ONT-SCH-101".equals(d.getCode()) && "error".equals(d.getSeverity())
                        && d.getPath().startsWith("$.objects[0].key.source")));
        model.getJSONArray("objects").getJSONObject(0).getJSONObject("key").put("source", JSONObject.of("kind", "manual"));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"table:tableId", "column:column", "relation:relationId", "dde-api:optApiId",
            "workflow:flowCode", "page:pageId"})
    void declaredNativeSourceRejectsWhitespaceIdentityInsteadOfSkippingAuthorization(String pair) {
        JSONObject model = model();
        String[] parts = pair.split(":");
        JSONObject source = JSONObject.of("kind", parts[0]);
        if ("column".equals(parts[0])) { source.put("tableId", "actual-table"); }
        source.put(parts[1], " \t ");
        model.getJSONArray("objects").getJSONObject(0).put("key",
                JSONObject.of("properties", new JSONArray(), "source", source));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).stream().anyMatch(d ->
                "ONT-SCH-101".equals(d.getCode())
                        && ("$.objects[0].key.source." + parts[1]).equals(d.getPath())));
    }

    @ParameterizedTest
    @ValueSource(strings = {"dde-api:optApiId", "workflow:flowCode", "workflow:startApiId", "function:functionRef"})
    void explicitImplementationKeepsWhitespaceIdentityAsPendingTracking(String pair) {
        JSONObject model = model();
        String[] parts = pair.split(":");
        JSONObject implementation = JSONObject.of("kind", parts[0]);
        if ("startApiId".equals(parts[1])) { implementation.put("flowCode", "actual-flow"); }
        implementation.put(parts[1], " \t ");
        model.getJSONArray("actions").getJSONObject(0).put("implementation", implementation);
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).stream().anyMatch(d ->
                "ONT-IMPL-407".equals(d.getCode()) && "warning".equals(d.getSeverity())
                        && "$.actions[0].implementation".equals(d.getPath())));
    }

    private OntologyValidationService service(OntologySourceScope scope, ImplementationValidator implementation) {
        OntologyValidationService service = new OntologyValidationService();
        ReflectionTestUtils.setField(service, "definitionSchemaValidator", new DefinitionSchemaValidator());
        ReflectionTestUtils.setField(service, "referenceValidator", new ReferenceValidator());
        ReflectionTestUtils.setField(service, "semanticGraphValidator", new SemanticGraphValidator());
        ReflectionTestUtils.setField(service, "crossArtifactValidator", new CrossArtifactValidator());
        ReflectionTestUtils.setField(service, "implementationValidator", implementation);
        ReflectionTestUtils.setField(service, "sourceScope", scope);
        ReflectionTestUtils.setField(service, "driftDetector", Mockito.mock(OntologyDriftDetector.class));
        return service;
    }
}
