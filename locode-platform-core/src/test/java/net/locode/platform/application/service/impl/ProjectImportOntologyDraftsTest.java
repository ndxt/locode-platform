package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class ProjectImportOntologyDraftsTest {
    private final ProjectImportOntologyDrafts helper = new ProjectImportOntologyDrafts();
    private final ApplicationDocumentDao documents = Mockito.mock(ApplicationDocumentDao.class);
    private final ApplicationDocumentManager manager = Mockito.mock(ApplicationDocumentManager.class);
    private final WorkspaceSyncManager workspace = Mockito.mock(WorkspaceSyncManager.class);
    private final ProjectWriteGateManager gate = Mockito.mock(ProjectWriteGateManager.class);

    ProjectImportOntologyDraftsTest() {
        ReflectionTestUtils.setField(helper, "documents", documents); ReflectionTestUtils.setField(helper, "documentManager", manager);
        ReflectionTestUtils.setField(helper, "workspace", workspace); ReflectionTestUtils.setField(helper, "gate", gate);
        Mockito.when(gate.scopeGeneration("app")).thenReturn("4");
        Mockito.when(manager.saveImportedDocument(Mockito.any(), Mockito.eq("developer"))).thenAnswer(call -> call.getArgument(0));
    }

    @Test
    void matchesOnlyOneRootWithTheExactMappedBodyAndNoRemainingGroups() {
        JSONObject definition = definition(); JSONObject content = JSON.parseObject(definition.toJSONString(JSONWriter.Feature.WriteMapNullValue));
        content.put("x-ontology-group", "");
        JSONObject root = ProjectImportNativeKeys.entity(document("root", content));
        Assertions.assertTrue(ProjectImportOntologyDrafts.matches(List.of(root), definition));
        Assertions.assertFalse(definition.containsKey("x-ontology-group"));
        JSONObject group = ProjectImportNativeKeys.entity(document("group", JSONObject.of("x-ontology-group", "orders")));
        Assertions.assertFalse(ProjectImportOntologyDrafts.matches(List.of(root, group), definition));
        Assertions.assertFalse(ProjectImportOntologyDrafts.matches(List.of(group), definition));
        content.getJSONObject("version").put("number", 8); root.put("docContent", content.toJSONString(JSONWriter.Feature.WriteMapNullValue));
        Assertions.assertFalse(ProjectImportOntologyDrafts.matches(List.of(root), definition));
        root.put("docContent", "unfinished {"); Assertions.assertFalse(ProjectImportOntologyDrafts.matches(List.of(root), definition));
        root.put("docContent", null); Assertions.assertFalse(ProjectImportOntologyDrafts.matches(List.of(root), definition));
    }

    @Test
    void currentDraftsQueriesOnlyActiveOntologyDocumentsInTheExactApplicationAndModule() {
        ApplicationDocument deleted = document("deleted-group", new JSONObject()); deleted.setDeleted(true);
        Mockito.when(documents.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(document("root", new JSONObject()), deleted));
        List<JSONObject> active = helper.currentDrafts("app", "module", false);
        Assertions.assertEquals(1, active.size()); Assertions.assertEquals("root", active.get(0).getString("docId"));
        helper.currentDrafts("app", "module", true);
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class); ArgumentCaptor<Object[]> args = ArgumentCaptor.forClass(Object[].class);
        Mockito.verify(documents, Mockito.times(2)).listObjectsBySql(sql.capture(), args.capture());
        for (String query : sql.getAllValues()) {
            Assertions.assertTrue(query.contains("APPLICATION_ID=? and MODULE_ID=? and DOC_TYPE=?"));
            Assertions.assertTrue(query.contains("order by DOC_ID")); Assertions.assertFalse(query.contains("IS_DELETED"));
        }
        Assertions.assertFalse(sql.getAllValues().get(0).endsWith("for update")); Assertions.assertTrue(sql.getAllValues().get(1).endsWith("for update"));
        for (Object[] values : args.getAllValues()) Assertions.assertArrayEquals(new Object[]{"app", "module", "ontology"}, values);
        Mockito.verifyNoInteractions(manager, workspace, gate);
    }

    @Test
    void replacesTheExistingRootAndRecyclesOnlyItsGroupsThroughOneWorkspaceCommit() {
        ApplicationDocument root = document("root", JSONObject.of("x-ontology-group", "", "old", true)); root.setDocName("Existing name");
        Mockito.when(documents.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(root,
                document("group", JSONObject.of("x-ontology-group", "orders")), document("orphan-group", JSONObject.of("x-ontology-group", "orphan"))));
        JSONObject rootNode = node("root-node", "root", "ontology"); rootNode.put("parentId", "folder");
        snapshot(JSONArray.of(rootNode, node("group-node", "group", "ontology"), node("unrelated", "root", "page")));
        JSONObject definition = definition();
        try (var sql = Mockito.mockStatic(DatabaseOptUtils.class)) {
            sql.when(() -> DatabaseOptUtils.getScalarObjectQuery(Mockito.eq(documents), Mockito.anyString(), Mockito.any(Object[].class))).thenReturn("module");
            Assertions.assertEquals("root", helper.apply(application(), "module", definition, user()));
        }
        ArgumentCaptor<ApplicationDocument> saved = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(manager).saveImportedDocument(saved.capture(), Mockito.eq("developer"));
        Assertions.assertEquals("Existing name", saved.getValue().getDocName());
        JSONObject expected = JSON.parseObject(definition.toJSONString(JSONWriter.Feature.WriteMapNullValue)); expected.put("x-ontology-group", "");
        Assertions.assertEquals(expected, JSON.parseObject(saved.getValue().getDocContent()));
        Assertions.assertTrue(JSON.parseObject(saved.getValue().getDocContent()).getJSONObject("extension").containsKey("nullable"));
        Assertions.assertFalse(definition.containsKey("x-ontology-group"));
        Mockito.verify(manager).deleteDocument("orphan-group"); Mockito.verify(manager, Mockito.never()).deleteDocument("group");
        WorkspaceSyncCommitCommand command = committed(); Assertions.assertEquals("5", command.getBaseRevision()); Assertions.assertEquals("4", command.getExpectedGeneration());
        Assertions.assertEquals(2, command.getOperations().size());
        WorkspaceSyncOperation deletion = command.getOperations().get(0), update = command.getOperations().get(1);
        Assertions.assertEquals("delete", deletion.getKind()); Assertions.assertEquals("group-node", deletion.getNodeId());
        Assertions.assertEquals("metadata", update.getKind()); Assertions.assertEquals("root-node", update.getNodeId());
        Assertions.assertEquals("folder", update.getNode().getString("parentId")); Assertions.assertEquals("6", update.getNode().getString("contentRevision"));
        Assertions.assertEquals("3", update.getExpectedContentRevision());
        var order = Mockito.inOrder(gate, manager, documents, workspace);
        order.verify(gate).requireScope("app", ProjectWriteGateManager.WriteMode.VERSION);
        order.verify(manager).lockDocument("app", null, "workspace", null);
        order.verify(documents).listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class));
        order.verify(manager).saveImportedDocument(Mockito.any(), Mockito.eq("developer"));
        Mockito.verify(workspace, Mockito.never()).commit(Mockito.anyString(), Mockito.any(), Mockito.any());
    }

    @Test
    void missingRootCreatesANewUuid32AndKeepsTheFormalVersionInsideTheDraft() {
        Mockito.when(documents.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of()); snapshot(new JSONArray());
        String id;
        try (var sql = Mockito.mockStatic(DatabaseOptUtils.class)) {
            sql.when(() -> DatabaseOptUtils.getScalarObjectQuery(Mockito.eq(documents), Mockito.anyString(), Mockito.any(Object[].class))).thenReturn("module");
            id = helper.apply(application(), "module", definition(), user());
        }
        Assertions.assertTrue(id.matches("[0-9a-fA-F]{32}"));
        ArgumentCaptor<ApplicationDocument> saved = ArgumentCaptor.forClass(ApplicationDocument.class);
        Mockito.verify(manager).saveImportedDocument(saved.capture(), Mockito.eq("developer"));
        Assertions.assertEquals(7, JSON.parseObject(saved.getValue().getDocContent()).getJSONObject("version").getIntValue("number"));
        WorkspaceSyncOperation operation = committed().getOperations().get(0);
        Assertions.assertEquals(id, operation.getRemoteId()); Assertions.assertEquals(id, operation.getNodeId()); Assertions.assertNull(operation.getNode().get("parentId"));
    }

    @Test
    void ambiguousRootsOrMissingModuleStopBeforeAnyDraftWrite() {
        snapshot(new JSONArray());
        Mockito.when(documents.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(document("one", new JSONObject()), document("two", new JSONObject())));
        try (var sql = Mockito.mockStatic(DatabaseOptUtils.class)) {
            Assertions.assertThrows(ObjectException.class, () -> helper.apply(application(), "module", definition(), user()));
            sql.when(() -> DatabaseOptUtils.getScalarObjectQuery(Mockito.eq(documents), Mockito.anyString(), Mockito.any(Object[].class))).thenReturn("module");
            Assertions.assertThrows(ObjectException.class, () -> helper.apply(application(), "module", definition(), user()));
        }
        Mockito.verify(manager, Mockito.never()).saveImportedDocument(Mockito.any(), Mockito.anyString()); Mockito.verifyNoInteractions(workspace);
    }

    private WorkspaceSyncCommitCommand committed() {
        ArgumentCaptor<WorkspaceSyncCommitCommand> command = ArgumentCaptor.forClass(WorkspaceSyncCommitCommand.class);
        Mockito.verify(workspace).commitArchive(Mockito.eq("app"), command.capture(), Mockito.any()); return command.getValue();
    }
    private void snapshot(JSONArray nodes) {
        ApplicationDocument value = new ApplicationDocument(); value.setDocContent(JSONObject.of("fileTree", JSONObject.of("nodes", nodes, "tombstones", new JSONArray()),
                "workspaceSync", JSONObject.of("mode", "v2", "revision", "5")).toJSONString());
        Mockito.when(manager.lockDocument("app", null, "workspace", null)).thenReturn(value);
    }
    private static JSONObject node(String id, String remote, String type) {
        return JSONObject.of("id", id, "remoteId", remote, "type", "file", "docType", type, "name", id, "parentId", null, "nodeRevision", "2", "contentRevision", "3");
    }
    private static JSONObject definition() { return JSONObject.of("ontologyId", "mapped-name", "version", JSONObject.of("number", 7, "state", "published"),
            "objects", JSONArray.of(false, JSONObject.of("id", "unfinished")), "extension", JSONObject.of("nullable", null)); }
    private static ApplicationDocument document(String id, JSONObject content) {
        ApplicationDocument row = new ApplicationDocument(); row.setDocId(id); row.setApplicationId("app"); row.setModuleId("module"); row.setDocType("ontology");
        row.setDocName(id); row.setDocContent(content.toJSONString(JSONWriter.Feature.WriteMapNullValue)); return row;
    }
    private static ApplicationInfo application() { ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); return app; }
    private static UserInfo user() { UserInfo user = new UserInfo(); user.setUserCode("developer"); return user; }
}
