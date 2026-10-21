package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import net.locode.platform.ontology.validation.DefinitionSchemaValidator;
import net.locode.platform.ontology.validation.ReferenceValidator;
import net.locode.platform.ontology.validation.SemanticGraphValidator;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

class OntologyValidationReportServiceTest {
    @Test
    void currentOverlayReplacesItsSavedDocumentAndKeepsSavedPeersWithoutMutation() {
        Fixture fixture = new Fixture();
        JSONObject overlay = fixture.group();
        overlay.getJSONArray("objects").getJSONObject(0).put("id", "edited");
        overlay.getJSONArray("objects").getJSONObject(0).put("displayName", "Edited unsaved object");
        String overlayBefore = overlay.toJSONString();
        List<String> savedBefore = fixture.rows.get().stream().map(ApplicationDocument::getDocContent).toList();
        String snapshotBefore = fixture.snapshot.toJSONString();
        String revisionsBefore = fixture.revisions.toJSONString();
        AtomicReference<JSONObject> inspected = new AtomicReference<>();
        fixture.checker = definition -> {
            inspected.set(JSONObject.parseObject(definition.toJSONString()));
            return List.of(new OntologyDiagnostic("warning", "ONT-IMPL-401", "objects.edited.properties.id",
                    "Implementation changed", "test"));
        };
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-sales", "content", overlay, "expectedGeneration", "generation-A"));
        JSONArray objects = inspected.get().getJSONArray("objects");
        Assertions.assertEquals(List.of("base", "edited"), objects.stream()
                .map(value -> ((JSONObject) value).getString("id")).toList());
        Assertions.assertEquals(2, objects.size());
        OntologyDiagnostic diagnostic = diagnostics(report).get(0);
        Assertions.assertEquals("workspace-sales", diagnostic.getFileId());
        Assertions.assertEquals("objects[0].properties.id", diagnostic.getLocalPath());
        Assertions.assertEquals(savedBefore, fixture.rows.get().stream().map(ApplicationDocument::getDocContent).toList());
        Assertions.assertEquals(overlayBefore, overlay.toJSONString());
        Assertions.assertEquals(snapshotBefore, fixture.snapshot.toJSONString());
        Assertions.assertEquals(revisionsBefore, fixture.revisions.toJSONString());
        fixture.assertReadOnly();
    }

