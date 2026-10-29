package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.WorkspaceReconciliationDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class WorkspaceReconciliationTest {
    private WorkspaceSyncManagerImpl manager;
    private ApplicationDocumentManager documents;
    private WorkspaceReconciliationDao inventory;
    private ApplicationDocument workspace;
    private JSONArray artifacts;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        manager = new WorkspaceSyncManagerImpl();
        WorkspaceGateTestFixture.attach(manager);
        documents = mock(ApplicationDocumentManager.class);
        inventory = mock(WorkspaceReconciliationDao.class);
        workspace = new ApplicationDocument();
        workspace.setDocContent("{\"fileTree\":{\"nodes\":[],\"tombstones\":[]},\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"}}");
        when(documents.getDocumentJson("app", null, "workspace", null)).thenAnswer(call -> JSON.parseObject(workspace.getDocContent()));
        when(documents.lockDocument("app", null, "workspace", null)).thenReturn(workspace);
        doAnswer(call -> { workspace.setDocContent(call.getArgument(1)); return null; })
            .when(documents).updateLockedDocument(eq(workspace), anyString(), anyString(), any());
        artifacts = new JSONArray();
        when(inventory.listArtifacts("app")).thenAnswer(call -> artifacts);
        ApplicationInfoDao apps = mock(ApplicationInfoDao.class);
        ApplicationInfo app = new ApplicationInfo();
        app.setAppName("Application");
        app.setTopUnit("tenant");
        when(apps.getObjectExcludeLazyById("app")).thenReturn(app);
        ReflectionTestUtils.setField(manager, "applicationDocumentManager", documents);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", apps);
        ReflectionTestUtils.setField(manager, "reconciliationDao", inventory);
        user = new UserInfo();
        user.setUserCode("developer");
    }

    private JSONObject artifact(String family, String id, String type, Object content) {
        JSONObject row = JSONObject.of("family", family, "remoteId", id, "name", "same", "content", content, "deleted", "F");
        if (type != null) row.put("docType", type);
        artifacts.add(row);
        return row;
    }

    private JSONObject preview() { return manager.previewReconciliation("app", null); }

    private JSONObject request(JSONObject preview, String operationId) {
        JSONArray selected = new JSONArray();
        for (Object value : preview.getJSONArray("items")) {
            JSONObject item = (JSONObject) value;
            if (!"blocked".equals(item.getString("status"))) selected.add(JSONObject.of("identity", item.get("identity"), "fingerprint", item.get("fingerprint")));
        }
        return JSONObject.of("operationId", operationId, "clientId", "client", "expectedGeneration", "0", "baseRevision", preview.get("revision"),
            "parentId", preview.get("parentId"), "items", selected);
    }

    private void setManifest(JSONArray nodes, JSONArray tombstones) {
        JSONObject current = JSON.parseObject(workspace.getDocContent());
        current.put("fileTree", JSONObject.of("nodes", nodes, "tombstones", tombstones));
        workspace.setDocContent(current.toJSONString());
    }

    private JSONObject node(String id, String remoteId, String name, String docType) {
        JSONObject node = JSONObject.of("id", id, "remoteId", remoteId, "type", "file", "name", name,
            "docType", docType, "createdAt", 1, "updatedAt", 1, "nodeRevision", "0", "contentRevision", "0");
        return node;
    }

    @Test
    void previewCoversEverySupportedFamilyWithoutWritingOrReturningBodies() {
        artifact("page", "page", null, "{\"body\":{\"component\":\"Container\"}}");
        artifact("page", "mobile", null, "{\"surface\":\"mobile\",\"body\":[]}");
        artifact("page", "react", null, "{\"config\":{\"type\":\"react-page\",\"source\":\"private source\"}}");
        artifact("api", "api", null, "{\"nodes\":[],\"edges\":[]}").put("apiTaskType", "P");
        artifact("flow", "flow", null, "{\"nodeList\":[],\"transList\":[]}");
        artifact("document", "tableDesign", "tableDesign", "{\"tables\":[]}");
        artifact("document", "ontology", "ontology", "{\"$schema\":\"locode.business-ontology/v1\",\"objects\":[]}");
        artifact("document", "plan", "plan", "private body");
        artifact("document", "requirement", "requirement", "");
        artifact("document", "document", "custom", "{\"data\":[]}");
        String before = workspace.getDocContent();
        JSONObject response = preview();
        assertEquals(10, response.getJSONArray("items").size());
        assertEquals(9, response.getJSONArray("items").stream().filter(value -> "missing".equals(((JSONObject)value).getString("status"))).count());
        assertEquals("blocked", response.getJSONArray("items").stream().map(value -> (JSONObject) value)
            .filter(value -> "custom".equals(value.getString("docType"))).findFirst().orElseThrow().getString("status"));
        assertFalse(response.toJSONString().contains("private"));
        assertEquals(before, workspace.getDocContent());
        verify(documents, never()).lockDocument(any(), any(), any(), any());
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void nullSummaryDoesNotBlockValidContentAndBodyChangeInvalidatesPreview() {
        JSONObject row = artifact("document", "tableDesign", "tableDesign", "{\"tables\":[]}");
        row.put("docSummary", null);
        JSONObject selection = request(preview(), "op");
        row.put("content", "{\"tables\":[{}]}");
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", selection, user)).getExceptionCode());
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void preservesLocalAliasesAndSameNameDifferentDocuments() {
        artifact("document", "doc-1", "plan", "one");
        artifact("document", "doc-2", "plan", "two");
        artifact("document", "doc-3", "plan", "three");
        setManifest(JSONArray.of(node("local-alias", "doc-1", "same", "plan")), new JSONArray());
        JSONObject response = preview();
        assertEquals("registered", response.getJSONArray("items").getJSONObject(0).getString("status"));
        assertEquals("local-alias", response.getJSONArray("items").getJSONObject(0).getString("nodeId"));
        assertEquals("same (2)", response.getJSONArray("items").getJSONObject(1).getString("proposedName"));
        assertEquals("same (3)", response.getJSONArray("items").getJSONObject(2).getString("proposedName"));
        manager.reconcile("app", request(response, "op"), user);
        JSONArray nodes = JSON.parseObject(workspace.getDocContent()).getJSONObject("fileTree").getJSONArray("nodes");
        assertEquals(3, nodes.size());
        assertEquals("0", nodes.getJSONObject(0).getString("contentRevision"));
    }

    @Test
    void deletedTombstonedPublishedOnlyAndMalformedObjectsCannotBeRegistered() {
        artifact("document", "deleted", "plan", "one").put("deleted", "T");
        artifact("document", "recycled", "plan", "two");
        artifact("document", "broken", "tableDesign", "bad-json");
        artifact("api", "published", null, null).put("publishedOnly", true);
        JSONObject tombstone = node("old-local", "recycled", "same", "plan");
        tombstone.put("deletedAt", "2026-01-01T00:00:00Z");
        setManifest(new JSONArray(), JSONArray.of(tombstone));
        JSONObject response = preview();
        assertTrue(response.getJSONArray("items").stream().allMatch(value -> "blocked".equals(((JSONObject)value).getString("status"))));
        JSONObject item = response.getJSONArray("items").getJSONObject(0);
        JSONObject command = JSONObject.of("expectedGeneration", "0", "operationId", "op", "clientId", "client", "baseRevision", "0", "items", JSONArray.of(item));
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user)).getExceptionCode());
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void blocksDuplicateRemoteReferencesAndCrossFamilyIdentities() {
        artifact("document", "same-id", "plan", "one");
        setManifest(JSONArray.of(node("local-a", "same-id", "first", "plan"), node("local-b", "same-id", "second", "plan")), new JSONArray());
        assertEquals("blocked", preview().getJSONArray("items").getJSONObject(0).getString("status"));
        assertEquals(WorkspaceReconciliation.message("identity"), preview().getJSONArray("items").getJSONObject(0).getString("reason"));
        setManifest(new JSONArray(), new JSONArray());
        artifact("page", "same-id", null, "{}");
        assertTrue(preview().getJSONArray("items").stream().allMatch(value -> "blocked".equals(((JSONObject)value).getString("status"))));
        assertTrue(preview().getJSONArray("items").stream().allMatch(value -> WorkspaceReconciliation.message("identity").equals(((JSONObject)value).getString("reason"))));
    }

    @Test
    void remoteIdTombstoneKeepsRecycleReasonDespiteInvalidContentAndImplicitIdentityConflict() {
        artifact("document", "doc", "tableDesign", "bad-json");
        JSONObject tombstone = node("old-alias", "doc", "same", "tableDesign");
        tombstone.put("deletedAt", "2026-01-01T00:00:00Z");
        setManifest(new JSONArray(), JSONArray.of(tombstone));
        assertBlockedWithReasonAndNoWrite("recycled");
    }

    @Test
    void nodeIdTombstoneKeepsRecycleReasonDespiteInvalidContentAndIncompatibleReference() {
        artifact("document", "doc", "tableDesign", "bad-json");
        JSONObject existing = node("alias", "doc", "same", "plan");
        JSONObject tombstone = node("alias", "different-remote", "old", "plan");
        tombstone.put("deletedAt", "2026-01-01T00:00:00Z");
        setManifest(JSONArray.of(existing), JSONArray.of(tombstone));
        assertBlockedWithReasonAndNoWrite("recycled");
    }

    @Test
    void deletedArtifactKeepsDeletedReasonDespiteInvalidContentAndConflictingReferences() {
        artifact("document", "doc", "tableDesign", "bad-json").put("deleted", "T");
        setManifest(JSONArray.of(node("alias-a", "doc", "one", "plan"),
            node("alias-b", "doc", "two", "plan")), new JSONArray());
        assertBlockedWithReasonAndNoWrite("deleted");
    }

    private void assertBlockedWithReasonAndNoWrite(String reason) {
        String before = workspace.getDocContent();
        JSONObject item = preview().getJSONArray("items").getJSONObject(0);
        assertEquals("blocked", item.getString("status"));
        assertEquals(WorkspaceReconciliation.message(reason), item.getString("reason"));
        JSONObject command = JSONObject.of("expectedGeneration", "0", "operationId", "blocked-op", "clientId", "client", "baseRevision", "0",
            "items", JSONArray.of(JSONObject.of("identity", item.get("identity"), "fingerprint", item.get("fingerprint"))));
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user)).getExceptionCode());
        assertEquals(before, workspace.getDocContent());
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void commitOnlyWritesWorkspaceAndEmitsIncrementalChangesWithInitialContentRevision() {
        artifact("document", "doc", "plan", "private body");
        JSONObject result = manager.reconcile("app", request(preview(), "op"), user);
        assertEquals("1", result.getString("revision"));
        assertEquals("recovered", result.getJSONArray("items").getJSONObject(0).getString("status"));
        JSONObject change = manager.getChanges("app", "0").getJSONArray("changes").getJSONObject(0);
        assertEquals("doc", change.getJSONArray("nodes").getJSONObject(0).getString("remoteId"));
        assertEquals("1", change.getJSONArray("nodes").getJSONObject(0).getString("contentRevision"));
        verify(documents, never()).saveWorkspaceDocument(any(), any());
        verify(documents, never()).restoreDocument(any());
        verify(documents, never()).deleteDocument(anyString());
    }

    @Test
    void replaySurvivesLaterRevisionAndRejectsReusedOperationWithDifferentSelection() {
        artifact("document", "doc", "plan", "body");
        JSONObject command = request(preview(), "op");
        manager.reconcile("app", command, user);
        JSONObject state = JSON.parseObject(workspace.getDocContent());
        state.getJSONObject("workspaceSync").put("revision", "5");
        workspace.setDocContent(state.toJSONString());
        Mockito.clearInvocations(documents, inventory);
        JSONObject replay = manager.reconcile("app", command, user);
        assertTrue(replay.getBooleanValue("idempotentReplay"));
        assertEquals("1", replay.getString("revision"));
        verifyNoInteractions(inventory);
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
        command.put("parentId", "other");
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user)).getExceptionCode());
    }

    @Test
    void revisionRaceAndDeleteAfterPreviewLeaveWorkspaceUntouched() {
        JSONObject artifact = artifact("document", "doc", "plan", "body");
        JSONObject command = request(preview(), "op");
        JSONObject state = JSON.parseObject(workspace.getDocContent());
        state.getJSONObject("workspaceSync").put("revision", "1");
        workspace.setDocContent(state.toJSONString());
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user)).getExceptionCode());
        command.put("baseRevision", "1");
        artifact.put("deleted", "T");
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user)).getExceptionCode());
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void acceptsAnExistingDirectoryAndRejectsADeletedTarget() {
        artifact("document", "doc", "plan", "body");
        JSONObject folder = JSONObject.of("id", "folder", "type", "directory", "name", "design", "createdAt", 1, "updatedAt", 1);
        setManifest(JSONArray.of(folder), new JSONArray());
        JSONObject response = manager.previewReconciliation("app", "folder");
        assertEquals("design", response.getJSONArray("directories").getJSONObject(0).getString("path"));
        JSONObject command = request(response, "op");
        setManifest(new JSONArray(), new JSONArray());
        assertEquals(409, assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user)).getExceptionCode());
        setManifest(JSONArray.of(folder), new JSONArray());
        manager.reconcile("app", command, user);
        assertEquals("folder", JSON.parseObject(workspace.getDocContent()).getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(1).getString("parentId"));
    }

    @Test
    void allRegisteredDoesNotBumpRevisionAndRecordsIdempotentReceipt() {
        artifact("document", "doc", "plan", "body");
        setManifest(JSONArray.of(node("alias", "doc", "same", "plan")), new JSONArray());
        JSONObject command = request(preview(), "op");
        assertEquals("0", manager.reconcile("app", command, user).getString("revision"));
        assertTrue(manager.reconcile("app", command, user).getBooleanValue("idempotentReplay"));
        assertTrue(manager.getChanges("app", "0").getJSONArray("changes").isEmpty());
    }

    @Test
    void rejectsMoreThanOneHundredAndRepeatedSelectionsBeforeWrites() {
        artifact("document", "doc", "plan", "body");
        JSONObject command = request(preview(), "op");
        JSONObject selected = command.getJSONArray("items").getJSONObject(0);
        command.getJSONArray("items").add(selected);
        assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user));
        command.put("items", new JSONArray(java.util.Collections.nCopies(101, selected)));
        assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user));
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void unidentifiedObjectsAndNullMarkdownAreBlockedButExplicitEmptyTextIsAllowed() {
        artifact("page", "page", null, "{}");
        artifact("api", "api", null, "{}");
        artifact("flow", "flow", null, "{}");
        artifact("document", "tableDesign", "tableDesign", "{}");
        artifact("document", "model", "ontology", "{}");
        artifact("document", "null-md", "plan", null);
        artifact("document", "empty-md", "plan", "");
        JSONArray items = preview().getJSONArray("items");
        assertEquals(6, items.stream().map(value -> (JSONObject) value).filter(item -> "blocked".equals(item.getString("status"))).count());
        assertEquals("missing", items.stream().map(value -> (JSONObject) value)
            .filter(item -> "empty-md".equals(item.getString("remoteId"))).findFirst().orElseThrow().getString("status"));
    }

    @Test
    void recognizesLegacyDatabaseGraphPageAndReactConfigurations() {
        for (String field : List.of("type", "docType", "pageType")) {
            JSONObject config = JSONObject.of(field, "react-page", "source", "export default () => null");
            artifact("page", "react-" + field, null, JSONObject.of("page", JSONObject.of("config", config.toJSONString())).toJSONString());
        }
        artifact("page", "mobile-only", null, null).put("mobileContent", "{\"body\":[]}");
        artifact("document", "legacy-db", "tableDesign", "{\"tableList\":[]}");
        artifact("flow", "editor-flow", null, "{\"type\":\"workflow-flow\",\"nodes\":[],\"edges\":[]}");
        artifact("api", "editor-api", null, null).put("schemaProps", "{\"gatewayEditorDocument\":{\"type\":\"api-gateway\",\"nodes\":[],\"edges\":[]}}");
        JSONArray items = preview().getJSONArray("items");
        assertTrue(items.stream().map(value -> (JSONObject) value).allMatch(item -> "missing".equals(item.getString("status"))));
        assertEquals(3, items.stream().map(value -> (JSONObject) value).filter(item -> "react-page".equals(item.getString("docType"))).count());
    }

    @Test
    void canonicalDocTypeMatchesNativeDocumentAndMismatchIsBlocked() {
        artifact("document", "doc", "plan", "body");
        JSONObject legacy = node("alias", "doc", "same", "plan");
        setManifest(JSONArray.of(legacy), new JSONArray());
        assertEquals("registered", preview().getJSONArray("items").getJSONObject(0).getString("status"));
        legacy.put("docType", "requirement");
        setManifest(JSONArray.of(legacy), new JSONArray());
        assertEquals("blocked", preview().getJSONArray("items").getJSONObject(0).getString("status"));
    }

    private JSONObject consistency() {
        when(inventory.listArtifactMetadata("app")).thenAnswer(call -> artifacts);
        return manager.previewConsistency("app", null);
    }

    @Test
    void consistencyRemovesTwoMissingDatabaseReferencesWithoutWritingArtifacts() {
        artifact("document", "real", "tableDesign", "private-body");
        setManifest(JSONArray.of(node("n1", "gone1", "one", "tableDesign"),
            node("n2", "gone2", "two", "tableDesign"),
            node("n3", "real", "three", "tableDesign")), new JSONArray());
        JSONObject preview = consistency();
        assertEquals(2, preview.getJSONObject("counts").getIntValue("remove-stale"));
        assertFalse(preview.toJSONString().contains("private-body"));
        JSONObject command = request(preview, "repair-db"); command.put("scope", "consistency");
        JSONObject result = manager.reconcile("app", command, user);
        JSONObject manifest = manager.getSnapshot("app").getJSONObject("fileTree");
        assertEquals(1, manifest.getJSONArray("nodes").size());
        assertEquals("n3", manifest.getJSONArray("nodes").getJSONObject(0).getString("id"));
        assertTrue(manifest.getJSONArray("tombstones").isEmpty());
        assertEquals(result.getString("revision"), manager.reconcile("app", command, user).getString("revision"));
        assertEquals(0, consistency().getJSONObject("counts").getIntValue("remove-stale"));
        verify(inventory, never()).listArtifacts(anyString());
        verify(documents, never()).deleteDocumentPermanently(anyString());
    }

    @Test
    void consistencyRecyclesDeletedRecordsAndReactivatesOnlyDatabaseActiveRecords() {
        artifact("document", "deleted", "tableDesign", null).put("deleted", "T");
        artifact("document", "unregistered-deleted", "plan", null).put("deleted", "T");
        artifact("document", "active", "requirement", "text");
        setManifest(JSONArray.of(node("deleted-node", "deleted", "deleted", "tableDesign")),
            JSONArray.of(node("active-node", "active", "active", "requirement"),
                node("gone-tombstone", "gone", "gone", "plan")));
        JSONObject command = request(consistency(), "repair-recycle"); command.put("scope", "consistency");
        manager.reconcile("app", command, user);
        JSONObject manifest = manager.getSnapshot("app").getJSONObject("fileTree");
        assertEquals(1, manifest.getJSONArray("nodes").size());
        assertEquals("active-node", manifest.getJSONArray("nodes").getJSONObject(0).getString("id"));
        assertEquals(2, manifest.getJSONArray("tombstones").size());
        assertTrue(manifest.getJSONArray("tombstones").stream().allMatch(value -> ((JSONObject) value).getString("deletedAt") != null));
        assertEquals(0, consistency().getJSONObject("counts").getIntValue("recycle"));
    }

    @Test
    void consistencyBlocksPublishedOnlyAndUnknownIdentitiesAndChecksPreviewsAgain() {
        artifact("page", "published", null, null).put("publishedOnly", true);
        JSONObject ambiguous = node("local-only", null, "not-saved", "tableDesign");
        setManifest(JSONArray.of(ambiguous, node("gone-node", "gone", "gone", "tableDesign")), new JSONArray());
        JSONObject preview = consistency();
        assertEquals(2, preview.getJSONObject("counts").getIntValue("blocked"));
        JSONObject command = request(preview, "repair-stale"); command.put("scope", "consistency");
        artifact("document", "gone", "tableDesign", "newly-saved");
        assertThrows(ObjectException.class, () -> manager.reconcile("app", command, user));
        assertEquals(2, manager.getSnapshot("app").getJSONObject("fileTree").getJSONArray("nodes").size());
    }
    @Test
    void consistencyBlocksCrossFamilyIdentityCollisionsAndDoesNotLoadRegisteredBodies() {
        artifact("document", "same-id", "tableDesign", null);
        artifact("api", "same-id", null, null);
        artifact("page", "page", null, null);
        setManifest(JSONArray.of(node("page-node", "page", "Page", "react-page")), new JSONArray());
        JSONObject result = consistency();
        assertEquals(2, result.getJSONObject("counts").getIntValue("blocked"));
        verify(inventory, never()).readPageTypeSource(anyString(), anyString());
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void consistencyDoesNotTreatQueryFailureAsMissing() {
        setManifest(JSONArray.of(node("node", "remote", "Keep", "tableDesign")), new JSONArray());
        when(inventory.listArtifactMetadata("app")).thenThrow(new ObjectException(403, "denied"));
        assertThrows(ObjectException.class, () -> manager.previewConsistency("app", null));
        verify(documents, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void consistencyReadsOnlyNewPageSubtypeAndPreservesNestedDirectories() {
        artifact("page", "new-page", null, null);
        artifact("page", "existing-page", null, null);
        when(inventory.readPageTypeSource("app", "new-page")).thenReturn(JSONObject.of("mobileContent", "{\"body\":[]}"));
        JSONObject parent = JSONObject.of("id", "parent", "type", "directory", "name", "Design", "createdAt", 1, "updatedAt", 1);
        JSONObject child = JSONObject.of("id", "child", "type", "directory", "name", "Pages", "parentId", "parent", "createdAt", 1, "updatedAt", 1);
        setManifest(JSONArray.of(parent, child, node("existing-node", "existing-page", "Page", "react-page")), new JSONArray());
        when(inventory.listArtifactMetadata("app")).thenAnswer(call -> artifacts);
        JSONObject result = manager.previewConsistency("app", "child");
        assertTrue(result.getJSONArray("directories").stream().anyMatch(value -> "Design/Pages".equals(((JSONObject)value).getString("path"))));
        JSONObject selected = request(result, "new-mobile"); selected.put("scope", "consistency");
        manager.reconcile("app", selected, user);
        assertEquals(4, manager.getSnapshot("app").getJSONObject("fileTree").getJSONArray("nodes").size());
        verify(inventory, never()).readPageTypeSource("app", "existing-page");
        assertEquals(0, consistency().getJSONObject("counts").getIntValue("register"));
    }

    @Test
    void consistencyRepairsIncompleteLegacyRecycleMetadataWithoutRestoringDraft() {
        artifact("document", "deleted-doc", "tableDesign", null).put("deleted", "T");
        JSONObject tombstone = JSONObject.of("id", "node-alias", "remoteId", "deleted-doc", "docType", "tableDesign");
        setManifest(new JSONArray(), JSONArray.of(tombstone));
        JSONObject preview = consistency();
        assertEquals(1, preview.getJSONObject("counts").getIntValue("recycle"));
        JSONObject command = request(preview, "repair-old-tombstone"); command.put("scope", "consistency");
        manager.reconcile("app", command, user);
        JSONObject tree = manager.getSnapshot("app").getJSONObject("fileTree");
        assertTrue(tree.getJSONArray("nodes").isEmpty());
        JSONObject repaired = tree.getJSONArray("tombstones").getJSONObject(0);
        assertEquals("node-alias", repaired.getString("id"));
        assertEquals("file", repaired.getString("type"));
        assertNotNull(repaired.getString("deletedAt"));
        assertNotNull(repaired.getString("name"));
        verify(documents, never()).restoreDocument(anyString());
    }

}
