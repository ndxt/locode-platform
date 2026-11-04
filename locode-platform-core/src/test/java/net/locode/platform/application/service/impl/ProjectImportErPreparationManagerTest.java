package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportMappingManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;

class ProjectImportErPreparationManagerTest {
    @Test
    void supplementalErNamesEscapeDatabaseIdsWithoutChangingTheResourceBindings() throws Exception {
        ProjectImportErPreparationManager manager = new ProjectImportErPreparationManager();
        ProjectImportMappingManager mappings = Mockito.mock(ProjectImportMappingManager.class);
        WorkspaceSyncManager workspace = Mockito.mock(WorkspaceSyncManager.class);
        ReflectionTestUtils.setField(manager, "mappings", mappings);
        ReflectionTestUtils.setField(manager, "workspace", workspace);
        ReflectionTestUtils.setField(manager, "targets", Mockito.mock(ProjectImportNativeTargetLoader.class));
        Mockito.when(workspace.getSnapshot("target-app")).thenReturn(JSONObject.of("fileTree", JSONObject.of("nodes", new JSONArray())));
        Mockito.doAnswer(call -> {
            WorkspaceFilePaths.paths(new JSONArray(call.<List<JSONObject>>getArgument(1)));
            return null;
        }).when(workspace).validateImportNodes(Mockito.eq("target-app"), Mockito.anyList());
        ApplicationInfo application = new ApplicationInfo(); application.setApplicationId("target-app"); application.setProjectIdentity("target-project");
        Path fixture = Path.of(getClass().getResource("/project-version-v2/partial-package/manifest.json").toURI()).getParent();
        ProjectArchivePackage archive = ProjectArchiveIO.readDirectory(fixture);
        JSONArray plans = new JSONArray();
        for (String service : List.of("TestOnt02:H2", "TestOnt02%3AH2")) {
            TableStruct draft = ProjectMetadataDraftProjection.draftForImport(JSONObject.of("tableId", service, "serviceId", "source", "tableName", "TASK", "tableType", "T",
                    "columns", JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", "string", "columnLength", 32))), service, service + "-draft", service);
            JSONObject table = plan(service, draft); table.put("targetServiceId", service); table.put("targetDraftId", draft.getTableId()); plans.add(table);
        }
        JSONObject result = manager.plan(application, archive, plans, Map.of(), new JSONArray(), null);
        Assertions.assertTrue(result.getJSONArray("diagnostics").isEmpty());
        Assertions.assertEquals(2, result.getJSONArray("documents").size());
        java.util.Set<String> names = new java.util.HashSet<>();
        for (Object value : result.getJSONArray("documents")) {
            JSONObject document = (JSONObject) value, content = document.getJSONObject("content");
            Assertions.assertNull(document.get("sourceDocId"));
            String service = content.getJSONArray("resources").getJSONObject(0).getString("resourceId");
            Assertions.assertTrue(Set.of("TestOnt02:H2", "TestOnt02%3AH2").contains(service));
            Assertions.assertEquals(service, content.getJSONArray("tables").getJSONObject(0).getString("resourceId"));
            Assertions.assertDoesNotThrow(() -> WorkspaceFilePaths.validateName(document.getString("docName")));
            names.add(document.getString("docName"));
        }
        Assertions.assertEquals(Set.of("TestOnt02%3AH2", "TestOnt02%253AH2"), names);
        Mockito.verify(workspace).validateImportNodes(Mockito.eq("target-app"), Mockito.anyList());
    }

    @Test
    void explicitWinnerSuppliesTheOnlySharedStructureWhileBothSourceFilesKeepTheirOwnLayout() {
        TableStruct chosen = draft("second", "WINNER");
        JSONArray plans = JSONArray.of(plan("first", chosen), plan("second", chosen));
        JSONObject firstFile = document("left", "first", "source-one", 10), secondFile = document("right", "second", "source-two", 90);
        byte[] before = ProjectArchiveSupport.canonicalBytes(firstFile);
        JSONObject first = ProjectImportErPreparationManager.project(firstFile, plans, Map.of("source-one", "target", "source-two", "target"), Set.of());
        JSONObject second = ProjectImportErPreparationManager.project(secondFile, plans, Map.of("source-one", "target", "source-two", "target"), Set.of());
        Assertions.assertArrayEquals(before, ProjectArchiveSupport.canonicalBytes(firstFile));
        for (JSONObject file : java.util.List.of(first, second)) {
            Assertions.assertEquals("keep-extension", file.getString("extension"));
            Assertions.assertEquals(1, file.getJSONArray("tables").size());
            JSONObject member = file.getJSONArray("tables").getJSONObject(0);
            Assertions.assertEquals("target", member.getString("resourceId")); Assertions.assertEquals("TASK", member.getString("tableName"));
            Assertions.assertFalse(member.getJSONObject("sources").containsKey("metadata"));
            JSONObject projected = member.getJSONObject("sources").getJSONObject("draft");
            Assertions.assertEquals("shared-draft", projected.getString("id")); Assertions.assertEquals(chosen.getDraftFingerprint(), projected.getString("draftFingerprint"));
            Assertions.assertEquals("WINNER", projected.getJSONArray("columns").getJSONObject(0).getString("name"));
        }
        Assertions.assertEquals("left", first.getJSONArray("tables").getJSONObject(0).getString("id"));
        Assertions.assertEquals("right", second.getJSONArray("tables").getJSONObject(0).getString("id"));
        Assertions.assertEquals(10, first.getJSONObject("graph").getJSONArray("tables").getJSONObject(0).getJSONObject("position").getIntValue("x"));
        Assertions.assertEquals(90, second.getJSONObject("graph").getJSONArray("tables").getJSONObject(0).getJSONObject("position").getIntValue("x"));
    }

    @Test
    void aliasesInsideOneFileCollapseToTheChosenSourceMemberAndRemapOnlyRealGraphEdges() {
        TableStruct chosen = draft("second", "WINNER");
        JSONObject source = document("left", "first", "source-one", 10), right = document("right", "second", "source-two", 90);
        source.getJSONArray("resources").addAll(right.getJSONArray("resources")); source.getJSONArray("tables").addAll(right.getJSONArray("tables"));
        source.getJSONObject("graph").getJSONArray("tables").addAll(right.getJSONObject("graph").getJSONArray("tables"));
        source.getJSONObject("graph").getJSONArray("tableIds").add("right");
        source.getJSONObject("graph").getJSONArray("relations").add(JSONObject.of("id", "edge", "source", "left", "target", "right", "extension", "keep-edge"));
        JSONObject result = ProjectImportErPreparationManager.project(source, JSONArray.of(plan("first", chosen), plan("second", chosen)), Map.of("source-one", "target", "source-two", "target"), Set.of());
        Assertions.assertEquals(1, result.getJSONArray("tables").size()); Assertions.assertEquals("right", result.getJSONArray("tables").getJSONObject(0).getString("id"));
        Assertions.assertEquals(1, result.getJSONArray("resources").size()); Assertions.assertEquals(JSONArray.of("right"), result.getJSONObject("graph").getJSONArray("tableIds"));
        JSONObject edge = result.getJSONObject("graph").getJSONArray("relations").getJSONObject(0);
        Assertions.assertEquals("right", edge.getString("source")); Assertions.assertEquals("right", edge.getString("target")); Assertions.assertEquals("keep-edge", edge.getString("extension"));
    }

    @Test
    void explicitSkipRemovesTheTableAndItsEdgesButPreservesOtherLayoutAndDatabaseDescriptors() {
        JSONObject source = document("left", "first", "source-one", 10), right = document("right", "second", "source-two", 90);
        source.getJSONArray("resources").addAll(right.getJSONArray("resources")); source.getJSONArray("tables").addAll(right.getJSONArray("tables"));
        source.getJSONObject("graph").getJSONArray("tables").addAll(right.getJSONObject("graph").getJSONArray("tables"));
        source.getJSONObject("graph").getJSONArray("relations").add(JSONObject.of("source", "left", "target", "right"));
        JSONObject result = ProjectImportErPreparationManager.project(source, JSONArray.of(plan("first", draft("first", "ID"))), Map.of("source-one", "target", "source-two", "empty-target"), Set.of("second"));
        Assertions.assertEquals(1, result.getJSONArray("tables").size()); Assertions.assertEquals(2, result.getJSONArray("resources").size());
        Assertions.assertEquals(0, result.getJSONObject("graph").getJSONArray("relations").size());
        Assertions.assertEquals("left", result.getJSONObject("graph").getJSONArray("tables").getJSONObject(0).getString("id"));
    }

    private static JSONObject document(String member, String sourceTable, String database, int x) {
        return JSONObject.of("type", "database-er-module-table-design", "version", 2, "format", "unified", "extension", "keep-extension",
                "resources", JSONArray.of(JSONObject.of("resourceId", database, "resourceName", "Source database")),
                "tables", JSONArray.of(JSONObject.of("id", member, "tableName", "TASK", "resourceId", database, "sources", JSONObject.of("metadata", JSONObject.of("id", sourceTable)))),
                "graph", JSONObject.of("tables", JSONArray.of(JSONObject.of("id", member, "position", JSONObject.of("x", x, "y", 4))), "tableIds", JSONArray.of(member), "relations", new JSONArray(), "groups", new JSONArray()));
    }
    private static TableStruct draft(String source, String column) {
        return ProjectMetadataDraftProjection.draftForImport(JSONObject.of("tableId", source, "serviceId", "source", "tableName", "TASK", "tableType", "T",
                "columns", JSONArray.of(JSONObject.of("columnName", column, "fieldType", "string", "columnLength", 32))), "target", "shared-draft", source);
    }
    private static JSONObject plan(String source, TableStruct chosen) {
        return JSONObject.of("sourceTableId", source, "chosenSourceTableId", chosen.getSourceId(), "targetServiceId", "target", "tableName", "TASK", "targetDraftId", "shared-draft", "draft", JSON.toJSON(chosen));
    }
}
