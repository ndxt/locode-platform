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
        documents = Mockito.mock(ApplicationDocumentManager.class);
        workspace = new ApplicationDocument();
        workspace.setDocContent("{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"}}");
        Mockito.when(documents.lockDocument("app", null, "workspace", null)).thenReturn(workspace);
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
        operation.setFileType("md");
        operation.setRemoteId("0123456789abcdef0123456789abcdef");
        operation.setNode(JSON.parseObject("{\"id\":\"file-doc\",\"type\":\"file\",\"fileType\":\"md\","
            + "\"name\":\"design.md\",\"createdAt\":1,\"updatedAt\":1," 
            + "\"remoteId\":\"0123456789abcdef0123456789abcdef\"}"));
        operation.getNode().put("docType", docType);
        operation.setDraft(JSONObject.of("docContent", "# Design"));
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId("operation-1");
        command.setTransactionId("transaction-1");
        command.setClientId("client-1");
        command.setBaseRevision("0");
        command.setOperations(List.of(operation));
        return command;
    }

    @Test
    void documentCommitSavesContentAndWorkspaceReferenceWithTheSameIdentity() {
        JSONObject result = manager.commit("app", command("requirement"), user);
        Assertions.assertEquals("committed", result.getString("status"));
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
    }

    @Test
    void singletonAndMismatchedDocumentTypesAreRejectedBeforeWrites() {
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command("workspace"), user));
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command("tableDesign"), user));
        Mockito.verifyNoInteractions(documents);
    }
    @Test
    void nodeIdentityIsUsedWhenOperationOmitsRemoteId() {
        WorkspaceSyncCommitCommand command = command("requirement");
        command.getOperations().get(0).setRemoteId(null);
        command.getOperations().get(0).setFileType(null);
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

    private WorkspaceSyncCommitCommand unclassifiedCommand() {
        WorkspaceSyncCommitCommand command = command("requirement");
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        operation.setNodeId(operation.getRemoteId());
        operation.getNode().put("id", operation.getRemoteId());
        operation.setUnclassified(true);
        return command;
    }

    @Test
    void savingUnclassifiedDocumentUpdatesContentWithoutRegisteringDirectoryNode() {
        WorkspaceSyncCommitCommand command = unclassifiedCommand();
        String remoteId = command.getOperations().get(0).getRemoteId();
        ApplicationDocument draft = new ApplicationDocument();
        draft.setApplicationId("app");
        draft.setDocType("requirement");
        Mockito.when(documents.getDocumentById(remoteId)).thenReturn(draft);
        JSONObject result = manager.commit("app", command, user);
        Assertions.assertEquals("1", result.getString("revision"));
        Assertions.assertTrue(result.getJSONArray("nodes").isEmpty());
        Mockito.verify(documents).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
        ArgumentCaptor<String> content = ArgumentCaptor.forClass(String.class);
        Mockito.verify(documents).updateLockedDocument(Mockito.eq(workspace), content.capture(), Mockito.eq("author"), Mockito.any());
        JSONObject stored = JSON.parseObject(content.getValue());
        Assertions.assertTrue(stored.getJSONObject("fileTree").getJSONArray("nodes").isEmpty());
        Assertions.assertTrue(stored.getJSONObject("workspaceSync").getJSONArray("changes").getJSONObject(0)
            .getJSONArray("operations").getJSONObject(0).getBooleanValue("unclassified"));
        workspace.setDocContent(content.getValue());
        WorkspaceSyncCommitCommand stale = unclassifiedCommand();
        stale.setOperationId("other-client-write");
        stale.setTransactionId("other-transaction");
        stale.setClientId("other-client");
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", stale, user));
        Mockito.verify(documents, Mockito.times(1)).saveWorkspaceDocument(Mockito.any(), Mockito.eq("author"));
    }

    @Test
    void unclassifiedSaveCannotDetachRegisteredObjectOrResurrectDeletedOne() {
        WorkspaceSyncCommitCommand command = unclassifiedCommand();
        JSONObject node = command.getOperations().get(0).getNode();
        workspace.setDocContent(JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", "0"),
            "fileTree", JSONObject.of("nodes", List.of(node))).toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
        workspace.setDocContent("{}");
        ApplicationDocument deleted = new ApplicationDocument();
        deleted.setApplicationId("app");
        deleted.setDocType("requirement");
        deleted.setDeleted(true);
        Mockito.when(documents.getDocumentById(command.getOperations().get(0).getRemoteId())).thenReturn(deleted);
        Assertions.assertThrows(ObjectException.class, () -> manager.commit("app", command, user));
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
            JSONObject.of("fileType", "md", "remoteId", "deleted")));
        Assertions.assertEquals("not_found", response.getJSONArray("items").getJSONObject(0).getString("status"));
    }

    @Test
    void deletingUnclassifiedDocumentEmitsDeletionToOtherClients() {
        WorkspaceSyncCommitCommand command = unclassifiedCommand();
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        operation.setUnclassified(false);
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

}
