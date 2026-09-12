package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.utils.WorkspaceArchive;
import net.locode.platform.application.utils.WorkspaceArtifactCodec;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class WorkspaceVersionArtifactsTest {
    private WorkspaceVersionArtifacts service;
    private WorkspaceSyncManager sync;
    private ApplicationDocumentManager documents;
    private JSONObject snapshot;

    @BeforeEach
    void setup() {
        service = new WorkspaceVersionArtifacts();
        sync = Mockito.mock(WorkspaceSyncManager.class);
        documents = Mockito.mock(ApplicationDocumentManager.class);
        ReflectionTestUtils.setField(service, "workspaceSync", sync);
        ReflectionTestUtils.setField(service, "documents", documents);
        snapshot = JSONObject.of("revision", "4", "fileTree", JSONObject.of("version", 1,
            "applicationId", "target", "nodes", new JSONArray(), "tombstones", new JSONArray()));
        Mockito.when(sync.getSnapshot("target")).thenAnswer(call -> snapshot);
    }

    private WorkspaceArchive.Prepared archive(String app, String id, String sourceId, String name) {
        JSONObject document = JSONObject.of("docId", id, "sourceId", sourceId, "docName", name,
            "docType", "ontology", "applicationId", app,
            "docContent", "{\"optApiId\":\"source-api\",\"description\":\"source-api\"}");
        return WorkspaceArchive.prepare(app, JSONObject.of("version", 1, "applicationId", app,
            "nodes", JSONArray.of(JSONObject.of("id", "file-node", "type", "file", "fileType", "document",
                "docType", "ontology", "name", name, "remoteId", id, "parentId", null))),
            List.of(WorkspaceArtifactCodec.encode("document", document)), Map.of(), false);
    }

    @Test
    void crossApplicationRepeatImportUsesSourceIdentityAndCommitsAllChangesOnce() {
        WorkspaceVersionArtifacts.ImportPlan first = service.plan("target", archive("source", "document", "origin", "设计"));
        String targetId = first.mappings().get("document").get("document");
        Assertions.assertNotEquals("document", targetId);
        Assertions.assertEquals(32, targetId.length());
        first.mappings().put("api", Map.of("source-api", "target-api"));
        service.commit(first, "author", false);
        ArgumentCaptor<WorkspaceSyncCommitCommand> command = ArgumentCaptor.forClass(WorkspaceSyncCommitCommand.class);
        Mockito.verify(sync).commitArchive(Mockito.eq("target"), command.capture(), Mockito.any());
        Assertions.assertEquals(2, command.getValue().getOperations().size());
        Assertions.assertEquals("replaceManifest", command.getValue().getOperations().get(0).getKind());
        JSONObject saved = command.getValue().getOperations().get(1).getDraft();
        Assertions.assertEquals(targetId, saved.getString("docId"));
        Assertions.assertEquals("target-api", JSONObject.parseObject(saved.getString("docContent")).getString("optApiId"));
        Assertions.assertEquals("source-api", JSONObject.parseObject(saved.getString("docContent")).getString("description"));
        snapshot.put("fileTree", first.manifest());
        WorkspaceVersionArtifacts.ImportPlan repeat = service.plan("target", archive("source", "document", "origin", "改名"));
        Assertions.assertEquals(targetId, repeat.mappings().get("document").get("document"));
        Assertions.assertEquals(1, repeat.manifest().getJSONArray("nodes").size());
    }

    @Test
    void sameApplicationPreservesObjectAndNodeIdentity() {
        WorkspaceVersionArtifacts.ImportPlan plan = service.plan("target", archive("target", "document", "origin", "设计"));
        Assertions.assertEquals("document", plan.mappings().get("document").get("document"));
        Assertions.assertEquals("file-node", plan.operations().get(0).getNodeId());
        Assertions.assertEquals("document", plan.operations().get(0).getRemoteId());
    }

    @Test
    void repeatedImportCannotResurrectRecycledObjects() {
        ApplicationDocument deleted = new ApplicationDocument();
        deleted.setDocId("document"); deleted.setApplicationId("target"); deleted.setDeleted(true);
        Mockito.when(documents.getDocumentById("document")).thenReturn(deleted);
        Assertions.assertThrows(ObjectException.class, () -> service.plan("target", archive("target", "document", "origin", "设计")));
        Mockito.verify(sync, Mockito.never()).commitArchive(Mockito.any(), Mockito.any(), Mockito.any());
    }
}
