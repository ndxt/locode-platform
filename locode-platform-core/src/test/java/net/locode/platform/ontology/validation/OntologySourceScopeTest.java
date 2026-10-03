package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.stream.Stream;

class OntologySourceScopeTest {
    @Test
    void reusesLookupsWithinOneValidationButKeepsEveryDiagnosticAndRechecksNextTime() {
        OntologySourceScope validator = new OntologySourceScope();
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        OptApiInfoDao apis = Mockito.mock(OptApiInfoDao.class);
        ReflectionTestUtils.setField(validator, "documents", documents);
        ReflectionTestUtils.setField(validator, "apis", apis);
        ReflectionTestUtils.setField(validator, "access", Mockito.mock(OntologyAccess.class));
        JSONObject definition = JSONObject.of("scope", JSONObject.of("applicationId", "app", "moduleId", "module"),
                "items", JSONArray.of(JSONObject.of("optApiId", "api"), JSONObject.of("startApiId", "api")));
        var diagnostics = validator.validate(definition);
        Assertions.assertEquals(2, diagnostics.size());
        Assertions.assertNotEquals(diagnostics.get(0).getPath(), diagnostics.get(1).getPath());
        Mockito.verify(apis, Mockito.times(1)).getObjectById("api");
        validator.validate(definition);
        Mockito.verify(apis, Mockito.times(2)).getObjectById("api");
    }

    @ParameterizedTest
    @MethodSource("documentScopes")
    void onlyApplicationRequirementsExtendTheExistingModuleBoundary(
            String applicationId, String moduleId, String docType, boolean allowed) {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        Mockito.when(documents.getDocumentById("requirement"))
                .thenReturn(document(applicationId, moduleId, docType));
        OntologySourceScope validator = validator(documents, Mockito.mock(OntologyAccess.class));
        List<OntologyDiagnostic> diagnostics = validator.validate(definition());
        Assertions.assertEquals(allowed ? 0 : 1, diagnostics.size());
        if (!allowed) {
            Assertions.assertEquals("ONT-SEC-502", diagnostics.get(0).getCode());
            Assertions.assertEquals("error", diagnostics.get(0).getSeverity());
            Assertions.assertEquals("$.provenance.objects.request.requirementRef.docId",
                    diagnostics.get(0).getPath());
        }
    }

    private static Stream<Arguments> documentScopes() {
        return Stream.of(
                Arguments.of("app", null, ApplicationDocument.DOC_TYPE_REQUIREMENT, true),
                Arguments.of("app", "module", ApplicationDocument.DOC_TYPE_REQUIREMENT, true),
                Arguments.of("app", "module", ApplicationDocument.DOC_TYPE_DEVELOP_PLAN, true),
                Arguments.of("app", "other-module", ApplicationDocument.DOC_TYPE_REQUIREMENT, false),
                Arguments.of("other-app", null, ApplicationDocument.DOC_TYPE_REQUIREMENT, false),
                Arguments.of("other-app", "module", ApplicationDocument.DOC_TYPE_REQUIREMENT, false),
                Arguments.of("app", "", ApplicationDocument.DOC_TYPE_REQUIREMENT, false),
                Arguments.of("app", " ", ApplicationDocument.DOC_TYPE_REQUIREMENT, false),
                Arguments.of("app", null, ApplicationDocument.DOC_TYPE_DEVELOP_PLAN, false),
                Arguments.of("app", null, ApplicationDocument.DOC_TYPE_TABLE_DESIGN, false),
                Arguments.of("app", null, ApplicationDocument.DOC_TYPE_ONTOLOGY, false),
                Arguments.of("app", null, null, false));
    }

    @Test
    void missingDocumentsRemainForDriftDiagnosticsRatherThanBecomingScopeErrors() {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        Assertions.assertTrue(validator(documents, Mockito.mock(OntologyAccess.class))
                .validate(definition()).isEmpty());
    }

    @Test
    void authorizationAndDefinitionScopeAreCheckedBeforeSourceLookups() {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologySourceScope validator = validator(documents, access);
        Mockito.when(access.requireModule("app", "module")).thenThrow(OntologyAccess.denied());
        Assertions.assertThrows(ObjectException.class, () -> validator.validate(definition()));
        Mockito.verifyNoInteractions(documents);

        Mockito.reset(access);
        JSONObject definition = definition();
        Mockito.doThrow(OntologyAccess.denied()).when(access).requireScope(definition, null, "module");
        Assertions.assertThrows(ObjectException.class, () -> validator.validate(definition));
        Mockito.verifyNoInteractions(documents);
    }

    @Test
    void repeatedRequirementReferencesKeepEachErrorAndRecheckOwnershipNextTime() {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        ApplicationDocument source = document("other-app", null, ApplicationDocument.DOC_TYPE_REQUIREMENT);
        Mockito.when(documents.getDocumentById("requirement")).thenReturn(source);
        OntologySourceScope validator = validator(documents, Mockito.mock(OntologyAccess.class));
        JSONObject definition = definition();
        definition.getJSONObject("provenance").put("properties", JSONObject.of("request.id",
                JSONObject.parseObject(definition.getJSONObject("provenance").getJSONObject("objects")
                        .getJSONObject("request").toJSONString())));
        List<OntologyDiagnostic> diagnostics = validator.validate(definition);
        Assertions.assertEquals(2, diagnostics.size());
        Assertions.assertNotEquals(diagnostics.get(0).getPath(), diagnostics.get(1).getPath());
        Mockito.verify(documents, Mockito.times(1)).getDocumentById("requirement");
        source.setApplicationId("app");
        Assertions.assertTrue(validator.validate(definition).isEmpty());
        Mockito.verify(documents, Mockito.times(2)).getDocumentById("requirement");
    }