    @Test
    void savedOnlyAndEditorChecksShareOneReportContractAndStableActualInputHash() {
        Fixture fixture = new Fixture();
        JSONObject report = fixture.service.validate("app", "module", null);
        Assertions.assertEquals(OntologyValidationReportService.RULES_VERSION, report.getString("rulesVersion"));
        Assertions.assertTrue(report.getString("inputHash").matches("[0-9a-f]{64}"));
        Assertions.assertEquals("generation-A", report.getString("generation"));
        Assertions.assertEquals(fixture.revisions, report.getJSONObject("draftRevisions"));
        Assertions.assertEquals(List.of("base", "saved"), report.getJSONObject("definition").getJSONArray("objects")
                .stream().map(value -> ((JSONObject) value).getString("id")).toList());
        Assertions.assertEquals(2, report.getJSONArray("sources").size());
        Assertions.assertTrue(diagnostics(report).isEmpty());
        fixture.rows.set(List.of(fixture.rows.get().get(1), fixture.rows.get().get(0)));
        JSONObject reordered = fixture.service.validate("app", "module", null);
        Assertions.assertEquals(report.getString("inputHash"), reordered.getString("inputHash"));
        JSONObject edited = fixture.group();
        edited.put("displayName", "new unsaved description");
        JSONObject overlay = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-sales", "content", edited));
        Assertions.assertNotEquals(report.getString("inputHash"), overlay.getString("inputHash"));
        Assertions.assertEquals(report.keySet(), overlay.keySet());
        fixture.assertReadOnly();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{", "null", "[]", "\"not an object\""})
    void invalidCurrentJsonNeverFallsBackToTheValidSavedDocument(String invalidSource) {
        Fixture fixture = new Fixture();
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-sales", "content", invalidSource));
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && "error".equals(d.getSeverity()) && "workspace-sales".equals(d.getFileId())
                && "$".equals(d.getLocalPath())));
        Assertions.assertFalse(report.getJSONObject("definition").getJSONArray("objects").stream()
                .anyMatch(value -> "saved".equals(((JSONObject) value).getString("id"))));
        fixture.assertReadOnly();
    }

    @ParameterizedTest
    @ValueSource(strings = {"generation", "revision", "draft-revisions"})
    void observedChangesDuringCheckingRejectTheWholeReport(String changedField) {
        Fixture fixture = new Fixture();
        if ("draft-revisions".equals(changedField)) {
            Mockito.when(fixture.drafts.getRevisions("app", "module"))
                    .thenReturn(JSONObject.of("", 1, "sales", 2), JSONObject.of("", 1, "sales", 3));
        } else {
            JSONObject changed = JSONObject.parseObject(fixture.snapshot.toJSONString());
            changed.put(changedField, "changed");
            Mockito.when(fixture.workspace.getSnapshot("app"))
                    .thenReturn(JSONObject.parseObject(fixture.snapshot.toJSONString()), changed);
        }
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.service.validate("app", "module", null));
        fixture.assertReadOnly();
    }

    @Test
    void staleExpectedGenerationAndUnregisteredOrForeignFileIdsAreRejected() {
        Fixture fixture = new Fixture();
        Assertions.assertThrows(ObjectException.class, () -> fixture.service.validate("app", "module",
                JSONObject.of("expectedGeneration", "earlier-generation")));
        for (String fileId : List.of("remote-sales", "unknown-file", "foreign-file")) {
            Assertions.assertThrows(ObjectException.class, () -> fixture.service.validate("app", "module",
                    JSONObject.of("fileId", fileId, "content", fixture.group())));
        }
        Assertions.assertThrows(ObjectException.class, () -> fixture.service.validate("app", "module",
                JSONObject.of("content", fixture.group())));
        fixture.snapshot.getJSONObject("fileTree").getJSONArray("nodes").remove(1);
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.service.validate("app", "module", null));
        fixture.assertReadOnly();
    }

    @Test
    void foreignOverlayScopeAndChangedGroupOrOntologyIdentityAreRejected() {
        Fixture fixture = new Fixture();
        JSONObject foreign = fixture.group();
        foreign.put("scope", JSONObject.of("applicationId", "other-app", "moduleId", "module", "topUnit", "tenant"));
        Assertions.assertThrows(ObjectException.class, () -> fixture.service.validate("app", "module",
                JSONObject.of("fileId", "workspace-sales", "content", foreign)));
        JSONObject changedGroup = fixture.group();
        changedGroup.put("x-ontology-group", "different-group");
        Assertions.assertThrows(ObjectException.class, () -> fixture.service.validate("app", "module",
                JSONObject.of("fileId", "workspace-sales", "content", changedGroup)));
        JSONObject changedIdentity = fixture.root();
        changedIdentity.put("ontologyId", "different-ontology");
        Assertions.assertThrows(ObjectException.class, () -> fixture.service.validate("app", "module",
                JSONObject.of("fileId", "workspace-root", "content", changedIdentity)));
        fixture.assertReadOnly();
    }

    @Test
    void crossGroupDuplicateIdsKeepExactLocalIndexAndBothSourceFiles() {
        Fixture fixture = new Fixture();
        JSONObject duplicate = fixture.group();
        duplicate.getJSONArray("objects").getJSONObject(0).put("id", "base");
        fixture.checker = definition -> new SemanticGraphValidator().validate(definition);
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-sales", "content", duplicate));
        OntologyDiagnostic duplicateIssue = diagnostics(report).stream().filter(d -> "error".equals(d.getSeverity())
                && "ONT-SEM-001".equals(d.getCode())).findFirst().orElseThrow();
        Assertions.assertEquals("workspace-sales", duplicateIssue.getFileId());
        Assertions.assertEquals("objects[0].id", duplicateIssue.getLocalPath());
        Assertions.assertNotNull(duplicateIssue.getRelated());
        Assertions.assertEquals(List.of("workspace-root", "workspace-sales"), duplicateIssue.getRelated().stream()
                .map(value -> ((JSONObject) value).getString("id")).toList());
        fixture.assertReadOnly();
    }

    @Test
    void requirementProvenanceInGroupIsAttributedToTheGroupSource() {
        Fixture fixture = new Fixture();
        fixture.checker = definition -> List.of(new OntologyDiagnostic("warning", "ONT-BIND-120",
                "provenance.objects.saved.requirementRef", "Requirement changed", "test"));
        JSONObject report = fixture.service.validate("app", "module", null);
        OntologyDiagnostic diagnostic = diagnostics(report).get(0);
        Assertions.assertEquals("workspace-sales", diagnostic.getFileId());
        Assertions.assertEquals("provenance.objects.saved.requirementRef", diagnostic.getLocalPath());
        fixture.assertReadOnly();
    }

    @ParameterizedTest
    @ValueSource(strings = {"scope=[]", "scope=null", "scope=42", "ontologyId=42", "displayName=false", "$schema=42"})
    void ignoredGroupMetadataStillProducesItsOwnCanonicalSchemaDiagnostic(String invalidField) {
        Fixture fixture = new Fixture();
        JSONObject overlay = fixture.group();
        int separator = invalidField.indexOf('=');
        String field = invalidField.substring(0, separator);
        overlay.put(field, JSON.parse(invalidField.substring(separator + 1)));
        String before = overlay.toJSONString();
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-sales", "content", overlay));
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && "workspace-sales".equals(d.getFileId()) && ("$." + field).equals(d.getLocalPath())));
        Assertions.assertEquals(before, overlay.toJSONString());
        fixture.assertReadOnly();
    }

    @ParameterizedTest
    @ValueSource(strings = {"workspace-root", "workspace-sales"})
    void rawExplicitNullMetadataIsDiagnosedForItsOriginalSourceAndChangesTheInputHash(String fileId) {
        Fixture fixture = new Fixture();
        JSONObject overlay = "workspace-root".equals(fileId) ? fixture.root() : fixture.group();
        overlay.put("scope", null);
        JSONObject withNull = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", fileId, "content", overlay.toJSONString(JSONWriter.Feature.WriteNulls)));
        Assertions.assertTrue(diagnostics(withNull).stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && fileId.equals(d.getFileId()) && "$.scope".equals(d.getLocalPath())));
        overlay.remove("scope");
        JSONObject absent = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", fileId, "content", overlay.toJSONString(JSONWriter.Feature.WriteNulls)));
        Assertions.assertNotEquals(withNull.getString("inputHash"), absent.getString("inputHash"));
        fixture.assertReadOnly();
    }

    @Test
    void malformedGroupCollectionCannotHideHealthyRootAndPeerDiagnosticsOrTheirOwners() {
        Fixture fixture = new Fixture();
        JSONObject peer = fixture.group();
        peer.put("x-ontology-group", "peer");
        peer.getJSONArray("objects").getJSONObject(0).put("id", "base");
        peer.put("actions", JSONArray.of(JSONObject.of("id", "submit", "displayName", "Submit",
                "kind", "command", "target", "absent")));
        fixture.rows.set(List.of(fixture.rows.get().get(0), fixture.rows.get().get(1), Fixture.row("remote-peer", peer)));
        fixture.snapshot.getJSONObject("fileTree").getJSONArray("nodes")
                .add(Fixture.node("workspace-peer", "remote-peer", "peer.ontology.json"));
        fixture.checker = OntologyValidationReportServiceTest::identityAndReferenceDiagnostics;
        JSONObject overlay = fixture.group();
        overlay.put("objects", "unfinished");
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-sales", "content", overlay));
        Assertions.assertEquals(2, report.getJSONObject("definition").getJSONArray("objects").size());
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && "workspace-sales".equals(d.getFileId()) && "$.objects".equals(d.getLocalPath())));
        OntologyDiagnostic duplicate = diagnostics(report).stream().filter(d -> "ONT-SEM-001".equals(d.getCode())).findFirst().orElseThrow();
        Assertions.assertEquals("workspace-peer", duplicate.getFileId());
        Assertions.assertEquals("objects[0].id", duplicate.getLocalPath());
        Assertions.assertEquals(List.of("workspace-root", "workspace-peer"), duplicate.getRelated().stream()
                .map(value -> ((JSONObject) value).getString("id")).toList());
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-REF-202".equals(d.getCode())
                && "workspace-peer".equals(d.getFileId()) && "actions[0].target".equals(d.getLocalPath())));
        fixture.assertReadOnly();
    }

    @Test
    void malformedRootCollectionCannotHideHealthyGroupDiagnostics() {
        Fixture fixture = new Fixture();
        JSONObject group = fixture.group();
        group.getJSONArray("objects").add(JSONObject.parseObject(group.getJSONArray("objects").getJSONObject(0).toJSONString()));
        group.put("actions", JSONArray.of(JSONObject.of("id", "submit", "displayName", "Submit",
                "kind", "command", "target", "absent")));
        fixture.rows.set(List.of(fixture.rows.get().get(0), Fixture.row("remote-sales", group)));
        fixture.checker = OntologyValidationReportServiceTest::identityAndReferenceDiagnostics;
        JSONObject root = fixture.root();
        root.put("objects", "unfinished");
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-root", "content", root));
        Assertions.assertEquals(2, report.getJSONObject("definition").getJSONArray("objects").size());
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && "workspace-root".equals(d.getFileId()) && "$.objects".equals(d.getLocalPath())));
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-SEM-001".equals(d.getCode())
                && "workspace-sales".equals(d.getFileId()) && "objects[1].id".equals(d.getLocalPath())));
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-REF-202".equals(d.getCode())
                && "workspace-sales".equals(d.getFileId()) && "actions[0].target".equals(d.getLocalPath())));
        fixture.assertReadOnly();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{", "null", "[]", "42"})
    void invalidRootSourceNeverUsesItsSavedBodyButStillChecksHealthyGroups(String invalidRoot) {
        Fixture fixture = new Fixture();
        JSONObject report = fixture.service.validate("app", "module", JSONObject.of(
                "fileId", "workspace-root", "content", invalidRoot));
        Assertions.assertTrue(diagnostics(report).stream().anyMatch(d -> "ONT-SCH-101".equals(d.getCode())
                && "workspace-root".equals(d.getFileId()) && "$".equals(d.getLocalPath())));
        Assertions.assertEquals(List.of("saved"), report.getJSONObject("definition").getJSONArray("objects").stream()
                .map(value -> ((JSONObject) value).getString("id")).toList());
        fixture.assertReadOnly();
    }

    private static List<OntologyDiagnostic> identityAndReferenceDiagnostics(JSONObject definition) {
        List<OntologyDiagnostic> result = new ArrayList<>(new SemanticGraphValidator().validate(definition));
        result.addAll(new ReferenceValidator().validate(definition));
        return result;
    }

    @SuppressWarnings("unchecked")
    private static List<OntologyDiagnostic> diagnostics(JSONObject report) {
        return (List<OntologyDiagnostic>) report.get("diagnostics");
    }

    private static class Fixture {
        final OntologyValidationReportService service = new OntologyValidationReportService();
        final OntologyAccess access = Mockito.mock(OntologyAccess.class);
        final OntologyDocumentStore documents = Mockito.mock(OntologyDocumentStore.class);
        final OntologyDraftStore drafts = Mockito.mock(OntologyDraftStore.class);
        final WorkspaceSyncManager workspace = Mockito.mock(WorkspaceSyncManager.class);
        final OntologyValidationService validation = Mockito.mock(OntologyValidationService.class);
        final JSONObject revisions = JSONObject.of("", 1, "sales", 2);
        final JSONObject snapshot = JSONObject.of("generation", "generation-A", "revision", "ws-r1", "fileTree", JSONObject.of(
                "nodes", JSONArray.of(node("workspace-root", "remote-root", "root.ontology.json"),
                        node("workspace-sales", "remote-sales", "sales.ontology.json"))));
        final AtomicReference<List<ApplicationDocument>> rows = new AtomicReference<>();
        Function<JSONObject, List<OntologyDiagnostic>> checker = definition -> new ArrayList<>();

        Fixture() {
            ApplicationInfo app = new ApplicationInfo();
            app.setApplicationId("app");
            app.setTopUnit("tenant");
            Mockito.when(access.requireModule("app", "module")).thenReturn(app);
            Mockito.doAnswer(call -> {
                JSONObject scope = ((JSONObject) call.getArgument(0)).getJSONObject("scope");
                if (!"app".equals(scope.getString("applicationId")) || !"module".equals(scope.getString("moduleId"))
                        || !"tenant".equals(scope.getString("topUnit"))) throw OntologyAccess.denied();
                return null;
            }).when(access).requireScope(Mockito.any(), Mockito.eq(app), Mockito.eq("module"));
            rows.set(List.of(row("remote-root", root()), row("remote-sales", group())));
            Mockito.when(documents.scopedDocuments("app", "module", OntologyDraftStore.DOC_TYPE))
                    .thenAnswer(call -> rows.get());
            Mockito.when(drafts.getRevisions("app", "module"))
                    .thenAnswer(call -> JSONObject.parseObject(revisions.toJSONString()));
            Mockito.when(workspace.getSnapshot("app"))
                    .thenAnswer(call -> JSONObject.parseObject(snapshot.toJSONString()));
            Mockito.when(validation.validateDocuments(Mockito.anyMap()))
                    .thenAnswer(call -> {
                        Map<String, JSONObject> input = call.getArgument(0);
                        List<OntologyDiagnostic> result = new ArrayList<>(new DefinitionSchemaValidator().validateSources(input));
                        result.addAll(checker.apply(OntologyDraftStore.mergeDocuments(input)));
                        return result;
                    });
            for (Map.Entry<String, Object> dependency : Map.<String, Object>of("access", access, "documents", documents,
                    "drafts", drafts, "workspace", workspace, "validation", validation).entrySet())
                ReflectionTestUtils.setField(service, dependency.getKey(), dependency.getValue());
        }

        JSONObject root() {
            return JSONObject.of("$schema", "locode.business-ontology/v1", "ontologyId", "model", "displayName", "Model",
                    "scope", JSONObject.of("applicationId", "app", "moduleId", "module", "topUnit", "tenant"),
                    "version", JSONObject.of("number", 1, "baseVersion", 0, "state", "draft"),
                    "objects", JSONArray.of(object("base")));
        }

        JSONObject group() {
            return JSONObject.of("x-ontology-group", "sales", "version", JSONObject.of("number", 2),
                    "objects", JSONArray.of(object("saved")), "provenance", JSONObject.of("objects", JSONObject.of("saved",
                            JSONObject.of("source", "llm-inferred", "status", "inferred", "requirementRef", JSONObject.of("docId", "requirements")))));
        }

        private static JSONObject object(String id) {
            return JSONObject.of("id", id, "displayName", id, "properties", JSONArray.of(JSONObject.of("id", "id", "displayName", "ID", "type", "string")));
        }

        private static JSONObject node(String id, String remoteId, String name) {
            return JSONObject.of("id", id, "remoteId", remoteId, "fileType", "ontology", "name", name);
        }

        private static ApplicationDocument row(String id, JSONObject definition) {
            ApplicationDocument row = new ApplicationDocument();
            row.setDocId(id);
            row.setApplicationId("app");
            row.setModuleId("module");
            row.setDocType(ApplicationDocument.DOC_TYPE_ONTOLOGY);
            row.setDocContent(definition.toJSONString());
            return row;
        }

        void assertReadOnly() {
            Mockito.verify(drafts, Mockito.never()).saveLockedDraft(Mockito.any(), Mockito.any(), Mockito.any());
            Mockito.verify(drafts, Mockito.never()).lockDraft(Mockito.any(), Mockito.any(), Mockito.any());
            Mockito.verify(documents, Mockito.never()).updateLockedDocument(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
            Mockito.verify(documents, Mockito.never()).lockDocument(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
            Mockito.verify(workspace, Mockito.never()).commit(Mockito.any(), Mockito.any(), Mockito.any());
            Mockito.verify(workspace, Mockito.never()).commitArtifact(Mockito.any(), Mockito.any(), Mockito.any());
            Mockito.verify(workspace, Mockito.never()).commitArchive(Mockito.any(), Mockito.any(), Mockito.any());
        }
    }
}
