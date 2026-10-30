package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class WorkspaceSyncManagerImplTest {
    private WorkspaceSyncManagerImpl manager;
    private ApplicationDocumentManager documents;
    private ApplicationDocument workspace;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        manager = new WorkspaceSyncManagerImpl();
        WorkspaceGateTestFixture.attach(manager);
        documents = Mockito.mock(ApplicationDocumentManager.class);
        Mockito.when(documents.saveWorkspaceDocument(Mockito.any(), Mockito.anyString()))
                .thenAnswer(call -> call.getArgument(0));
        workspace = new ApplicationDocument();
        workspace.setDocContent("{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"}}");
        Mockito.when(documents.lockDocument("app", null, "workspace", null)).thenReturn(workspace);
        Mockito.when(documents.lockExistingDocument("app", "workspace")).thenReturn(workspace);
        ReflectionTestUtils.setField(manager, "applicationDocumentManager", documents);
        ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(apps.getObjectExcludeLazyById("app")).thenReturn(new ApplicationInfo());
        ReflectionTestUtils.setField(manager, "applicationInfoDao", apps);
        user = new UserInfo();
        user.setUserCode("author");
    }

    private WorkspaceSyncCommitCommand command(String docType) {
        WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
        operation.setKind("upsert");
        operation.setNodeId("file-doc");
        operation.setDocType(docType);
        operation.setRemoteId("0123456789abcdef0123456789abcdef");
        operation.setNode(JSON.parseObject("{\"id\":\"file-doc\",\"type\":\"file\",\"docType\":\"requirement\","
            + "\"name\":\"design.md\",\"createdAt\":1,\"updatedAt\":1,"
            + "\"remoteId\":\"0123456789abcdef0123456789abcdef\"}"));
        operation.getNode().put("docType", docType);
        operation.setDraft(JSONObject.of("docContent", "# Design"));
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId("operation-1");
        command.setTransactionId("transaction-1");
        command.setClientId("client-1");
        command.setBaseRevision("0");
        command.setExpectedGeneration("0");
        command.setOperations(List.of(operation));
        return command;
    }

    @Test
    void snapshotIncludesApiTaskTypesWithoutLoadingApiContents() {
        net.locode.platform.dde.dao.OptApiDraftDao apiDrafts = Mockito.mock(net.locode.platform.dde.dao.OptApiDraftDao.class);
        ReflectionTestUtils.setField(manager, "optApiDraftDao", apiDrafts);
        JSONObject source = JSONObject.of("fileTree", JSONObject.of("nodes", List.of(
                JSONObject.of("id", "local-api", "remoteId", "remote-api", "type", "file", "docType", "api"),
                JSONObject.of("id", "unknown", "type", "file", "docType", "api"))));
        Mockito.when(documents.getDocumentJson("app", null, "workspace", null)).thenReturn(source);
        net.locode.platform.dde.po.OptApiDraft draft = new net.locode.platform.dde.po.OptApiDraft();
        draft.setOptApiId("remote-api");
        draft.setTaskType("T");
        Mockito.when(apiDrafts.listTaskTypesByApplicationId("app")).thenReturn(List.of(draft));
        var nodes = manager.getSnapshot("app").getJSONObject("fileTree").getJSONArray("nodes");
        Assertions.assertEquals("T", nodes.getJSONObject(0).getString("apiTaskType"));
        Assertions.assertFalse(nodes.getJSONObject(1).containsKey("apiTaskType"));
        Assertions.assertFalse(source.getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0).containsKey("apiTaskType"));
        Mockito.verify(apiDrafts).listTaskTypesByApplicationId("app");
        Mockito.verifyNoMoreInteractions(apiDrafts);
    }

    @Test
    void snapshotAndChangesIncludeNativeDocumentModulesUsingOneMetadataRead() {
        ApplicationDocument model = new ApplicationDocument();
        model.setDocId("native-model");
        model.setModuleId("module-sales");
        ApplicationDocument applicationLevel = new ApplicationDocument();
        applicationLevel.setDocId("native-shared");
        Mockito.when(documents.listDocumentModuleMetadata("app"))
                .thenReturn(List.of(model, applicationLevel));
        JSONObject node = JSONObject.of("id", "editor-model", "remoteId", "native-model",
                "type", "file", "docType", "ontology", "remoteModuleId", "untrusted-folder");
        JSONObject shared = JSONObject.of("id", "editor-shared", "remoteId", "native-shared",
                "type", "file", "docType", "ontology");
        JSONObject unknown = JSONObject.of("id", "unseen", "type", "file", "docType", "ontology",
                "remoteModuleId", "untrusted-value");
        JSONObject change = JSONObject.of("revision", "1", "nodes", List.of(node, shared, unknown));
        JSONObject source = JSONObject.of("fileTree", JSONObject.of("nodes", List.of(node, shared, unknown)),
                "workspaceSync", JSONObject.of("mode", "v2", "revision", "1", "minRetainedRevision", "0",
                        "changes", List.of(change)));
        Mockito.when(documents.getDocumentJson("app", null, "workspace", null)).thenReturn(source);

        var snapshotNodes = manager.getSnapshot("app").getJSONObject("fileTree").getJSONArray("nodes");
        Assertions.assertEquals("module-sales", snapshotNodes.getJSONObject(0).getString("remoteModuleId"));
        Assertions.assertEquals("", snapshotNodes.getJSONObject(1).getString("remoteModuleId"));
        Assertions.assertFalse(snapshotNodes.getJSONObject(2).containsKey("remoteModuleId"));
        Mockito.verify(documents).listDocumentModuleMetadata("app");
        var changed = manager.getChanges("app", "0").getJSONArray("changes").getJSONObject(0).getJSONArray("nodes");
        Assertions.assertEquals("module-sales", changed.getJSONObject(0).getString("remoteModuleId"));
        Assertions.assertEquals("", changed.getJSONObject(1).getString("remoteModuleId"));
        Assertions.assertFalse(changed.getJSONObject(2).containsKey("remoteModuleId"));
        Assertions.assertEquals("untrusted-folder", node.getString("remoteModuleId"));
        Mockito.verify(documents, Mockito.times(2)).listDocumentModuleMetadata("app");
        Mockito.verify(documents, Mockito.never()).getDocumentById(Mockito.anyString());
        Mockito.verify(documents, Mockito.never()).getDocumentContent(Mockito.anyString());
    }

    @Test
    void serverDocumentWritesKeepDirectoryAndRecycleStateTogether() {
        java.util.Map<String, ApplicationDocument> stored = new java.util.HashMap<>();
        Mockito.when(documents.getDocumentById(Mockito.anyString())).thenAnswer(call -> stored.get(call.getArgument(0)));
        Mockito.doAnswer(call -> {
            ApplicationDocument doc = call.getArgument(0);
            stored.put(doc.getDocId(), doc);
            return doc;
        }).when(documents).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
        Mockito.doAnswer(call -> {
            workspace.setDocContent(call.getArgument(1));
            return null;
        }).when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.eq("author"), Mockito.any());
        Mockito.doAnswer(call -> { stored.get(call.getArgument(0)).setDeleted(true); return null; })
                .when(documents).deleteDocument(Mockito.anyString());
        Mockito.doAnswer(call -> { stored.get(call.getArgument(0)).setDeleted(false); return null; })
                .when(documents).restoreDocument(Mockito.anyString());
        Mockito.doAnswer(call -> { stored.remove(call.getArgument(0)); return null; })
                .when(documents).deleteDocumentPermanently(Mockito.anyString());
        workspace.setDocContent("{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},"
                + "\"fileTree\":{\"nodes\":[{\"id\":\"folder\",\"type\":\"directory\",\"name\":\"设计\",\"createdAt\":1,\"updatedAt\":1}]}}");
        ApplicationDocument draft = new ApplicationDocument();
        draft.setApplicationId("app");
        draft.setDocType("requirement");
        draft.setDocName("需求");
        draft.setDocContent("initial");
        ApplicationDocument created = (ApplicationDocument) manager.commitArtifact("app",
                WorkspaceSyncOperation.document("create", draft, "folder"), user);
        Assertions.assertNotNull(created.getDocId());
        Assertions.assertTrue(created.getDocId().length() <= 32);
        WorkspaceSyncOperation update = WorkspaceSyncOperation.document("update", created, null);
        update.getNode().remove("name");
        update.getDraft().put("docContent", "changed");
        manager.commitArtifact("app", update, user);
        JSONObject file = JSON.parseObject(workspace.getDocContent()).getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(1);
        Assertions.assertEquals("folder", file.getString("parentId"));
        Assertions.assertEquals("需求", file.getString("name"));
        Assertions.assertEquals("changed", stored.get(created.getDocId()).getDocContent());
        manager.commitArtifact("app", WorkspaceSyncOperation.document("delete", created, null), user);
        JSONObject deleted = JSON.parseObject(workspace.getDocContent());
        Assertions.assertEquals(1, deleted.getJSONObject("fileTree").getJSONArray("tombstones").size());
        // 删除原目录后恢复文件，应明确回到根目录。
        deleted.getJSONObject("fileTree").getJSONArray("nodes").clear();
        workspace.setDocContent(deleted.toJSONString());
        manager.commitArtifact("app", WorkspaceSyncOperation.document("restore", created, null), user);
        file = JSON.parseObject(workspace.getDocContent()).getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0);
        Assertions.assertNull(file.getString("parentId"));
        Assertions.assertFalse(stored.get(created.getDocId()).isDeleted());
        manager.commitArtifact("app", WorkspaceSyncOperation.document("delete", created, null), user);
        manager.commitArtifact("app", WorkspaceSyncOperation.document("purge", created, null), user);
        Assertions.assertTrue(stored.isEmpty());
        Assertions.assertTrue(JSON.parseObject(workspace.getDocContent()).getJSONObject("fileTree").getJSONArray("tombstones").isEmpty());
    }

    @Test
    void serverUpdateRejectsUndocumentedObjectInsteadOfCreatingAnOrphanFallback() {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId("0123456789abcdef0123456789abcdef");
        document.setApplicationId("app");
        document.setDocType("requirement");
        Mockito.when(documents.getDocumentById(document.getDocId())).thenReturn(document);
        Assertions.assertThrows(ObjectException.class, () -> manager.commitArtifact("app",
                WorkspaceSyncOperation.document("update", document, null), user));
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
    }

    @Test
    void contentWritesCannotChangeRecycleState() {
        WorkspaceSyncCommitCommand command = command("requirement");
        command.getOperations().get(0).getDraft().put("deleted", true);
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
    }

    @Test
    void archiveReplacementAndDraftWritesShareOneCommitButHttpCannotCombineThem() {
        WorkspaceSyncCommitCommand command = command("requirement");
        WorkspaceSyncOperation replace = new WorkspaceSyncOperation();
        replace.setKind("replaceManifest");
        replace.setManifest(JSONObject.of("nodes", List.of(command.getOperations().get(0).getNode()),
            "archiveSources", JSONObject.of("document", JSONObject.of("source", "target"))));
        command.setOperations(List.of(replace, command.getOperations().get(0)));
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        Mockito.verifyNoInteractions(documents);
        JSONObject result = manager.commitArchive("app", command, user);
        Assertions.assertEquals("committed", result.getString("status"));
        Mockito.verify(documents).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        Assertions.assertEquals("target", JSON.parseObject(content.getValue()).getJSONObject("fileTree")
            .getJSONObject("archiveSources").getJSONObject("document").getString("source"));
    }

    @Test
    void candidateDocumentsUseTheirRegisteredJsonType() {
        WorkspaceSyncCommitCommand request = command("ontoCandidate");
        String body = "{\"candidateId\":\"retained-candidate\",\"fileType\":\"business-data\"}";
        request.getOperations().get(0).setDraft(JSONObject.of("docContent", body));
        JSONObject result = manager.commit("app", request, user);
        ArgumentCaptor<ApplicationDocument> saved = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(documents).saveWorkspaceDocument(saved.capture(), Mockito.eq("author"));
        Assertions.assertEquals("ontoCandidate", saved.getValue().getDocType());
        Assertions.assertEquals(body, saved.getValue().getDocContent());
        JSONObject node = result.getJSONArray("nodes").getJSONObject(0);
        Assertions.assertEquals("ontoCandidate", node.getString("docType"));
        Assertions.assertFalse(node.containsKey("fileType"));
    }

    @Test
    void documentCommitSavesContentAndWorkspaceReferenceWithTheSameIdentity() {
        JSONObject result = manager.commit("app", command("requirement"), user);
        Assertions.assertEquals("committed", result.getString("status"));
        Assertions.assertEquals("", result.getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
        ArgumentCaptor<ApplicationDocument> draft = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(documents).saveWorkspaceDocument(draft.capture(), Mockito.eq("author"));
        Assertions.assertEquals("0123456789abcdef0123456789abcdef", draft.getValue().getDocId());
        Assertions.assertEquals("# Design", draft.getValue().getDocContent());
        Assertions.assertEquals("app", draft.getValue().getApplicationId());
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        JSONObject node = JSON.parseObject(content.getValue()).getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0);
        Assertions.assertEquals(draft.getValue().getDocId(), node.getString("remoteId"));
        Assertions.assertEquals("requirement", node.getString("docType"));
        Assertions.assertEquals("", node.getString("remoteModuleId"));
    }

    @Test
    void version2CommitNormalizesNativeAndManifestRemoteIdentityBeforeSaving() {
        WorkspaceSyncCommitCommand command = command("requirement");
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        String id = "D".repeat(32);
        operation.setRemoteId(" " + id + " ");
        operation.getNode().put("remoteId", "  " + id + "  ");
        JSONObject result = manager.commit("app", command, user);
        Assertions.assertEquals(id, result.getJSONArray("artifacts").getJSONObject(0).getString("remoteId"));
        Assertions.assertEquals(id, result.getJSONArray("nodes").getJSONObject(0).getString("remoteId"));
        ArgumentCaptor<ApplicationDocument> saved = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(documents).saveWorkspaceDocument(saved.capture(), Mockito.eq("author"));
        Assertions.assertEquals(id, saved.getValue().getDocId());
        Assertions.assertEquals("file-doc", operation.getNodeId());
        Assertions.assertEquals("operation-1", command.getOperationId());
        Assertions.assertEquals("transaction-1", command.getTransactionId());
    }

    @Test
    void version2DeleteWithoutDocTypeTrimsRemoteIdAndStillRejectsAnotherNativeIdentity() {
        workspace.setDocContent("{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},"
            + "\"fileTree\":{\"nodes\":[{\"id\":\"file-doc\",\"remoteId\":\"native-doc\","
            + "\"type\":\"file\",\"docType\":\"requirement\",\"name\":\"Design\"}]}}");
        ApplicationDocument existing = new ApplicationDocument();
        existing.setDocId("native-doc"); existing.setApplicationId("app"); existing.setDocType("requirement");
        Mockito.when(documents.getDocumentById("native-doc")).thenReturn(existing);
        WorkspaceSyncCommitCommand command = command("requirement");
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        operation.setKind("delete"); operation.setDocType(null); operation.setNode(null); operation.setDraft(null);
        operation.setRemoteId(" native-doc ");
        JSONObject result = manager.commit("app", command, user);
        Assertions.assertEquals("native-doc", operation.getRemoteId());
        Assertions.assertEquals("committed", result.getString("status"));
        ArgumentCaptor<String> persisted = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), persisted.capture(), Mockito.eq("author"), Mockito.any());
        Assertions.assertEquals("native-doc", JSON.parseObject(persisted.getValue()).getJSONObject("fileTree")
            .getJSONArray("tombstones").getJSONObject(0).getString("remoteId"));
        Mockito.verify(documents).deleteDocument("native-doc");
        Mockito.clearInvocations(documents);
        command.setOperationId("other-operation"); command.setTransactionId("other-transaction");
        operation.setRemoteId(" another-doc ");
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        Mockito.verify(documents, Mockito.never()).deleteDocument(Mockito.anyString());
        Mockito.verify(documents, Mockito.never()).updateLockedDocument(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
    }

    @Test
    void version2OverlongRemoteIdentityFailsBeforeNativeWrite() {
        WorkspaceSyncCommitCommand command = command("requirement");
        command.getOperations().get(0).setRemoteId(" " + "D".repeat(33) + " ");
        command.getOperations().get(0).getNode().put("remoteId", "D".repeat(33));
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
        Mockito.verify(documents, Mockito.never()).updateLockedDocument(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
    }

    @Test
    void documentReceiptUsesTheIndependentSavedEntityModuleWithoutChangingTheRequest() {
        WorkspaceSyncCommitCommand request = command("ontology");
        WorkspaceSyncOperation operation = request.getOperations().get(0);
        operation.setDocType("ontology");
        operation.getNode().put("docType", "ontology");
        operation.setDraft(JSONObject.of("docContent", "{\"scope\":{\"moduleId\":\"module-sales\"}}"));
        ApplicationDocument saved = new ApplicationDocument();
        saved.setDocId(operation.getRemoteId());
        saved.setModuleId("module-sales");
        Mockito.when(documents.saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"))).thenReturn(saved);
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
                .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.eq("author"), Mockito.any());

        JSONObject committed = manager.commit("app", request, user);
        Assertions.assertEquals("module-sales", committed.getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
        Assertions.assertEquals("module-sales", committed.getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
        Assertions.assertEquals("module-sales", JSON.parseObject(workspace.getDocContent()).getJSONObject("fileTree")
                .getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
        Assertions.assertFalse(operation.getDraft().containsKey("moduleId"));
        Assertions.assertFalse(operation.getNode().containsKey("remoteModuleId"));
        Assertions.assertTrue(manager.commit("app", request, user).getBooleanValue("idempotentReplay"));
        Assertions.assertEquals("module-sales", manager.getOperationReceipt("app", request.getOperationId())
                .getJSONObject("result").getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
        Mockito.verify(documents).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
    }

    @Test
    void correctedTableDesignReceiptCarriesTheActualSavedDraftAndReplaysWithoutAnotherRead() {
        WorkspaceSyncCommitCommand request = command(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        WorkspaceSyncOperation operation = request.getOperations().get(0);
        String submitted = "{\"tables\":[{\"sources\":{\"draft\":{\"draftFingerprint\":\"old\",\"columns\":[]}}}]}";
        String corrected = "{\"tables\":[{\"sources\":{\"draft\":{\"draftFingerprint\":\"current\",\"columns\":[{\"name\":\"ID\",\"type\":\"identity\"}]}}}]}";
        operation.setDraft(JSONObject.of("moduleId", "same-module", "docContent", submitted));
        String originalRequest = operation.getDraft().toJSONString();
        ApplicationDocument saved = new ApplicationDocument();
        saved.setDocId(operation.getRemoteId());
        saved.setApplicationId("app");
        saved.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        saved.setModuleId("same-module");
        saved.setDocName("design.db.json");
        saved.setDocContent(corrected);
        Mockito.when(documents.saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"))).thenReturn(saved);
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
                .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.eq("author"), Mockito.any());

        JSONObject committed = manager.commit("app", request, user);
        JSONObject artifact = committed.getJSONArray("artifacts").getJSONObject(0);
        Assertions.assertEquals("file-doc", artifact.getString("nodeId"));
        Assertions.assertEquals(operation.getRemoteId(), artifact.getString("remoteId"));
        Assertions.assertEquals(ApplicationDocument.DOC_TYPE_TABLE_DESIGN, artifact.getString("docType"));
        Assertions.assertEquals("same-module", artifact.getString("moduleId"));
        JSONObject actualDraft = artifact.getJSONObject("draft");
        Assertions.assertEquals(JSON.parseObject(JSON.toJSONString(saved)), actualDraft);
        Assertions.assertEquals(corrected, actualDraft.getString("docContent"));
        Assertions.assertEquals(originalRequest, operation.getDraft().toJSONString());
        saved.setDocContent("changed after commit");

        JSONObject replay = manager.commit("app", request, user);
        Assertions.assertTrue(replay.getBooleanValue("idempotentReplay"));
        Assertions.assertEquals(artifact, replay.getJSONArray("artifacts").getJSONObject(0));
        Assertions.assertEquals(committed, manager.getOperationReceipt("app", request.getOperationId()).getJSONObject("result"));
        Mockito.verify(documents).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
        Mockito.verify(documents).getDocumentById(operation.getRemoteId());
        Mockito.verify(documents, Mockito.never()).getDocumentContent(Mockito.anyString());
    }

    @Test
    void unchangedTableDesignAndOtherDocumentReceiptsDoNotReturnDraftBodies() {
        WorkspaceSyncCommitCommand design = command(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        design.getOperations().get(0).setDraft(JSONObject.of("docContent", "{\"tables\":[]}"));
        JSONObject designResult = manager.commit("app", design, user);
        Assertions.assertFalse(designResult.getJSONArray("artifacts").getJSONObject(0).containsKey("draft"));

        Mockito.when(documents.saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"))).thenAnswer(call -> {
            ApplicationDocument saved = call.getArgument(0);
            saved.setDocContent("native ordinary document content");
            return saved;
        });
        JSONObject ordinaryResult = manager.commit("app", command("requirement"), user);
        Assertions.assertFalse(ordinaryResult.getJSONArray("artifacts").getJSONObject(0).containsKey("draft"));
    }

    @Test
    void oversizedCorrectedDesignKeepsItsNewestReceiptWhileOlderReceiptsAreTrimmed() {
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", "0",
                "recentOperations", List.of(JSONObject.of("operationId", "old-operation", "timestamp", System.currentTimeMillis(),
                        "result", JSONObject.of("status", "committed"))))).toJSONString());
        WorkspaceSyncCommitCommand request = command(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        request.getOperations().get(0).setDraft(JSONObject.of("docContent", "{\"tables\":[]}"));
        String corrected = JSONObject.of("tables", List.of(), "snapshot", "x".repeat(300 * 1024)).toJSONString();
        Mockito.when(documents.saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"))).thenAnswer(call -> {
            ApplicationDocument saved = call.getArgument(0);
            saved.setDocContent(corrected);
            return saved;
        });
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
                .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.eq("author"), Mockito.any());

        JSONObject committed = manager.commit("app", request, user);
        var receipts = JSON.parseObject(workspace.getDocContent()).getJSONObject("workspaceSync").getJSONArray("recentOperations");
        Assertions.assertEquals(1, receipts.size());
        Assertions.assertEquals(request.getOperationId(), receipts.getJSONObject(0).getString("operationId"));
        Assertions.assertEquals(committed, manager.getOperationReceipt("app", request.getOperationId()).getJSONObject("result"));
        JSONObject replay = manager.commit("app", request, user);
        Assertions.assertTrue(replay.getBooleanValue("idempotentReplay"));
        Assertions.assertEquals(corrected, replay.getJSONArray("artifacts").getJSONObject(0).getJSONObject("draft").getString("docContent"));
        Mockito.verify(documents).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
        Mockito.verify(documents).getDocumentById(request.getOperations().get(0).getRemoteId());
    }

    @Test
    void singletonAndMismatchedDocumentTypesAreRejectedBeforeWrites() {
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command("workspace"), user));
        WorkspaceSyncCommitCommand mismatch = command("requirement");
        mismatch.getOperations().get(0).getNode().put("docType", "tableDesign");
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", mismatch, user));
        Mockito.verifyNoInteractions(documents);
    }

    @Test
    void markdownPlanDocumentsAreAcceptedAsPlainTextFiles() {
        JSONObject result = manager.commit("app", command(ApplicationDocument.DOC_TYPE_DEVELOP_PLAN), user);
        Assertions.assertEquals("committed", result.getString("status"));
        ArgumentCaptor<ApplicationDocument> draft = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(documents).saveWorkspaceDocument(draft.capture(), Mockito.eq("author"));
        Assertions.assertEquals("plan", draft.getValue().getDocType());
        Assertions.assertEquals("# Design", draft.getValue().getDocContent());
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        JSONObject node = JSON.parseObject(content.getValue()).getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0);
        Assertions.assertEquals("plan", node.getString("docType"));
    }

    @Test
    void markdownFilesWithUnknownDocumentTypesAreRejected() {
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command("glossary"), user));
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
    }

    @Test
    void planDocumentsRetainTheirSemanticType() {
        ApplicationDocument draft = new ApplicationDocument();
        draft.setDocId("0123456789abcdef0123456789abcdef");
        draft.setApplicationId("app");
        draft.setDocType(ApplicationDocument.DOC_TYPE_DEVELOP_PLAN);
        WorkspaceSyncOperation operation = WorkspaceSyncOperation.document("create", draft, null);
        Assertions.assertEquals("plan", operation.getDocType());
        Assertions.assertEquals("plan", operation.getNode().getString("docType"));
    }
    @Test
    void nodeIdentityIsUsedWhenOperationOmitsRemoteId() {
        WorkspaceSyncCommitCommand command = command("requirement");
        command.getOperations().get(0).setRemoteId(null);
        command.getOperations().get(0).setDocType(null);
        manager.commit("app", command, user);
        ArgumentCaptor<ApplicationDocument> draft = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(documents).saveWorkspaceDocument(draft.capture(), Mockito.eq("author"));
        Assertions.assertEquals("0123456789abcdef0123456789abcdef", draft.getValue().getDocId());
    }

    @Test
    void conflictingReferenceAndOperationIdentityCannotWriteAnotherDocument() {
        WorkspaceSyncCommitCommand command = command("requirement");
        command.getOperations().get(0).setRemoteId("abcdef0123456789abcdef0123456789");
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        Mockito.verifyNoInteractions(documents);
    }

    @Test
    void existingNodeCannotBeRetargetedToAnotherDocument() {
        WorkspaceSyncCommitCommand command = command("requirement");
        JSONObject existing = JSON.parseObject(command.getOperations().get(0).getNode().toJSONString());
        existing.put("remoteId", "existing-document");
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", "0"),
            "fileTree", JSONObject.of("nodes", List.of(existing))).toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
        Mockito.verify(documents, Mockito.never()).updateLockedDocument(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
    }

    @Test
    void deletingDirectoryRecyclesItsDocumentsAndRetainsTheirTombstones() {
        WorkspaceSyncCommitCommand command = command("requirement");
        JSONObject child = command.getOperations().get(0).getNode();
        child.put("parentId", "folder");
        JSONObject folder = JSONObject.of("id", "folder", "type", "directory", "name", "Folder");
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", "0"),
            "fileTree", JSONObject.of("nodes", List.of(folder, child))).toJSONString());
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId("app");
        document.setDocType("requirement");
        Mockito.when(documents.getDocumentById(child.getString("remoteId"))).thenReturn(document);
        WorkspaceSyncOperation delete = new WorkspaceSyncOperation();
        delete.setKind("delete");
        delete.setNodeId("folder");
        command.setOperations(List.of(delete));
        manager.commit("app", command, user);
        Mockito.verify(documents).deleteDocument(child.getString("remoteId"));
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        JSONObject tree = JSON.parseObject(content.getValue()).getJSONObject("fileTree");
        Assertions.assertTrue(tree.getJSONArray("nodes").isEmpty());
        Assertions.assertTrue(tree.getJSONArray("tombstones").stream().anyMatch(value ->
            child.getString("remoteId").equals(((JSONObject) value).getString("remoteId"))));
    }

    @Test
    void orphanedParentIsRepairedToRootInsteadOfBlockingCommit() {
        WorkspaceSyncCommitCommand command = command("requirement");
        JSONObject orphan = JSON.parseObject("{\"id\":\"orphan-doc\",\"type\":\"file\",\"docType\":\"requirement\","
            + "\"docType\":\"requirement\",\"name\":\"孤儿文档\",\"createdAt\":1,\"updatedAt\":1,"
            + "\"remoteId\":\"ffffffffffffffffffffffffffffffff\",\"parentId\":\"ghost-folder\"}");
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", "0"),
            "fileTree", JSONObject.of("nodes", List.of(orphan))).toJSONString());
        JSONObject result = manager.commit("app", command, user);
        Assertions.assertEquals("committed", result.getString("status"));
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        JSONObject repaired = JSON.parseObject(content.getValue()).getJSONObject("fileTree")
            .getJSONArray("nodes").stream().map(JSONObject.class::cast)
            .filter(node -> "orphan-doc".equals(node.getString("id"))).findFirst().orElseThrow();
        Assertions.assertNull(repaired.getString("parentId"));
    }

    @Test
    void newEmptyWorkspaceAcceptsV2WithoutAnInternalModuleBootstrap() {
        workspace.setDocContent("{}");
        JSONObject result = manager.commit("app", command("requirement"), user);
        Assertions.assertEquals("committed", result.getString("status"));
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        Assertions.assertEquals("v2", JSON.parseObject(content.getValue()).getJSONObject("workspaceSync").getString("mode"));
    }

    @Test
    void invalidPortablePathsAreRejectedBeforeDocumentWrites() {
        for (String name : List.of("..", "CON", "trailing.", "trailing ", "bad:name", "bad/name")) {
            WorkspaceSyncCommitCommand command = command("requirement");
            command.getOperations().get(0).getNode().put("name", name);
            Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user), name);
        }
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
    }

    @Test
    void ordinaryContentReadDoesNotReturnRecycledDocument() {
        ApplicationDocument deleted = new ApplicationDocument();
        deleted.setApplicationId("app");
        deleted.setDocType("requirement");
        deleted.setDeleted(true);
        Mockito.when(documents.getDocumentById("deleted")).thenReturn(deleted);
        JSONObject response = manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(
            JSONObject.of("docType", "requirement", "remoteId", "deleted")));
        Assertions.assertEquals("not_found", response.getJSONArray("items").getJSONObject(0).getString("status"));
    }

    @Test
    void deletingDocumentEmitsDeletionToOtherClients() {
        WorkspaceSyncCommitCommand command = command("requirement");
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        operation.setKind("delete");
        ApplicationDocument draft = new ApplicationDocument();
        draft.setApplicationId("app");
        draft.setDocType("requirement");
        Mockito.when(documents.getDocumentById(operation.getRemoteId())).thenReturn(draft);
        JSONObject result = manager.commit("app", command, user);
        Assertions.assertTrue(result.getJSONArray("deletedNodeIds").contains(operation.getNodeId()));
        Mockito.verify(documents).deleteDocument(operation.getRemoteId());
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        JSONObject change = JSON.parseObject(content.getValue()).getJSONObject("workspaceSync")
            .getJSONArray("changes").getJSONObject(0);
        Assertions.assertTrue(change.getJSONArray("deletedNodeIds").contains(operation.getNodeId()));
    }

    @Test void pageRendererConversionRequiresContentUpsertAndKeepsIdentity() {
        JSONObject oldNode = JSONObject.of("type", "file", "docType", "page", "remoteId", "same-page");
        JSONObject reactNode = JSONObject.of("type", "file", "docType", "react-page", "remoteId", "same-page");
        Assertions.assertDoesNotThrow(() -> ReflectionTestUtils.invokeMethod(manager, "assertNodeIdentity", oldNode, reactNode, true));
        Assertions.assertThrows(RuntimeException.class, () -> ReflectionTestUtils.invokeMethod(manager, "assertNodeIdentity", oldNode, reactNode, false));
        reactNode.put("remoteId", "different-page");
        Assertions.assertThrows(RuntimeException.class, () -> ReflectionTestUtils.invokeMethod(manager, "assertNodeIdentity", oldNode, reactNode, true));
        reactNode.put("remoteId", "same-page"); reactNode.put("docType", "api");
        Assertions.assertThrows(RuntimeException.class, () -> ReflectionTestUtils.invokeMethod(manager, "assertNodeIdentity", oldNode, reactNode, true));
    }

    @Test
    void contentsReturnMatchingVersionsAndRejectStaleReadsWithoutReturningTheBody() {
        WorkspaceSyncCommitCommand command = command("requirement");
        JSONObject node = command.getOperations().get(0).getNode();
        node.put("nodeRevision", "5");
        node.put("contentRevision", "4");
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("revision", "5"),
            "fileTree", JSONObject.of("nodes", List.of(node))).toJSONString());
        ApplicationDocument draft = new ApplicationDocument();
        draft.setApplicationId("app");
        draft.setDocType("requirement");
        draft.setDocContent("latest body");
        String remoteId = node.getString("remoteId");
        Mockito.when(documents.getDocumentById(remoteId)).thenReturn(draft);
        var request = JSONObject.of("remoteId", remoteId, "docType", "requirement", "contentRevision", "4");
        JSONObject response = manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(request));
        JSONObject item = response.getJSONArray("items").getJSONObject(0);
        Assertions.assertEquals("5", response.getString("revision"));
        Assertions.assertEquals("ok", item.getString("status"));
        Assertions.assertEquals("file-doc", item.getString("nodeId"));
        Assertions.assertEquals("5", item.getString("nodeRevision"));
        Assertions.assertEquals("4", item.getString("contentRevision"));
        Assertions.assertEquals("latest body", item.getJSONObject("draft").getString("docContent"));
        Mockito.clearInvocations(documents);
        request.put("contentRevision", "3");
        item = manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(request)).getJSONArray("items").getJSONObject(0);
        Assertions.assertEquals("version_changed", item.getString("status"));
        Assertions.assertEquals("4", item.getString("contentRevision"));
        Assertions.assertFalse(item.containsKey("draft"));
        Mockito.verify(documents, Mockito.never()).getDocumentById(Mockito.anyString());
        request.remove("contentRevision");
        Assertions.assertEquals("ok", manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(request))
            .getJSONArray("items").getJSONObject(0).getString("status"));
    }

    @Test
    void restoredFileSnapshotAndContentReadShareAStableContentRevision() {
        WorkspaceSyncCommitCommand restore = command("requirement");
        WorkspaceSyncOperation operation = restore.getOperations().get(0);
        operation.setKind("restore");
        operation.setDraft(null);
        JSONObject tombstone = JSON.parseObject(operation.getNode().toJSONString());
        tombstone.put("nodeRevision", "1");
        tombstone.put("contentRevision", "1");
        tombstone.put("deletedAt", "2026-10-03T00:00:00Z");
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("revision", "2"),
            "fileTree", JSONObject.of("nodes", List.of(), "tombstones", List.of(tombstone))).toJSONString());
        restore.setBaseRevision("2");
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
            .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        Mockito.when(documents.getDocumentJson("app", null, "workspace", null))
            .thenAnswer(call -> JSON.parseObject(workspace.getDocContent()));
        ApplicationDocument draft = new ApplicationDocument();
        draft.setApplicationId("app");
        draft.setDocType("requirement");
        draft.setDocContent("saved body before deletion");
        Mockito.when(documents.getDocumentById(operation.getRemoteId())).thenReturn(draft);

        JSONObject committed = manager.commit("app", restore, user);
        JSONObject restoredNode = manager.getSnapshot("app").getJSONObject("fileTree")
            .getJSONArray("nodes").getJSONObject(0);
        Assertions.assertEquals("3", committed.getString("revision"));
        Assertions.assertEquals("3", restoredNode.getString("contentRevision"));
        var request = JSONObject.of("remoteId", operation.getRemoteId(), "docType", "requirement",
            "contentRevision", restoredNode.getString("contentRevision"));
        JSONObject item = manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(request))
            .getJSONArray("items").getJSONObject(0);
        Assertions.assertEquals("ok", item.getString("status"));
        Assertions.assertEquals(restoredNode.getString("contentRevision"), item.getString("contentRevision"));
        Assertions.assertEquals("saved body before deletion", item.getJSONObject("draft").getString("docContent"));
        Assertions.assertEquals(operation.getNodeId(), restoredNode.getString("id"));
        Assertions.assertEquals(operation.getRemoteId(), restoredNode.getString("remoteId"));
        Mockito.verify(documents).restoreDocument(operation.getRemoteId());
        Mockito.verify(documents, Mockito.never()).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());

        WorkspaceSyncOperation directory = new WorkspaceSyncOperation();
        directory.setKind("metadata");
        directory.setNodeId("folder");
        directory.setNode(JSONObject.of("id", "folder", "type", "directory", "name", "Other folder",
            "createdAt", 1, "updatedAt", 1));
        WorkspaceSyncCommitCommand next = command("requirement");
        next.setOperationId("operation-2");
        next.setBaseRevision("3");
        next.setOperations(List.of(directory));
        Assertions.assertEquals("4", manager.commit("app", next, user).getString("revision"));
        item = manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(request))
            .getJSONArray("items").getJSONObject(0);
        Assertions.assertEquals("ok", item.getString("status"));
        Assertions.assertEquals("3", item.getString("contentRevision"));
    }

    @Test
    void missingOrWrongTypeContentsNeverReadAnUnregisteredDraftOrCreateWorkspace() {
        var request = JSONObject.of("remoteId", "orphan", "docType", "requirement");
        Assertions.assertEquals("not_found", manager.getContents("app", com.alibaba.fastjson2.JSONArray.of(request))
            .getJSONArray("items").getJSONObject(0).getString("status"));
        Mockito.when(documents.lockExistingDocument("app", "workspace")).thenReturn(null);
        Assertions.assertEquals("unknown", manager.getOperationReceipt("app", "missing-operation").getString("status"));
        Mockito.verify(documents, Mockito.never()).getDocumentById(Mockito.anyString());
        Mockito.verify(documents, Mockito.never()).lockDocument(Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.any());
    }

    @Test
    void receiptsProveCommittedRequestsAndPreserveExactRequestIdempotency() {
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
            .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        WorkspaceSyncCommitCommand request = command("requirement");
        JSONObject committed = manager.commit("app", request, user);
        JSONObject receipt = manager.getOperationReceipt("app", request.getOperationId());
        Assertions.assertEquals("committed", receipt.getString("status"));
        Assertions.assertEquals(committed, receipt.getJSONObject("result"));
        Assertions.assertEquals("1", receipt.getString("currentRevision"));
        Assertions.assertEquals(1, receipt.getJSONObject("fileTree").getJSONArray("nodes").size());
        Assertions.assertTrue(manager.commit("app", request, user).getBooleanValue("idempotentReplay"));
        Mockito.verify(documents, Mockito.times(1)).saveWorkspaceDocument(Mockito.any(), Mockito.anyString());
        request.getOperations().get(0).getDraft().put("docContent", "changed request");
        ObjectException mismatch = Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", request, user));
        Assertions.assertEquals("WORKSPACE_IDEMPOTENCY_MISMATCH", ((JSONObject) mismatch.getObjectData()).getString("code"));
        Assertions.assertEquals("unknown", manager.getOperationReceipt("app", "expired-or-unsent").getString("status"));
    }

    @Test
    void newerWorkspaceBaseDoesNotBypassStaleFileVersionButAcknowledgedVersionSucceeds() {
        WorkspaceSyncCommitCommand first = command("requirement");
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
            .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        manager.commit("app", first, user);
        WorkspaceSyncCommitCommand next = command("requirement");
        next.setOperationId("operation-2");
        next.setBaseRevision("1");
        next.getOperations().get(0).setExpectedContentRevision("0");
        ObjectException stale = Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", next, user));
        Assertions.assertEquals("WORKSPACE_VERSION_CONFLICT", ((JSONObject) stale.getObjectData()).getString("code"));
        Assertions.assertEquals(409, stale.getExceptionCode());
        next.getOperations().get(0).setExpectedContentRevision("1");
        Assertions.assertEquals("2", manager.commit("app", next, user).getString("revision"));
    }

    @Test
    void descriptionNormalizationCommitsWithoutRewritingTheFrozenRequest() {
        var apis = new net.locode.platform.dde.service.impl.OptApiInfoManagerImpl();
        var drafts = Mockito.mock(net.locode.platform.dde.dao.OptApiDraftDao.class);
        ReflectionTestUtils.setField(apis, "optApiDraftDao", drafts);
        var modules = Mockito.mock(net.locode.platform.application.service.ArtifactModuleResolver.class);
        ReflectionTestUtils.setField(apis, "artifactModuleResolver", modules);
        Mockito.when(modules.resolveApiModule("app", "orders")).thenReturn("orders");
        ReflectionTestUtils.setField(manager, "optApiInfoManager", apis);
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
            .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        WorkspaceSyncCommitCommand request = command("requirement");
        var operation = request.getOperations().get(0);
        operation.setDocType("api");
        operation.getNode().put("docType", "api");
        operation.setDraft(JSONObject.of("moduleId", "orders", "optDesc", "x".repeat(257)));
        JSONObject committed = manager.commit("app", request, user);
        Assertions.assertEquals("committed", committed.getString("status"));
        Assertions.assertEquals("1", committed.getString("revision"));
        var saved = org.mockito.ArgumentCaptor.forClass(net.locode.platform.dde.po.OptApiDraft.class);
        Mockito.verify(drafts).saveNewObject(saved.capture());
        Assertions.assertEquals("x".repeat(256), saved.getValue().getOptDesc());
        Mockito.verify(drafts).getObjectById(operation.getRemoteId());
        Assertions.assertEquals(257, operation.getDraft().getString("optDesc").length());
        Assertions.assertTrue(manager.commit("app", request, user).getBooleanValue("idempotentReplay"));
    }

    @Test
    void moduleNormalizationIsRecordedWithoutRewritingTheFrozenRequest() {
        var apis = Mockito.mock(net.locode.platform.dde.service.OptApiInfoManager.class);
        ReflectionTestUtils.setField(manager, "optApiInfoManager", apis);
        Mockito.when(apis.createOptApiDraft(Mockito.any())).thenAnswer(call -> {
            net.locode.platform.dde.po.OptApiDraft draft = call.getArgument(0);
            draft.setModuleId("app_common");
            return draft;
        });
        Mockito.doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
            .when(documents).updateLockedDocument(Mockito.eq(workspace), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        WorkspaceSyncCommitCommand request = command("requirement");
        var operation = request.getOperations().get(0);
        operation.setDocType("api");
        operation.getNode().put("docType", "api");
        operation.setDraft(JSONObject.of("moduleId", "requested-module"));
        JSONObject committed = manager.commit("app", request, user);
        Assertions.assertEquals("app_common", committed.getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
        Assertions.assertEquals("requested-module", operation.getDraft().getString("moduleId"));
        Assertions.assertTrue(manager.commit("app", request, user).getBooleanValue("idempotentReplay"));
        Assertions.assertEquals("app_common", manager.getOperationReceipt("app", request.getOperationId())
            .getJSONObject("result").getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
    }

}
