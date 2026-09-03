package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ModuleManagerImplApplicationMapTest {

    private ModuleInfoDao moduleInfoDao;
    private ModuleManagerImpl manager;
    private ModuleInfo fileModule;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        moduleInfoDao = mock(ModuleInfoDao.class);
        manager = new ModuleManagerImpl();
        ReflectionTestUtils.setField(manager, "moduleInfoDao", moduleInfoDao);
        fileModule = new ModuleInfo();
        fileModule.setModuleId("app-1_files");
        fileModule.setApplicationId("app-1");
        user = new UserInfo();
        user.setUserCode("developer-1");
    }

    @Test
    void returnsEmptySingletonWhenMapDoesNotExist() {
        when(moduleInfoDao.getModuleTableDesignJson("app-1_files")).thenReturn(new JSONObject());
        JSONObject state = manager.getApplicationMap("app-1");
        assertEquals(2, state.getIntValue("schemaVersion"));
        assertEquals(0, state.getIntValue("revision"));
        assertEquals("app-1", state.getJSONObject("draft").getString("applicationId"));
    }

    @Test
    void savesDraftWithoutOverwritingFileTreeOrOtherLocodeIdeData() {
        JSONObject tableDesign = new JSONObject();
        JSONObject locodeIde = new JSONObject();
        locodeIde.put("fileTree", JSONObject.of("revision", 7));
        locodeIde.put("futureFeature", JSONObject.of("enabled", true));
        tableDesign.put("locodeIde", locodeIde);
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files")).thenReturn(tableDesign);

        JSONObject next = manager.updateApplicationMap(fileModule, saveRequest(0), user);
        assertEquals(1, next.getIntValue("revision"));
        ArgumentCaptor<ModuleInfo> captor = ArgumentCaptor.forClass(ModuleInfo.class);
        verify(moduleInfoDao).updateModuleTableDesignJson(captor.capture());
        JSONObject savedLocodeIde = captor.getValue().getTableDesignJson().getJSONObject("locodeIde");
        assertEquals(7, savedLocodeIde.getJSONObject("fileTree").getIntValue("revision"));
        assertTrue(savedLocodeIde.getJSONObject("futureFeature").getBooleanValue("enabled"));
        assertEquals(1, savedLocodeIde.getJSONObject("applicationMap").getIntValue("revision"));
    }

    @Test
    void rejectsStaleRevision() {
        JSONObject tableDesign = tableDesignWithMap(3);
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files")).thenReturn(tableDesign);
        ObjectException error = assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap(fileModule, saveRequest(2), user));
        assertTrue(error.getMessage().contains("APPLICATION_MAP_REVISION_CONFLICT"));
        verify(moduleInfoDao, never()).updateModuleTableDesignJson(any());
    }

    @Test
    void rejectsInvalidRevisionAndUnknownNodeKinds() {
        JSONObject tableDesign = tableDesignWithMap(0);
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files")).thenReturn(tableDesign);
        JSONObject invalidRevision = JSONObject.of("expectedRevision", "0", "schemaVersion", 2, "draft", draft());
        assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap(fileModule, invalidRevision, user));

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
                () -> manager.updateApplicationMap(fileModule, invalidKind, user));
        verify(moduleInfoDao, never()).updateModuleTableDesignJson(any());
    }

    @Test
    void rejectsMalformedNestedContractFields() {
        JSONObject tableDesign = tableDesignWithMap(0);
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files")).thenReturn(tableDesign);
        JSONObject invalidDraft = draft();
        invalidDraft.getJSONObject("viewport").put("zoom", 0);
        invalidDraft.getJSONArray("diagnostics").add(null);

        assertThrows(ObjectException.class, () -> manager.updateApplicationMap(
                fileModule, JSONObject.of("expectedRevision", 0, "schemaVersion", 2, "draft", invalidDraft), user));
        verify(moduleInfoDao, never()).updateModuleTableDesignJson(any());
    }

    @Test
    void acceptsMenuTreeAndItemScopedRoutes() {
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files"))
                .thenReturn(tableDesignWithMap(0));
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

        JSONObject saved = manager.updateApplicationMap(fileModule, JSONObject.of(
                "expectedRevision", 0,
                "schemaVersion", 2,
                "draft", menuDraft), user);

        assertEquals(1, saved.getIntValue("revision"));
        verify(moduleInfoDao).updateModuleTableDesignJson(any());
    }

    @Test
    void rejectsMenuCyclesAndDanglingRouteItems() {
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files"))
                .thenReturn(tableDesignWithMap(0));
        JSONObject cyclicDraft = draft();
        cyclicDraft.getJSONArray("nodes").add(menuNode(true));
        assertThrows(ObjectException.class, () -> manager.updateApplicationMap(
                fileModule,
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
                fileModule,
                JSONObject.of("expectedRevision", 0, "schemaVersion", 2, "draft", danglingDraft),
                user));
        verify(moduleInfoDao, never()).updateModuleTableDesignJson(any());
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
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files"))
                .thenReturn(JSONObject.of("locodeIde", JSONObject.of("applicationMap", legacyState)));

        JSONObject ordinary = JSONObject.of(
                "expectedRevision", 4, "schemaVersion", 2, "draft", draft());
        ObjectException rejected = assertThrows(ObjectException.class,
                () -> manager.updateApplicationMap(fileModule, ordinary, user));
        assertTrue(rejected.getMessage().contains("APPLICATION_MAP_SCHEMA_CONFLICT"));

        ordinary.put("replaceLegacy", true);
        JSONObject replaced = manager.updateApplicationMap(fileModule, ordinary, user);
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
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files"))
                .thenReturn(JSONObject.of("locodeIde", JSONObject.of("applicationMap", legacyState)));

        JSONObject saved = manager.updateApplicationMap(
                fileModule,
                JSONObject.of("expectedRevision", 2, "schemaVersion", 1, "draft", legacyDraft),
                user);

        assertEquals(1, saved.getIntValue("schemaVersion"));
        assertEquals(3, saved.getIntValue("revision"));
    }

    @Test
    void confirmsOnlyTheLatestDraftAndIncrementsBaselineVersion() {
        JSONObject tableDesign = tableDesignWithMap(4);
        tableDesign.getJSONObject("locodeIde").getJSONObject("applicationMap")
                .put("baseline", JSONObject.of("version", 2, "graph", draft()));
        when(moduleInfoDao.getModuleTableDesignJsonForUpdate("app-1_files")).thenReturn(tableDesign);
        JSONObject result = manager.confirmApplicationMapBaseline(
                fileModule, JSONObject.of("expectedRevision", 4), user);
        assertEquals(5, result.getIntValue("revision"));
        assertEquals(3, result.getJSONObject("baseline").getIntValue("version"));
        assertEquals("developer-1", result.getJSONObject("baseline").getString("confirmedBy"));
        assertEquals("app-1", result.getJSONObject("baseline").getJSONObject("graph").getString("applicationId"));
    }

    private JSONObject saveRequest(int revision) {
        return JSONObject.of("expectedRevision", revision, "schemaVersion", 2, "draft", draft());
    }

    private JSONObject tableDesignWithMap(int revision) {
        JSONObject state = JSONObject.of(
                "schemaVersion", 2,
                "revision", revision,
                "draft", draft());
        return JSONObject.of("locodeIde", JSONObject.of("applicationMap", state));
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
