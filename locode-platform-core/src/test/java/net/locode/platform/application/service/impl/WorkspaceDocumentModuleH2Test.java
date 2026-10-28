package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.UUID;

/** Ordinary workspace documents use actual module ownership, DAO persistence and project transactions. */
class WorkspaceDocumentModuleH2Test {
    private ProjectWriteGateManagerH2Test.Environment environment;
    private ApplicationDocumentManager documents;

    @BeforeEach
    void setUp() {
        environment = new ProjectWriteGateManagerH2Test.Environment();
        environment.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
        ProjectWriteGateManagerH2Test.schema(environment.jdbc, ModuleInfo.class);
        environment.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE)"
            + " values('module-one','app','First','O'),('module-two','app','Second','O'),('foreign-module','other','Foreign','O')");
        WorkspaceSyncManagerImpl workspace = AopTestUtils.getTargetObject(environment.workspace);
        documents = (ApplicationDocumentManager) ReflectionTestUtils.getField(workspace, "applicationDocumentManager");
        ApplicationDocumentManagerImpl manager = AopTestUtils.getTargetObject(documents);
        ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
        ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications);
        ReflectionTestUtils.setField(manager, "projectWriteTargetResolver", resolver);
        ReflectionTestUtils.setField(manager, "projectWriteGate", environment.gate);
    }

    private ApplicationDocument draft(String id, String moduleId, String content) {
        ApplicationDocument draft = new ApplicationDocument();
        draft.setDocId(id);
        draft.setApplicationId("app");
        draft.setModuleId(moduleId);
        draft.setDocType("requirement");
        draft.setDocName("Reviewed requirement");
        draft.setDocContent(content);
        return draft;
    }

    private ApplicationDocument save(String action, ApplicationDocument draft) {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            return environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                ProjectWriteGateManager.WriteMode.CONTENT, () -> (ApplicationDocument) environment.workspace.commitArtifact(
                    "app", WorkspaceSyncOperation.document(action, draft, null), environment.user)));
        }
    }

    private String workspaceBody() {
        return environment.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_TYPE='workspace'", String.class);
    }

    private void assertManifestModule(String moduleId) {
        Assertions.assertEquals(moduleId, JSONObject.parseObject(workspaceBody()).getJSONObject("fileTree")
                .getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
    }

    private void assertAbsent(String id, String workspaceBefore) {
        Assertions.assertEquals(0, environment.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_ID=?", Integer.class, id));
        Assertions.assertEquals(workspaceBefore, workspaceBody());
        environment.assertCounters(3, 7);
    }

    private void assertUnchanged(ApplicationDocument original, String workspaceBefore) {
        ApplicationDocument persisted = documents.getDocumentById(original.getDocId());
        Assertions.assertEquals(original.getApplicationId(), persisted.getApplicationId());
        Assertions.assertEquals(original.getModuleId(), persisted.getModuleId());
        Assertions.assertEquals(original.getDocContent(), persisted.getDocContent());
        Assertions.assertEquals(original.getDocName(), persisted.getDocName());
        Assertions.assertEquals(workspaceBefore, workspaceBody());
        environment.assertCounters(4, 7);
    }

    @Test
    void createsAnOrdinaryDocumentWithTheExactCurrentApplicationModule() {
        String id = UUID.randomUUID().toString().replace("-", "");
        ApplicationDocument saved = save("create", draft(id, "module-one", "Initial content"));
        Assertions.assertEquals(id, saved.getDocId());
        Assertions.assertEquals("app", saved.getApplicationId());
        Assertions.assertEquals("module-one", saved.getModuleId());
        Assertions.assertEquals("author", saved.getCreator());
        Assertions.assertEquals("Initial content", documents.getDocumentContent(id));
        assertManifestModule("module-one");
        Assertions.assertEquals("1", JSONObject.parseObject(workspaceBody()).getJSONObject("workspaceSync").getString("revision"));
        environment.assertCounters(4, 7);
    }

    @Test
    void ordinaryDocumentsWithoutAModuleRemainUnboundOnCreateAndUpdate() {
        ApplicationDocument saved = save("create", draft(null, null, "Unbound content"));
        Assertions.assertNull(saved.getModuleId());
        assertManifestModule("");
        ApplicationDocument updated = save("update", draft(saved.getDocId(), null, "Updated unbound content"));
        Assertions.assertNull(updated.getModuleId());
        assertManifestModule("");
        Assertions.assertEquals(saved.getDocId(), updated.getDocId());
        Assertions.assertEquals("Updated unbound content", documents.getDocumentContent(saved.getDocId()));
        environment.assertCounters(5, 7);
    }

    @ParameterizedTest
    @ValueSource(strings = {"missing-module", "foreign-module"})
    void rejectsMissingOrForeignModuleBeforeCreatingADocumentOrWorkspaceReceipt(String moduleId) {
        String id = UUID.randomUUID().toString().replace("-", "");
        String before = workspaceBody();
        Assertions.assertThrows(ObjectException.class, () -> save("create", draft(id, moduleId, "Rejected content")));
        assertAbsent(id, before);
    }

    @Test
    void rejectsAForeignDeclaredApplicationBeforeWorkspaceCanOverwriteIt() {
        String id = UUID.randomUUID().toString().replace("-", "");
        String before = workspaceBody();
        ApplicationDocument forged = draft(id, "module-one", "Rejected content");
        forged.setApplicationId("other");
        Assertions.assertThrows(ObjectException.class, () -> save("create", forged));
        assertAbsent(id, before);
    }

    @Test
    void updatesPreserveTheRealModuleWhenOmittedOrExplicitlyUnchanged() {
        ApplicationDocument original = save("create", draft(null, "module-one", "Original content"));
        ApplicationDocument omitted = save("update", draft(original.getDocId(), null, "Updated content"));
        Assertions.assertEquals("module-one", omitted.getModuleId());
        assertManifestModule("module-one");
        ApplicationDocument unchanged = save("update", draft(original.getDocId(), "module-one", "Final content"));
        Assertions.assertEquals(original.getDocId(), unchanged.getDocId());
        Assertions.assertEquals("module-one", unchanged.getModuleId());
        assertManifestModule("module-one");
        Assertions.assertEquals(original.getCreator(), unchanged.getCreator());
        Assertions.assertEquals("Final content", documents.getDocumentContent(original.getDocId()));
        environment.assertCounters(6, 7);
    }

    @ParameterizedTest
    @ValueSource(strings = {"module-two", "foreign-module", ""})
    void updateCannotMoveOrClearAnExistingModule(String moduleId) {
        ApplicationDocument original = save("create", draft(null, "module-one", "Original content"));
        String before = workspaceBody();
        Assertions.assertThrows(ObjectException.class,
            () -> save("update", draft(original.getDocId(), moduleId, "Rejected content")));
        assertUnchanged(original, before);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void omittedModuleCannotBypassCurrentOwnershipOfThePersistedModule(boolean missing) {
        ApplicationDocument original = save("create", draft(null, "module-one", "Original content"));
        if (missing) environment.jdbc.update("delete from F_MODULE_INFO where MODULE_ID='module-one'");
        else environment.jdbc.update("update F_MODULE_INFO set APPLICATION_ID='other' where MODULE_ID='module-one'");
        String before = workspaceBody();
        Assertions.assertThrows(ObjectException.class,
            () -> save("update", draft(original.getDocId(), null, "Rejected content")));
        assertUnchanged(original, before);
    }

    @Test
    void foreignApplicationCannotBeHiddenWhenUpdatingAnExistingDocument() {
        ApplicationDocument original = save("create", draft(null, "module-one", "Original content"));
        String before = workspaceBody();
        ApplicationDocument patch = draft(original.getDocId(), null, "Rejected content");
        patch.setApplicationId("other");
        Assertions.assertThrows(ObjectException.class, () -> save("update", patch));
        assertUnchanged(original, before);
    }

    @Test
    void invalidModuleInALaterOperationRollsBackEarlierDocumentAndTheWholeWorkspaceCommit() {
        String firstId = UUID.randomUUID().toString().replace("-", "");
        String secondId = UUID.randomUUID().toString().replace("-", "");
        String before = workspaceBody();
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId(UUID.randomUUID().toString());
        command.setTransactionId(command.getOperationId());
        command.setClientId("module-scope-test");
        command.setBaseRevision("0");
        command.setExpectedGeneration("7");
        command.setOperations(List.of(operation(draft(firstId, "module-one", "Would have been saved")),
            operation(draft(secondId, "foreign-module", "Rejected content"))));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commit("app", command, environment.user));
        }
        assertAbsent(firstId, before);
        assertAbsent(secondId, before);
        Assertions.assertEquals("unknown", environment.workspace.getOperationReceipt("app", command.getOperationId()).getString("status"));
    }

    private WorkspaceSyncOperation operation(ApplicationDocument document) {
        WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("upsert", "md", document.getDocId(), document.getDocName(), document);
        operation.setNodeId(document.getDocId());
        operation.setNode(JSONObject.of("id", document.getDocId(), "remoteId", document.getDocId(), "type", "file",
            "fileType", "md", "docType", document.getDocType(), "name", document.getDocName() + document.getDocId(),
            "createdAt", 1, "updatedAt", 1));
        return operation;
    }
    @Test
    void shortAndBoundaryDocumentIdentitiesAreTrimmedAndStoredWithoutAFormatGate() {
        environment.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_ID varchar(32)");
        for (String supplied : List.of("short", "a".repeat(22), "Z".repeat(32), "  " + "Q".repeat(32) + "  ")) {
            String expected = supplied.trim();
            ApplicationDocument input = draft(supplied, "module-one", expected);
            input.setDocName("Identity " + expected);
            ApplicationDocument saved = save("create", input);
            Assertions.assertEquals(expected, saved.getDocId());
            Assertions.assertEquals(expected, documents.getDocumentContent(expected));
            Assertions.assertEquals(expected, environment.jdbc.queryForObject(
                    "select DOC_ID from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, expected));
            Assertions.assertTrue(JSONObject.parseObject(workspaceBody()).getJSONObject("fileTree")
                    .getJSONArray("nodes").stream().map(value -> (JSONObject) value)
                    .anyMatch(node -> expected.equals(node.getString("remoteId"))));
        }
    }

    @Test
    void anOverCapacityDocumentDoesNotChangeNativeRowsOrWorkspace() {
        String supplied = "  " + "x".repeat(33) + "  ";
        String before = workspaceBody();
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                () -> save("create", draft(supplied, "module-one", "Not stored")));
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, rejected.getExceptionCode());
        assertAbsent(supplied.trim(), before);
    }

    @Test
    void importedModuleProjectionPersistsAndCannotMoveTheDocumentToAForeignModule() {
        String id = UUID.randomUUID().toString().replace("-", "");
        save("create", draft(id, "module-one", "Before"));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION,
                    () -> documents.saveImportedDocument(draft(id, "module-two", "Imported"), "author")));
            Assertions.assertEquals("module-two", environment.jdbc.queryForObject("select MODULE_ID from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, id));
            String generation = environment.applications.getObjectById("app").getGeneration().toString();
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", generation, environment.user, ProjectWriteGateManager.WriteMode.VERSION,
                    () -> documents.saveImportedDocument(draft(id, "foreign-module", "Forbidden"), "author"))));
            Assertions.assertEquals("module-two", documents.getDocumentById(id).getModuleId()); Assertions.assertEquals("Imported", documents.getDocumentContent(id));
        }
    }

    @Test
    void importManifestPreviewRejectsARealSiblingCollisionWithoutChangingAnyRowsOrWorkspace() {
        String id = UUID.randomUUID().toString().replace("-", ""); save("create", draft(id, "module-one", "Before"));
        JSONObject current = JSONObject.parseObject(workspaceBody()).getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0);
        JSONObject incoming = JSONObject.parseObject(current.toJSONString()); incoming.put("id", "different-file"); incoming.put("remoteId", "different-file");
        incoming.put("name", current.getString("name").toUpperCase(java.util.Locale.ROOT)); String before = workspaceBody();
        Assertions.assertThrows(ObjectException.class, () -> environment.workspace.validateImportNodes("app", List.of(incoming)));
        Assertions.assertEquals(before, workspaceBody());
        incoming.put("name", "A distinct imported file"); environment.workspace.validateImportNodes("app", List.of(incoming));
        Assertions.assertEquals(before, workspaceBody()); Assertions.assertNull(documents.getDocumentById("different-file"));
    }

    @Test
    void importedDocumentsUseTheSameTrimmedCapacityContract() {
        String expected = "import_" + "x".repeat(16);
        ApplicationDocument input = draft("  " + expected + "  ", "module-one", "Imported body");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ApplicationDocument saved = environment.transaction.execute(status -> environment.gate.execute(
                    "app", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION,
                    () -> documents.saveImportedDocument(input, "author")));
            Assertions.assertEquals(expected, input.getDocId());
            Assertions.assertEquals(expected, saved.getDocId());
            Assertions.assertEquals("Imported body", documents.getDocumentContent(expected));
        }
    }

}