    @Test
    void validApplicationRequirementStillReportsInferredAndUnimplementedElementsWithoutApproval() {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        Mockito.when(documents.getDocumentById("requirement"))
                .thenReturn(document("app", null, ApplicationDocument.DOC_TYPE_REQUIREMENT));
        OntologyValidationService validation = new OntologyValidationService();
        ReflectionTestUtils.setField(validation, "sourceScope",
                validator(documents, Mockito.mock(OntologyAccess.class)));
        ReflectionTestUtils.setField(validation, "definitionSchemaValidator", new DefinitionSchemaValidator());
        ReflectionTestUtils.setField(validation, "referenceValidator", new ReferenceValidator());
        ReflectionTestUtils.setField(validation, "semanticGraphValidator", new SemanticGraphValidator());
        ReflectionTestUtils.setField(validation, "crossArtifactValidator", new CrossArtifactValidator());
        ReflectionTestUtils.setField(validation, "implementationValidator", new ImplementationValidator());
        ReflectionTestUtils.setField(validation, "policyValidator", new PolicyValidator());
        JSONObject definition = definition();
        String before = definition.toJSONString();
        List<OntologyDiagnostic> diagnostics = validation.validate(definition);
        Assertions.assertFalse(diagnostics.stream().anyMatch(d -> "error".equals(d.getSeverity())),
                diagnostics.toString());
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-REF-203".equals(d.getCode())
                && "warning".equals(d.getSeverity())));
        Assertions.assertTrue(diagnostics.stream().anyMatch(d -> "ONT-IMPL-407".equals(d.getCode())));
        Assertions.assertEquals(before, definition.toJSONString());
        Assertions.assertThrows(ObjectException.class,
                () -> OntologyDesignReview.requireApproved(definition, JSONObject.of("", 1)));
    }

    @ParameterizedTest
    @MethodSource("requirementDriftCases")
    void applicationRequirementScopeDoesNotHideMissingSectionsOrChangedHashes(
            boolean sourceExists, String markdown, String sectionId, String expectedCode, String severity) {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        if (sourceExists) {
            Mockito.when(documents.getDocumentById("requirement"))
                    .thenReturn(document("app", null, ApplicationDocument.DOC_TYPE_REQUIREMENT));
        }
        Mockito.when(documents.getDocumentContent("requirement")).thenReturn(markdown);
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        JSONObject definition = definition();
        definition.getJSONObject("provenance").getJSONObject("objects").getJSONObject("request")
                .getJSONObject("requirementRef").put("sectionId", sectionId);
        Mockito.when(store.getMergedDraft("app", "module")).thenReturn(definition);
        OntologyDriftDetector drift = new OntologyDriftDetector();
        ReflectionTestUtils.setField(drift, "access", access);
        ReflectionTestUtils.setField(drift, "sourceScope", validator(documents, access));
        ReflectionTestUtils.setField(drift, "draftStore", store);
        ReflectionTestUtils.setField(drift, "documentManager", documents);
        String before = definition.toJSONString();
        List<OntologyDiagnostic> diagnostics = drift.detect("app", "module");
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals(expectedCode, diagnostics.get(0).getCode());
        Assertions.assertEquals(severity, diagnostics.get(0).getSeverity());
        Assertions.assertEquals(before, definition.toJSONString());
    }

    private static Stream<Arguments> requirementDriftCases() {
        return Stream.of(
                Arguments.of(true, "## Requirement\nCurrent source.\n", "Requirement", "ONT-BIND-120", "info"),
                Arguments.of(true, "## Requirement\nCurrent source.\n", "Missing", "ONT-BIND-121", "warning"),
                Arguments.of(false, null, "Requirement", "ONT-BIND-121", "warning"));
    }

    private OntologySourceScope validator(ApplicationDocumentManager documents, OntologyAccess access) {
        OntologySourceScope validator = new OntologySourceScope();
        ReflectionTestUtils.setField(validator, "documents", documents);
        ReflectionTestUtils.setField(validator, "access", access);
        return validator;
    }

    private ApplicationDocument document(String applicationId, String moduleId, String docType) {
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId(applicationId);
        document.setModuleId(moduleId);
        document.setDocType(docType);
        return document;
    }

    private JSONObject definition() {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"scope_test","displayName":"Scope test",
                 "scope":{"topUnit":"tenant","applicationId":"app","moduleId":"module"},
                 "version":{"number":1,"baseVersion":0,"state":"draft"},
                 "objects":[{"id":"request","displayName":"Request","key":{"properties":["id"]},
                  "properties":[{"id":"id","displayName":"ID","type":"string"}]}],
                 "actions":[{"id":"inspect","displayName":"Inspect","kind":"query","target":"request",
                  "security":{"risk":"read"}}],
                 "provenance":{"objects":{"request":{"source":"llm-inferred","status":"inferred",
                  "requirementRef":{"docId":"requirement","sectionId":"Requirement","hash":"old-hash"}}}}}
                """);
    }
}
