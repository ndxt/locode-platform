package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ApplicationMapManagerImplTest {

    private ApplicationDocumentManager documentManager;
    private ApplicationMapManagerImpl manager;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        documentManager = mock(ApplicationDocumentManager.class);
        manager = new ApplicationMapManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationDocumentManager", documentManager);
        user = new UserInfo();
        user.setUserCode("developer-1");
    }

    @Test
    void returnsEmptySingletonWhenMapDoesNotExist() {
        when(documentManager.getDocumentJson("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(null);
        JSONObject state = manager.getApplicationMap("app-1");
        assertEquals(2, state.getIntValue("schemaVersion"));
        assertEquals(0, state.getIntValue("revision"));
        assertEquals("app-1", state.getJSONObject("draft").getString("applicationId"));
    }

    @Test
    void savesDraftAsStandaloneDocument() {
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(null));
        JSONObject next = manager.updateApplicationMap("app-1", saveRequest(0), user);
        assertEquals(1, next.getIntValue("revision"));
        ArgumentCaptor<String> captor = ArgumentCaptor.forClass(String.class);
        verify(documentManager).updateLockedDocument(any(), captor.capture(), eq("developer-1"), any());
        JSONObject saved = JSONObject.parseObject(captor.getValue());
        assertEquals(1, saved.getIntValue("revision"));
        assertEquals(2, saved.getIntValue("schemaVersion"));
    }

    @Test
    void rejectsStaleRevision() {
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(mapState(3)));
        ObjectException error = assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap("app-1", saveRequest(2), user));
        assertTrue(error.getMessage().contains("APPLICATION_MAP_REVISION_CONFLICT"));
        verify(documentManager, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void rejectsInvalidRevisionAndUnknownNodeKinds() {
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(mapState(0)));
        JSONObject invalidRevision = JSONObject.of("expectedRevision", "0", "schemaVersion", 2, "draft", draft());
        assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap("app-1", invalidRevision, user));

        JSONObject invalidDraft = draft();
        invalidDraft.getJSONArray("nodes").add(JSONObject.of(
                "id", "node-1",
                "kind", "unknown",
                "title", "错误节点",
                "descriptionMarkdown", "",
                "position", JSONObject.of("x", 0, "y", 0),
                "syncStatus", "planned"));
        JSONObject invalidKind = JSONObject.of("expectedRevision", 0, "schemaVersion", 2, "draft", invalidDraft);
        assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap("app-1", invalidKind, user));
        verify(documentManager, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void rejectsMalformedNestedContractFields() {
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(mapState(0)));
        JSONObject invalidDraft = draft();
        invalidDraft.getJSONObject("viewport").put("zoom", 0);
        invalidDraft.getJSONArray("diagnostics").add(null);

        assertThrows(ObjectException.class, () -> manager.updateApplicationMap(
                "app-1", JSONObject.of("expectedRevision", 0, "schemaVersion", 2, "draft", invalidDraft), user));
        verify(documentManager, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void acceptsMenuTreeAndItemScopedRoutes() {
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(mapState(0)));
        JSONObject menuDraft = draft();
        menuDraft.getJSONArray("nodes").add(menuNode(false));
        menuDraft.getJSONArray("nodes").add(surfaceNode("page-1"));
        menuDraft.getJSONArray("edges").add(JSONObject.of(
                "id", "menu-page",
                "source", "menu-tree",
                "target", "page-1",
                "relation", "routes",
                "sourceMenuItemId", "menu-list",
                "origin", "manual"));

        JSONObject saved = manager.updateApplicationMap("app-1", JSONObject.of(
                "expectedRevision", 0,
                "schemaVersion", 2,
                "draft", menuDraft), user);

        assertEquals(1, saved.getIntValue("revision"));
        verify(documentManager).updateLockedDocument(any(), any(), eq("developer-1"), any());
    }

    @Test
    void rejectsMenuCyclesAndDanglingRouteItems() {
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(mapState(0)));
        JSONObject cyclicDraft = draft();
        cyclicDraft.getJSONArray("nodes").add(menuNode(true));
        assertThrows(ObjectException.class, () -> manager.updateApplicationMap(
                "app-1",
                JSONObject.of("expectedRevision", 0, "schemaVersion", 2, "draft", cyclicDraft),
                user));

        JSONObject danglingDraft = draft();
        danglingDraft.getJSONArray("nodes").add(menuNode(false));
        danglingDraft.getJSONArray("nodes").add(surfaceNode("page-1"));
        danglingDraft.getJSONArray("edges").add(JSONObject.of(
                "id", "menu-page",
                "source", "menu-tree",
                "target", "page-1",
                "relation", "routes",
                "sourceMenuItemId", "missing-item",
                "origin", "manual"));
        assertThrows(ObjectException.class, () -> manager.updateApplicationMap(
                "app-1",
                JSONObject.of("expectedRevision", 0, "schemaVersion", 2, "draft", danglingDraft),
                user));
        verify(documentManager, never()).updateLockedDocument(any(), any(), any(), any());
    }

    @Test
    void onlyAllowsExplicitLegacyReplacementAndClearsTheOldBaseline() {
        JSONObject legacyDraft = JSONObject.of(
                "id", "app-1_application_map", "applicationId", "app-1", "name", "旧地图",
                "layoutDirection", "horizontal", "viewport", JSONObject.of("x", 0, "y", 0, "zoom", 1),
                "showApiNodes", false, "nodes", new JSONArray(), "edges", new JSONArray(),
                "ignoredSourceKeys", new JSONArray(), "diagnostics", new JSONArray(),
                "unlinkedResources", new JSONArray());
        JSONObject legacyState = JSONObject.of(
                "schemaVersion", 1, "revision", 4, "draft", legacyDraft,
                "baseline", JSONObject.of("version", 3, "graph", legacyDraft));
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(legacyState));

        JSONObject ordinary = JSONObject.of(
                "expectedRevision", 4, "schemaVersion", 2, "draft", draft());
        ObjectException rejected = assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap("app-1", ordinary, user));
        assertTrue(rejected.getMessage().contains("APPLICATION_MAP_SCHEMA_CONFLICT"));

        ordinary.put("replaceLegacy", true);
        JSONObject replaced = manager.updateApplicationMap("app-1", ordinary, user);
        assertEquals(2, replaced.getIntValue("schemaVersion"));
        assertEquals(5, replaced.getIntValue("revision"));
        assertFalse(replaced.containsKey("baseline"));
    }

    @Test
    void keepsLegacySameVersionSaveCompatible() {
        JSONObject legacyDraft = JSONObject.of(
                "id", "app-1_application_map", "applicationId", "app-1", "name", "旧地图",
                "layoutDirection", "horizontal", "viewport", JSONObject.of("x", 0, "y", 0, "zoom", 1),
                "showApiNodes", false, "nodes", new JSONArray(), "edges", new JSONArray(),
                "ignoredSourceKeys", new JSONArray(), "diagnostics", new JSONArray(),
                "unlinkedResources", new JSONArray());
        JSONObject legacyState = JSONObject.of(
                "schemaVersion", 1, "revision", 2, "draft", legacyDraft);
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(legacyState));

        JSONObject saved = manager.updateApplicationMap(
                "app-1",
                JSONObject.of("expectedRevision", 2, "schemaVersion", 1, "draft", legacyDraft),
                user);

        assertEquals(1, saved.getIntValue("schemaVersion"));
        assertEquals(3, saved.getIntValue("revision"));
    }

    @Test
    void confirmsOnlyTheLatestDraftAndIncrementsBaselineVersion() {
        JSONObject state = mapState(4);
        state.put("baseline", JSONObject.of("version", 2, "graph", draft()));
        when(documentManager.lockDocument("app-1", null, ApplicationDocument.DOC_TYPE_APPLICATION_MAP))
                .thenReturn(documentWithMap(state));
        JSONObject result = manager.confirmApplicationMapBaseline(
                "app-1", JSONObject.of("expectedRevision", 4), user);
        assertEquals(5, result.getIntValue("revision"));
        assertEquals(3, result.getJSONObject("baseline").getIntValue("version"));
        assertEquals("developer-1", result.getJSONObject("baseline").getString("confirmedBy"));
        assertEquals("app-1", result.getJSONObject("baseline").getJSONObject("graph").getString("applicationId"));
    }

    private JSONObject saveRequest(int revision) {
        return JSONObject.of("expectedRevision", revision, "schemaVersion", 2, "draft", draft());
    }

    private JSONObject mapState(int revision) {
        return JSONObject.of(
                "schemaVersion", 2,
                "revision", revision,
                "draft", draft());
    }

    /**
     * 构造加锁后的 applicationMap 文档行（内容即地图状态本身，不再有 locodeIde 包装）
     */
    private ApplicationDocument documentWithMap(JSONObject state) {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId(ApplicationDocument.buildDocId(
                "app-1", "app-1", ApplicationDocument.DOC_TYPE_APPLICATION_MAP, null));
        document.setApplicationId("app-1");
        document.setModuleId("app-1");
        document.setDocType(ApplicationDocument.DOC_TYPE_APPLICATION_MAP);
        document.setDocContent(state == null ? null : state.toJSONString());
        return document;
    }

    private JSONObject draft() {
        return JSONObject.of(
                "id", "app-1_application_map",
                "applicationId", "app-1",
                "name", "应用地图",
                "layoutDirection", "horizontal",
                "viewport", JSONObject.of("x", 0, "y", 0, "zoom", 1),
                "implementationResources", new JSONArray(),
                "nodes", new JSONArray(),
                "edges", new JSONArray(),
                "ignoredSourceKeys", new JSONArray(),
                "diagnostics", new JSONArray(),
                "unlinkedResources", new JSONArray());
    }

    private JSONObject menuNode(boolean cyclic) {
        JSONArray items = new JSONArray();
        items.add(JSONObject.of(
                "id", "menu-root",
                "title", "会议管理",
                "descriptionMarkdown", "",
                "origin", "manual",
                "syncStatus", "planned",
                "parentItemId", cyclic ? "menu-list" : null));
        items.add(JSONObject.of(
                "id", "menu-list",
                "title", "会议列表",
                "descriptionMarkdown", "",
                "origin", "manual",
                "syncStatus", "planned",
                "parentItemId", "menu-root"));
        return JSONObject.of(
                "id", "menu-tree",
                "kind", "menu",
                "title", "Web 菜单",
                "descriptionMarkdown", "",
                "position", JSONObject.of("x", 0, "y", 0),
                "items", items,
                "syncStatus", "planned");
    }

    private JSONObject surfaceNode(String id) {
        return JSONObject.of(
                "id", id,
                "kind", "surface",
                "surfaceKind", "page",
                "title", "会议列表",
                "descriptionMarkdown", "",
                "position", JSONObject.of("x", 320, "y", 0),
                "features", new JSONArray(),
                "syncStatus", "planned");
    }
}
