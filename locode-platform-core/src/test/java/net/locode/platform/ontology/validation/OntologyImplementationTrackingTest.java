package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.mockito.Mockito;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

class OntologyImplementationTrackingTest {
    private JSONObject model() {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"tracking","displayName":"Tracking",
                 "scope":{"topUnit":"tenant","applicationId":"app","moduleId":"module"},
                 "version":{"number":1,"state":"draft","baseVersion":0},
                 "objects":[{"id":"request","displayName":"Request"}],
                 "actions":[{"id":"record","displayName":"Record","kind":"command","target":"request"}]}
                """);
    }

    @Test
    void incompleteRequirementsDoNotRequireRuntimeConfigurationOrRelationshipCardinality() {
        JSONObject model = model();
        JSONObject action = model.getJSONArray("actions").getJSONObject(0);
        action.put("security", new JSONObject());
        action.put("audit", new JSONObject());
        action.put("idempotency", new JSONObject());
        model.put("links", JSONArray.of(JSONObject.of("id", "related", "displayName", "Related",
                "from", "request", "to", "request")));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).isEmpty());
        action.put("implementation", JSONObject.of("kind", "dde-api"));
        List<OntologyDiagnostic> diagnostics = new DefinitionSchemaValidator().validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("ONT-IMPL-407", diagnostics.get(0).getCode());
        Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
    }

    @Test
    void optionalTechnicalContainersStillRequireObjectsWhileTheirDraftContentsAreNonblocking() {
        for (String field : List.of("implementation", "security", "audit", "idempotency")) {
            JSONObject model = model();
            JSONObject action = model.getJSONArray("actions").getJSONObject(0);
            for (Object malformed : List.of("unfinished", new JSONArray(), 12)) {
                action.put(field, malformed);
                Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).stream().anyMatch(d ->
                        "ONT-SCH-101".equals(d.getCode()) && "error".equals(d.getSeverity())
                                && ("$.actions[0]." + field).equals(d.getPath())), field);
            }
            action.put(field, JSONObject.of("futureMetadata", JSONObject.of("pending", true)));
            List<OntologyDiagnostic> diagnostics = new DefinitionSchemaValidator().validate(model);
            Assertions.assertEquals(1, diagnostics.size());
            Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
            Assertions.assertEquals("ONT-IMPL-407", diagnostics.get(0).getCode());
        }
    }

    @Test
    void unknownTrackingCannotResolveNestedNativeIdentifiersOrBecomeVerifiedDependencies() {
        JSONObject model = model();
        JSONObject implementation = JSONObject.of("kind", "gateway-node", "gatewayFileId", "file",
                "nodeId", "node_record", "optApiId", "foreign-api", "functionRef", "absent-function",
                "metadata", JSONObject.of("docId", "foreign-doc"));
        model.getJSONArray("actions").getJSONObject(0).put("implementation", implementation);
        String before = model.toJSONString();
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        OptApiInfoDao apis = Mockito.mock(OptApiInfoDao.class);
        OntologySourceScope scope = new OntologySourceScope();
        ReflectionTestUtils.setField(scope, "documents", documents);
        ReflectionTestUtils.setField(scope, "apis", apis);
        ReflectionTestUtils.setField(scope, "access", Mockito.mock(OntologyAccess.class));
        Assertions.assertTrue(scope.validate(model).isEmpty());
        Mockito.verify(apis, Mockito.never()).getObjectById(Mockito.anyString());
        Mockito.verify(documents, Mockito.never()).getDocumentById(Mockito.anyString());
        Assertions.assertTrue(new ReferenceValidator().validate(model).isEmpty());
        List<OntologyDependency> rows = new ArrayList<>();
        ReflectionTestUtils.invokeMethod(new OntologyManagerImpl(), "buildActionDependencies", "model", 1, model, rows);
        Assertions.assertTrue(rows.stream().noneMatch(row -> "implementation".equals(row.getDependencyKind())));
        Assertions.assertFalse(OntologyJsonSchema.hasCanonicalActionBinding(implementation));
        Assertions.assertEquals(before, model.toJSONString());
    }

    @Test
    void nodeTrackingChecksPublishedNodeAndSkipsWholeApiInputReconciliation() {
        JSONObject model = model();
        JSONObject action = model.getJSONArray("actions").getJSONObject(0);
        action.put("implementation", JSONObject.of("kind", "dde-api", "optApiId", "api", "nodeId", "record"));
        Assertions.assertTrue(OntologyJsonSchema.validate(model).isEmpty());
        DdeOntologyBindingAdapter adapter = Mockito.mock(DdeOntologyBindingAdapter.class);
        Mockito.when(adapter.isImplementationAvailable("api")).thenReturn(true);
        Mockito.when(adapter.isNodeAvailable("api", "record")).thenReturn(true);
        ImplementationValidator validator = new ImplementationValidator();
        ReflectionTestUtils.setField(validator, "ddeOntologyBindingAdapter", adapter);
        Assertions.assertTrue(validator.validate(model).isEmpty());
        Mockito.verify(adapter).isNodeAvailable("api", "record");
        Mockito.verify(adapter, Mockito.never()).getApiContract(Mockito.anyString());
        Mockito.when(adapter.isNodeAvailable("api", "record")).thenReturn(false);
        List<OntologyDiagnostic> diagnostics = validator.validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("ONT-IMPL-408", diagnostics.get(0).getCode());
        Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
        List<OntologyDependency> rows = new ArrayList<>();
        ReflectionTestUtils.invokeMethod(new OntologyManagerImpl(), "buildActionDependencies", "model", 1, model, rows);
        Assertions.assertTrue(rows.stream().anyMatch(row -> "dde-api".equals(row.getToType())
                && "api".equals(row.getToId())));
        Assertions.assertEquals("record", action.getJSONObject("implementation").getString("nodeId"));
    }

    @Test
    void knownBindingWithDescriptiveMetadataRetainsCanonicalReferenceWithoutVerifyingMetadata() {
        JSONObject model = model();
        JSONObject implementation = JSONObject.of("kind", "dde-api", "optApiId", "api", "nodeId", "record",
                "note", "Pending design explanation", "metadata", JSONObject.of("flowCode", "unverified"));
        model.getJSONArray("actions").getJSONObject(0).put("implementation", implementation);
        String before = model.toJSONString();
        List<OntologyDiagnostic> diagnostics = OntologyJsonSchema.validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("ONT-IMPL-407", diagnostics.get(0).getCode());
        Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
        Assertions.assertTrue(OntologyJsonSchema.hasCanonicalActionBinding(implementation));
        List<OntologyDependency> rows = new ArrayList<>();
        ReflectionTestUtils.invokeMethod(new OntologyManagerImpl(), "buildActionDependencies", "model", 1, model, rows);
        Assertions.assertTrue(rows.stream().anyMatch(row -> "dde-api".equals(row.getToType())
                && "api".equals(row.getToId())));
        Assertions.assertEquals(1, rows.stream().filter(row -> "implementation".equals(row.getDependencyKind())).count());
        Assertions.assertTrue(rows.stream().noneMatch(row -> "workflow".equals(row.getToType())));
        Assertions.assertEquals(before, model.toJSONString());
    }

    @Test
    void nodeLookupUsesActualPublishedGraphWithoutTreatingMissingOrDisabledApisAsAvailable() {
        OptApiInfoDao apis = Mockito.mock(OptApiInfoDao.class);
        DdeOntologyBindingAdapter adapter = new DdeOntologyBindingAdapter();
        ReflectionTestUtils.setField(adapter, "optApiInfoDao", apis);
        OptApiInfo api = new OptApiInfo();
        api.setPublishTime(new Date());
        api.setDataOptDescJson(JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "record"), "unfinished")));
        Mockito.when(apis.getObjectById("api")).thenReturn(api);
        Assertions.assertTrue(adapter.isNodeAvailable("api", "record"));
        Assertions.assertFalse(adapter.isNodeAvailable("api", "absent"));
        Assertions.assertFalse(adapter.isNodeAvailable("missing", "record"));
        api.setOptStatus("F");
        Assertions.assertFalse(adapter.isNodeAvailable("api", "record"));
        api.setOptStatus("N");
        api.setPublishTime(null);
        Assertions.assertFalse(adapter.isNodeAvailable("api", "record"));
    }

    @Test
    void preservingUnknownMetadataDoesNotPermitEmbeddedCredentialLiterals() {
        JSONObject model = model();
        model.getJSONArray("actions").getJSONObject(0).put("implementation", JSONObject.of(
                "kind", "pending", "note", "token = 'sensitive-value'"));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).stream().anyMatch(d ->
                "ONT-SEC-501".equals(d.getCode()) && "error".equals(d.getSeverity())));
    }

    @Test
    void trackingWarningsDoNotSuppressIndependentDriftOrPermitDereferencingInvalidFieldTypes() {
        JSONObject model = model();
        JSONObject action = model.getJSONArray("actions").getJSONObject(0);
        action.put("implementation", JSONObject.of("kind", "dde-api", "optApiId", 17, "version", "old"));
        JSONObject valid = JSONObject.parseObject(action.toJSONString());
        valid.put("id", "other");
        valid.put("implementation", JSONObject.of("kind", "dde-api", "optApiId", "api", "version", "old",
                "note", "Pending description"));
        model.getJSONArray("actions").add(valid);
        String before = model.toJSONString();
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        Mockito.when(store.getDraftDocuments("app", "module")).thenReturn(Map.of("", model));
        DdeOntologyBindingAdapter adapter = Mockito.mock(DdeOntologyBindingAdapter.class);
        Mockito.when(adapter.getApiPublishTimeText("api")).thenReturn("current");
        OntologyDriftDetector drift = new OntologyDriftDetector();
        ReflectionTestUtils.setField(drift, "draftStore", store);
        ReflectionTestUtils.setField(drift, "access", Mockito.mock(OntologyAccess.class));
        ReflectionTestUtils.setField(drift, "sourceScope", Mockito.mock(OntologySourceScope.class));
        ReflectionTestUtils.setField(drift, "documentManager", Mockito.mock(ApplicationDocumentManager.class));
        ReflectionTestUtils.setField(drift, "ddeAdapter", adapter);
        List<OntologyDiagnostic> diagnostics = drift.detect("app", "module");
        Assertions.assertEquals(2, diagnostics.stream().filter(d -> "ONT-IMPL-407".equals(d.getCode())).count());
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-BIND-111".equals(d.getCode())));
        Mockito.verify(adapter).getApiPublishTimeText("api");
        Mockito.verify(adapter, Mockito.never()).getApiPublishTimeText("17");
        Assertions.assertEquals(before, model.toJSONString());
    }
}
