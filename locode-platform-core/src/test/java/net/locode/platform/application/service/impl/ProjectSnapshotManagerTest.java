package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** Native domain rows with unchanged string bodies, not editor-format codec envelopes. */
class ProjectSnapshotManagerTest {
    private final ProjectSnapshotManagerImpl manager = new ProjectSnapshotManagerImpl();

    @Test
    void captureAuthorizesLoadedTenantAndRejectsUnavailableProjectBeforeAnyDomainRead() {
        ApplicationInfoDao applicationDao = Mockito.mock(ApplicationInfoDao.class);
        ProjectSnapshotDatabaseLoader loader = Mockito.mock(ProjectSnapshotDatabaseLoader.class);
        ProjectStaticAssets staticAssets = Mockito.mock(ProjectStaticAssets.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applicationDao);
        ReflectionTestUtils.setField(manager, "loader", loader);
        ReflectionTestUtils.setField(manager, "staticAssets", staticAssets);
        LoadedProject loaded = mixed(); ApplicationInfo app = loaded.application(); app.setAppStatus("T");
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        ProjectSnapshotRequest request = all(ProjectSnapshotRequest.SnapshotType.DRAFT);
        Mockito.when(applicationDao.getApplicationForUpdate("app")).thenReturn(app);
        Mockito.when(loader.load(app, request.snapshotType())).thenReturn(loaded);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchiveIO.validate(manager.capture("app", request, user));
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "developer"));
            Mockito.verify(loader).load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
            Mockito.verify(staticAssets).capture(app, user);
            Mockito.clearInvocations(loader, staticAssets);
            app.setAppStatus("F");
            Assertions.assertThrows(ObjectException.class, () -> manager.capture("app", request, user));
            Mockito.verifyNoInteractions(loader, staticAssets);
            app.setAppStatus("T");
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "developer"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic permission denial"));
            Assertions.assertThrows(ObjectException.class, () -> manager.capture("app", request, user));
            Mockito.verifyNoInteractions(loader, staticAssets);
            Mockito.when(applicationDao.getApplicationForUpdate("missing")).thenReturn(null);
            Assertions.assertThrows(ObjectException.class, () -> manager.capture("missing", request, user));
            Mockito.verifyNoInteractions(loader, staticAssets);
        }
    }

    @Test
    void projectCapturesAndFrozenSelectionsIncludeStaticBytes() {
        ApplicationInfoDao applicationDao = Mockito.mock(ApplicationInfoDao.class);
        ProjectSnapshotDatabaseLoader loader = Mockito.mock(ProjectSnapshotDatabaseLoader.class);
        ProjectStaticAssets staticAssets = Mockito.mock(ProjectStaticAssets.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applicationDao);
        ReflectionTestUtils.setField(manager, "loader", loader);
        ReflectionTestUtils.setField(manager, "staticAssets", staticAssets);
        LoadedProject loaded = mixed();
        ApplicationInfo app = loaded.application();
        app.setAppStatus("T");
        UserInfo user = new UserInfo();
        user.setUserCode("developer");
        String path = ProjectArchiveLayout.STATIC_PREFIX + "图片/logo.png";
        byte[] image = {(byte) 0x89, 0x50, 0x4e, 0x47};
        Mockito.when(applicationDao.getApplicationForUpdate("app")).thenReturn(app);
        Mockito.when(loader.load(Mockito.same(app), Mockito.any())).thenReturn(loaded);
        Mockito.when(staticAssets.capture(app, user)).thenReturn(Map.of(path, image));
        try (var ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            for (ProjectSnapshotRequest.SnapshotType type : ProjectSnapshotRequest.SnapshotType.values()) {
                ProjectArchivePackage full = manager.capture("app", all(type), user);
                Assertions.assertArrayEquals(image, full.files().get(path));
                ProjectSnapshotRequest selection = new ProjectSnapshotRequest(type,
                        ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(key("module", "moduleId", "business")));
                ProjectArchivePackage partial = manager.selectArchive(full, selection, user.getUserCode());
                Assertions.assertEquals("PARTIAL", partial.manifest().getString("packageScope"));
                Assertions.assertArrayEquals(image, partial.files().get(path));
                Assertions.assertEquals(ProjectArchiveSupport.sha256(image),
                        partial.manifest().getJSONArray("files").stream().map(value -> (JSONObject) value)
                                .filter(file -> path.equals(file.getString("path"))).findFirst().orElseThrow().getString("sha256"));
            }
            Assertions.assertFalse(manager.captureForObjectCommit("app", user).files().containsKey(path));
        }
        Mockito.verify(staticAssets, Mockito.times(ProjectSnapshotRequest.SnapshotType.values().length)).capture(app, user);
    }

    @Test
    void fullDraftCoversAllFamiliesAndRoundTripsOriginalReactAndNonNodeDocuments() throws Exception {
        LoadedProject loaded = mixed();
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchiveIO.validate(archive);
        Set<String> kinds = kinds(archive);
        Set<String> expected = new HashSet<>(ProjectArchiveSupport.KINDS); expected.remove("external-file"); expected.remove("ontology");
        Assertions.assertEquals(expected, kinds);
        JSONObject workspace = jsonFile(archive, ".locode/workspace.json");
        String originalWorkspace = loaded.definitions().stream().filter(value -> "workspace-document".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body().getString("docContent");
        Assertions.assertEquals(JSON.parseObject(originalWorkspace), workspace.getJSONObject("docContent"));
        JSONObject originalTree = JSON.parseObject(originalWorkspace).getJSONObject("fileTree");
        Assertions.assertEquals(1, originalTree.getJSONArray("tombstones").size());
        Assertions.assertTrue(originalTree.containsKey("archiveSources"));
        Assertions.assertTrue(JSON.parseObject(originalWorkspace).containsKey("workspaceSync"));
        Assertions.assertEquals(3, JSON.parseArray(text(archive, ".locode/workspace-nodes.json")).getJSONObject(0).getIntValue("nodeRevision"));
        JSONObject reactBody = jsonFile(archive, "业务/组件.page.tsx.json");
        Assertions.assertFalse(archive.files().keySet().stream().anyMatch(path -> path.startsWith("workspace/")));
        Assertions.assertTrue(archive.manifest().getJSONArray("files").stream()
                .map(value -> ((JSONObject) value).getString("path"))
                .anyMatch("业务/组件.page.tsx.json"::equals));
        Assertions.assertEquals("page-react", reactBody.getString("pageId"));
        Assertions.assertEquals("export default () => <div>api-cycle-a</div>;\n", reactBody.getJSONObject("pageDefinition").getJSONObject("config").getString("source"));
        Assertions.assertEquals("export const label = 'page-desktop';\n", reactBody.getJSONObject("pageDefinition").getJSONObject("config").getJSONObject("modules").getString("./lib/title.ts"));
        Assertions.assertFalse(archive.files().keySet().stream().anyMatch(path -> path.contains(".modules/") || path.contains("artifact-index")));
        for (Object value : archive.manifest().getJSONArray("objects")) for (Object definition : ((JSONObject) value).getJSONArray("definitions")) {
            JSONArray locations = ((JSONObject) definition).getJSONArray("locations");
            boolean ontology = "ontology".equals(((JSONObject) value).getJSONObject("objectKey").getString("kind"));
            Assertions.assertEquals(ontology ? 2 : 1, locations.size());
            Assertions.assertEquals(ontology ? Set.of("BODY", "DEPENDENCIES") : Set.of("BODY"), values(locations, "role"));
            Assertions.assertEquals("BODY", locations.getJSONObject(0).getString("role"));
        }
        Assertions.assertTrue(archive.files().keySet().stream().anyMatch(path -> path.startsWith(".locode/orphans/document/")));
        Assertions.assertEquals("login-default", jsonFile(archive, ".locode/application.json").getJSONObject("appSetUp").getJSONObject("loginPage").getString("id"));
        Assertions.assertEquals("zh_CN", jsonFile(archive, ".locode/application.json").getJSONObject("appSetUp").get("i18n"));
        ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
        Assertions.assertEquals(archive.manifest(), restored.manifest());
        Assertions.assertEquals(archive.manifest().getString("contentDigest"), ProjectArchiveSupport.contentDigest(restored.manifest()));
        List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(restored);
        int expectedDefinitions = 0;
        for (Object value : archive.manifest().getJSONArray("objects")) expectedDefinitions += ((JSONObject) value).getJSONArray("definitions").size();
        Assertions.assertEquals(expectedDefinitions, definitions.size());
        JSONObject nativeWorkspace = decoded(definitions, "document", "docId", "workspace-document", "CURRENT", null).body();
        Assertions.assertEquals("workspace-document", nativeWorkspace.getString("docId"));
        Assertions.assertEquals("workspace", nativeWorkspace.getString("docType"));
        assertWorkspaceArchiveMatchesDatabase(nativeWorkspace, workspace);
        Assertions.assertEquals(JSON.parseObject(originalWorkspace), JSON.parseObject(nativeWorkspace.getString("docContent")));
        Assertions.assertNotNull(decoded(definitions, "page", "pageId", "page-mobile", "DRAFT", "0").body().getJSONObject("appPageDefinition"));
        Assertions.assertEquals("# 计划\n必须保持普通文字 page-desktop。\n", decoded(definitions, "document", "docId", "plan", "CURRENT", null).body().getString("docContent"));
        Assertions.assertEquals("D1", decoded(definitions, "page", "pageId", "page-desktop", "DRAFT", "0").body().getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        Assertions.assertTrue(definitions.stream().filter(value -> Set.of("page", "api", "flow").contains(value.objectKey().getString("kind")))
                .allMatch(value -> "DRAFT".equals(value.state()) && "0".equals(value.version())));
        Assertions.assertEquals("table-formal", decoded(definitions, "table", "tableId", "table-formal", "FORMAL_BASELINE", null).body().getJSONArray("columns").getJSONObject(0).getString("tableId"));
        Assertions.assertFalse(decoded(definitions, "table", "tableId", "table-formal", "FORMAL_BASELINE", null).body().containsKey("sourceId"));
        Assertions.assertEquals("table-draft", decoded(definitions, "table", "tableId", "table-draft", "DRAFT", "0").body().getString("sourceId"));
        Assertions.assertEquals("business", decoded(definitions, "module", "moduleId", "business", "CURRENT", null).body().getString("sourceId"));
        Assertions.assertEquals("api-cycle-a", decoded(definitions, "api", "optApiId", "api-cycle-a", "DRAFT", "0").body().getString("sourceId"));
        Assertions.assertEquals("self", definitions.stream().filter(value -> "role".equals(value.objectKey().getString("kind")) && value.sourceKey().containsKey("optApiId")).findFirst().orElseThrow().body().getString("optScopeCodes"));
        Assertions.assertEquals("annual", decoded(definitions, "catalog", "catalogCode", "catalog", "CURRENT", null).body().getJSONArray("dataDictionaries").getJSONObject(0).getString("dataCode"));
        JSONObject nativeFlow = decoded(definitions, "flow", "flowCode", "approval", "DRAFT", "0").body();
        Assertions.assertEquals("approval", nativeFlow.getString("sourceId"));
        Assertions.assertEquals("start", nativeFlow.getJSONArray("nodeList").getJSONObject(0).getString("nodeId"));
        Assertions.assertEquals("approval", nativeFlow.getJSONArray("nodeList").getJSONObject(0).getString("flowCode"));
        Assertions.assertEquals(0, nativeFlow.getJSONArray("nodeList").getJSONObject(0).getIntValue("flowVersion"));
        Assertions.assertEquals("start", nativeFlow.getJSONArray("transList").getJSONObject(0).getString("startNodeId"));
        for (ProjectArchiveIO.DecodedDefinition value : definitions) {
            Assertions.assertEquals(ProjectArchiveSupport.objectKey(value.objectKey().getString("kind"), value.sourceKey()), value.objectKey());
            JSONObject callerBody = value.body(); callerBody.put("callerMutation", true);
            Assertions.assertFalse(value.body().containsKey("callerMutation"));
        }
    }

    @Test
    void compactSystemLayoutRoundTripsDraftAndReleaseBodiesThroughManifestPointers() throws Exception {
        Set<String> expectedConfig = Set.of(
                ".locode/config/modules.json", ".locode/config/data-scope.json",
                ".locode/config/role/applicant/roleinfo.json", ".locode/config/role/applicant/rolepower.json",
                ".locode/config/flow-role/business.json", ".locode/config/flow-organize/business.json",
                ".locode/config/flow-stage/business.json", ".locode/config/flow-variable/business.json",
                ".locode/config/i18n.json", ".locode/config/resource-binding.json");
        for (ProjectSnapshotRequest.SnapshotType type : List.of(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SnapshotType.RELEASE)) {
            ProjectArchivePackage archive = manager.assemble(mixed(), all(type), "developer");
            Assertions.assertEquals(expectedConfig, configPaths(archive));
            for (String path : List.of("services", "rules", "formulas"))
                Assertions.assertEquals(1, arrayFile(archive, ".locode/resources/" + path + ".json").size());
            Assertions.assertEquals("catalog", jsonFile(archive, ".locode/resources/dictionaries/catalog.json").getString("catalogCode"));
            Assertions.assertEquals(2, arrayFile(archive, ".locode/config/modules.json").size());
            Assertions.assertEquals(4, arrayFile(archive, ".locode/config/resource-binding.json").size());
            Assertions.assertEquals(1, arrayFile(archive, ".locode/design/relations.json").size());
            Assertions.assertTrue(archive.files().containsKey(".locode/design/tables/metadata/table-formal.json"));
            Assertions.assertEquals(type == ProjectSnapshotRequest.SnapshotType.DRAFT,
                    archive.files().containsKey(".locode/design/tables/draft/table-draft.json"));
            Assertions.assertTrue(archive.files().containsKey(".locode/orphans/document/plan.json"));
            if (type == ProjectSnapshotRequest.SnapshotType.RELEASE) {
                Assertions.assertEquals("ontology", jsonFile(archive, ".locode/ontology/ontology/info_1.json").getString("ontologyId"));
                Assertions.assertEquals(new JSONArray(), arrayFile(archive, ".locode/ontology/ontology/dependency_1.json"));
                Assertions.assertFalse(archive.files().containsKey(".locode/ontology/ontology-draft/info_0.json"));
            } else {
                Assertions.assertEquals("ontology-draft", jsonFile(archive, ".locode/ontology/ontology-draft/info_0.json").getString("docId"));
                Assertions.assertFalse(archive.files().containsKey(".locode/ontology/ontology/info_1.json"));
            }
            ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
            Assertions.assertEquals(archive.manifest(), restored.manifest());
            for (String path : archive.files().keySet()) Assertions.assertArrayEquals(archive.files().get(path), restored.files().get(path));
            List<ProjectArchiveIO.DecodedDefinition> decoded = ProjectArchiveIO.decodeDefinitions(restored);
            Assertions.assertEquals("self", decoded(decoded, "data-scope", "optScopeCode", "self", "CURRENT", null).body().getString("optScopeCode"));
            Assertions.assertEquals("applicant", jsonFile(restored, ".locode/config/role/applicant/roleinfo.json").getString("roleCode"));
            Assertions.assertEquals("api-cycle-a", arrayFile(restored, ".locode/config/role/applicant/rolepower.json").getJSONObject(0).getString("optApiId"));
            Assertions.assertEquals("/0", object(restored, "data-scope", "optScopeCode", "self").getJSONArray("definitions")
                    .getJSONObject(0).getJSONArray("locations").getJSONObject(0).getString("pointer"));
            for (ProjectArchiveIO.DecodedDefinition definition : decoded)
                for (String field : definition.sourceKey().keySet()) Assertions.assertEquals(definition.sourceKey().get(field), definition.body().get(field));
        }
    }

    @Test
    void ontologySnapshotsSelectTheLatestPublishedPairAndKeepItInFrozenSelections() throws Exception {
        LoadedProject loaded = mixed();
        JSONObject definition = JSONObject.of("ontologyId", "semantic-model", "description", "中文\r\n源码",
                "objects", JSONArray.of(JSONObject.of("id", "order", "optional", null)));
        JSONArray dependencies = JSONArray.of(JSONObject.of("ontologyId", "ontology", "version", 7,
                "fromType", "object", "fromId", "order", "toType", "table", "toId", "table-formal",
                "dependencyKind", "source", "requiredVersion", "source-version", "verificationState", "declared"));
        loaded.definitions().add(def("ontology", JSONObject.of("ontologyId", "ontology"), "PUBLISHED", "7", null, "PROJECT",
                JSONObject.of("ontologyId", "ontology", "version", 7, "moduleId", "business", "definitionJson", definition,
                        "dependencyEvidence", dependencies)));
        for (ProjectSnapshotRequest.SnapshotType type : List.of(ProjectSnapshotRequest.SnapshotType.RELEASE)) {
            ProjectArchivePackage full = manager.assemble(loaded, all(type), "developer");
            ProjectSnapshotRequest selection = new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.SELECTED,
                    List.of(), List.of(key("ontology", "ontologyId", "ontology")));
            ProjectArchivePackage selected = manager.selectArchive(full, selection, "importer");
            for (ProjectArchivePackage archive : List.of(full, selected,
                    ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(selected)), ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(selected)))) {
                Assertions.assertEquals(Set.of(".locode/ontology/ontology/info_7.json", ".locode/ontology/ontology/dependency_7.json"),
                        archive.files().keySet().stream().filter(path -> path.startsWith(".locode/ontology/")).collect(java.util.stream.Collectors.toSet()));
                JSONObject info = jsonFile(archive, ".locode/ontology/ontology/info_7.json");
                Assertions.assertEquals(definition, info.get("definitionJson"));
                Assertions.assertFalse(info.containsKey("dependencyEvidence"));
                Assertions.assertEquals(dependencies, arrayFile(archive, ".locode/ontology/ontology/dependency_7.json"));
                JSONObject decoded = decoded(ProjectArchiveIO.decodeDefinitions(archive), "ontology", "ontologyId", "ontology", "PUBLISHED", "7").body();
                Assertions.assertEquals(definition, decoded.get("definitionJson"));
                Assertions.assertEquals(dependencies, decoded.get("dependencyEvidence"));
                JSONArray locations = object(archive, "ontology", "ontologyId", "ontology").getJSONArray("definitions").getJSONObject(0).getJSONArray("locations");
                Assertions.assertEquals(Set.of("BODY", "DEPENDENCIES"), values(locations, "role"));
                Assertions.assertEquals(2, locations.size());
            }
        }
    }

    @Test
    void ontologyRootAndGroupsAreIndependentVersionZeroDocumentsForCurrentAndGit() throws Exception {
        LoadedProject loaded = mixed();
        JSONObject group = JSONObject.of("x-ontology-group", "orders", "objects", JSONArray.of(false, JSONObject.of("id", "unfinished")));
        loaded.definitions().add(def("document", JSONObject.of("docId", "ontology-group"), "CURRENT", "0", "ontology", "PROJECT",
                JSONObject.of("docId", "ontology-group", "moduleId", "business", "docType", "ontology", "docContent", group.toJSONString())));
        loaded.workspace().getJSONArray("nodes").add(node("ontology-root-node", null, "Root model", "ontology", "ontology-draft"));
        loaded.workspace().getJSONArray("nodes").add(node("ontology-group-node", null, "Order group", "ontology", "ontology-group"));
        for (ProjectSnapshotRequest.SnapshotType type : List.of(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SnapshotType.CURRENT)) {
            ProjectArchivePackage archive = manager.assemble(loaded, all(type), "developer");
            Assertions.assertEquals(Set.of(".locode/ontology/ontology-draft/info_0.json", ".locode/ontology/ontology-group/info_0.json"),
                    archive.files().keySet().stream().filter(path -> path.startsWith(".locode/ontology/")).collect(java.util.stream.Collectors.toSet()));
            Assertions.assertFalse(archive.files().containsKey("Root model.json"));
            Assertions.assertEquals(group, jsonFile(archive, ".locode/ontology/ontology-group/info_0.json").get("docContent"));
            ProjectArchivePackage selected = manager.selectArchive(archive, new ProjectSnapshotRequest(type,
                    ProjectSnapshotRequest.SelectionMode.SELECTED, List.of("ontology-group-node"), List.of()), "importer");
            for (ProjectArchivePackage restored : List.of(selected, ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(selected)),
                    ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(selected)))) {
                Assertions.assertEquals(group, JSON.parseObject(decoded(ProjectArchiveIO.decodeDefinitions(restored),
                        "document", "docId", "ontology-group", "CURRENT", "0").body().getString("docContent")));
                Assertions.assertFalse(restored.files().containsKey(".locode/ontology/ontology-draft/info_0.json"));
                Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(restored).stream().noneMatch(value -> "ontology".equals(value.objectKey().getString("kind"))));
            }
        }
    }

    @Test
    void selectedReleaseOntologyNodeResolvesOnlyItsModuleAndDoesNotParseTheDraft() {
        LoadedProject loaded = mixed();
        loaded.definitions().stream().filter(value -> "ontology-draft".equals(value.sourceKey().getString("docId")))
                .findFirst().orElseThrow().body().put("docContent", "unfinished JSON {");
        loaded.workspace().getJSONArray("nodes").add(node("ontology-root-node", null, "Root model", "ontology", "ontology-draft"));
        loaded.definitions().add(def("ontology", JSONObject.of("ontologyId", "other-ontology"), "PUBLISHED", "8", null, "PROJECT",
                JSONObject.of("ontologyId", "other-ontology", "version", 8, "moduleId", "other-module", "definitionJson", new JSONObject(), "dependencyEvidence", new JSONArray())));
        ProjectArchivePackage selected = manager.assemble(loaded, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE,
                ProjectSnapshotRequest.SelectionMode.SELECTED, List.of("ontology-root-node"), List.of()), "developer");
        ProjectArchiveIO.validate(selected);
        Assertions.assertTrue(selected.files().containsKey(".locode/ontology/ontology/info_1.json"));
        Assertions.assertFalse(selected.files().containsKey(".locode/ontology/other-ontology/info_8.json"));
        Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(selected).stream().noneMatch(value -> "ontology-draft".equals(value.sourceKey().getString("docId"))));
        Assertions.assertThrows(ObjectException.class, () -> manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer"));
    }

    @Test
    void roleDirectoriesContainTwoFilesForMultipleEmptyAndMissingRoleDefinitions() throws Exception {
        LoadedProject loaded = mixed();
        loaded.definitions().add(current("role", JSONObject.of("roleCode", "applicant", "optApiId", "api-cycle-b"),
                JSONObject.of("roleCode", "applicant", "optApiId", "api-cycle-b", "powerType", "A")));
        for (String roleCode : List.of("empty", "r", "r.json")) loaded.definitions().add(current("role", JSONObject.of("roleCode", roleCode),
                JSONObject.of("roleCode", roleCode, "applicationId", "app", "roleType", "S")));
        loaded.definitions().add(current("role", JSONObject.of("roleCode", "missing-info", "optApiId", "api-cycle-b"),
                JSONObject.of("roleCode", "missing-info", "optApiId", "api-cycle-b", "powerType", "A")));
        ProjectArchivePackage archive = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(
                manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer")));
        for (String roleCode : List.of("applicant", "empty", "r", "r.json", "missing-info")) {
            String prefix = ".locode/config/role/" + roleCode + "/";
            Assertions.assertEquals(Set.of(prefix + "roleinfo.json", prefix + "rolepower.json"), archive.files().keySet().stream()
                    .filter(path -> path.startsWith(prefix)).collect(java.util.stream.Collectors.toSet()));
        }
        Assertions.assertEquals(Set.of("api-cycle-a", "api-cycle-b"), values(arrayFile(archive, ".locode/config/role/applicant/rolepower.json"), "optApiId"));
        Assertions.assertTrue(arrayFile(archive, ".locode/config/role/empty/rolepower.json").isEmpty());
        Assertions.assertNull(JSON.parse(text(archive, ".locode/config/role/missing-info/roleinfo.json")));
        Assertions.assertFalse(has(archive, "role", "roleCode", "missing-info"));
        Assertions.assertEquals(1, arrayFile(archive, ".locode/config/role/missing-info/rolepower.json").size());
        Assertions.assertEquals(3, ProjectArchiveIO.decodeDefinitions(archive).stream()
                .filter(value -> "role".equals(value.objectKey().getString("kind")) && value.sourceKey().containsKey("optApiId")).count());
    }

    @Test
    void moduleScopedListsStayDistinctAndBodyChangesKeepTheirPaths() {
        LoadedProject loaded = mixed();
        loaded.definitions().add(current("module", JSONObject.of("moduleId", "other"),
                JSONObject.of("moduleId", "other", "applicationId", "app", "moduleName", "Other")));
        loaded.definitions().add(current("flow-role", JSONObject.of("moduleId", "other", "roleCode", "approver"),
                JSONObject.of("moduleId", "other", "roleCode", "approver")));
        ProjectArchivePackage before = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchiveIO.validate(before);
        Assertions.assertEquals(Set.of("business"), values(arrayFile(before, ".locode/config/flow-role/business.json"), "moduleId"));
        Assertions.assertEquals(Set.of("other"), values(arrayFile(before, ".locode/config/flow-role/other.json"), "moduleId"));
        for (SnapshotDefinition definition : loaded.definitions()) {
            if ("module".equals(definition.kind())) definition.body().put("moduleName", "Renamed module");
            if ("data-scope".equals(definition.kind())) definition.body().put("filterCondition", "status = 'changed'");
        }
        ProjectArchivePackage after = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchiveIO.validate(after);
        Assertions.assertEquals(configPaths(before), configPaths(after));
        Assertions.assertEquals(Set.of("Renamed module"), values(arrayFile(after, ".locode/config/modules.json"), "moduleName"));
        Assertions.assertNotEquals(text(before, ".locode/config/data-scope.json"), text(after, ".locode/config/data-scope.json"));
    }

    @Test
    void selectedExportsRebuildSharedListsWithoutUnselectedRowsOrStalePointers() throws Exception {
        LoadedProject loaded = mixed();
        loaded.definitions().add(current("module", JSONObject.of("moduleId", "unselected"), JSONObject.of("moduleId", "unselected", "applicationId", "app")));
        loaded.definitions().add(current("flow-role", JSONObject.of("moduleId", "business", "roleCode", "unselected"), JSONObject.of("moduleId", "business", "roleCode", "unselected")));
        loaded.definitions().add(current("role", JSONObject.of("roleCode", "applicant", "optApiId", "unselected"), JSONObject.of("roleCode", "applicant", "optApiId", "unselected", "powerType", "M")));
        loaded.definitions().add(def("service", JSONObject.of("serviceId", "unselected"), "CURRENT", null, null, "TENANT", JSONObject.of("serviceId", "unselected", "topUnit", "tenant", "serviceType", "S")));
        loaded.definitions().add(current("resource-binding", JSONObject.of("applicationId", "app", "resourceId", "unselected"), JSONObject.of("applicationId", "app", "resourceId", "unselected", "resourceType", "1")));
        ProjectSnapshotRequest selection = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(
                ProjectArchiveSupport.objectKey("role", JSONObject.of("roleCode", "applicant", "optApiId", "api-cycle-a")),
                ProjectArchiveSupport.objectKey("flow-role", JSONObject.of("moduleId", "business", "roleCode", "approver")),
                key("service", "serviceId", "service")));
        ProjectArchivePackage full = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        for (ProjectArchivePackage partial : List.of(manager.assemble(loaded, selection, "developer"), manager.selectArchive(full, selection, "importer"))) {
            ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(partial));
            Assertions.assertEquals("PARTIAL", restored.manifest().getString("packageScope"));
            Assertions.assertEquals(Set.of("business"), values(arrayFile(restored, ".locode/config/modules.json"), "moduleId"));
            Assertions.assertEquals(Set.of("approver"), values(arrayFile(restored, ".locode/config/flow-role/business.json"), "roleCode"));
            Assertions.assertEquals(Set.of("api-cycle-a"), values(arrayFile(restored, ".locode/config/role/applicant/rolepower.json"), "optApiId"));
            Assertions.assertEquals(Set.of("service"), values(arrayFile(restored, ".locode/resources/services.json"), "serviceId"));
            Assertions.assertFalse(values(arrayFile(restored, ".locode/config/resource-binding.json"), "resourceId").contains("unselected"));
            Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(restored).stream().noneMatch(value -> value.sourceKey().containsValue("unselected")));
            Assertions.assertEquals(1, arrayFile(restored, ".locode/config/role/applicant/rolepower.json").size());
        }
    }

    @Test
    void reorderedSourceRowsProduceIdenticalSystemFilesAndPreserveNestedBusinessArrayOrder() {
        LoadedProject loaded = mixed();
        SnapshotDefinition catalog = loaded.definitions().stream().filter(value -> "catalog".equals(value.kind())).findFirst().orElseThrow();
        catalog.body().put("dataDictionaries", JSONArray.of(JSONObject.of("dataCode", "z"), JSONObject.of("dataCode", "a")));
        ProjectArchivePackage before = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        Collections.reverse(loaded.definitions());
        ProjectArchivePackage after = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        Assertions.assertEquals(before.files().keySet(), after.files().keySet());
        for (String path : before.files().keySet()) Assertions.assertArrayEquals(before.files().get(path), after.files().get(path), path);
        Assertions.assertEquals(before.manifest().getString("contentDigest"), after.manifest().getString("contentDigest"));
        JSONArray dictionaries = jsonFile(after, ".locode/resources/dictionaries/catalog.json").getJSONArray("dataDictionaries");
        Assertions.assertEquals("z", dictionaries.getJSONObject(0).getString("dataCode"));
        Assertions.assertEquals("a", dictionaries.getJSONObject(1).getString("dataCode"));
    }

    @Test
    void tableDraftAndMetadataWithSameNativeIdRemainSeparate() throws Exception {
        LoadedProject loaded = mixed();
        loaded.definitions().add(def("table", JSONObject.of("tableId", "table-formal"), "DRAFT", "0", null, "PROJECT",
                JSONObject.of("tableId", "table-formal", "serviceId", "service", "metadataJson", JSONObject.of("draftOnly", true))));
        ProjectArchivePackage archive = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(manager.assemble(loaded,
                all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer")));
        Assertions.assertTrue(jsonFile(archive, ".locode/design/tables/draft/table-formal.json").getJSONObject("metadataJson").getBooleanValue("draftOnly"));
        Assertions.assertNotNull(jsonFile(archive, ".locode/design/tables/metadata/table-formal.json").getJSONArray("columns"));
        Assertions.assertEquals(2, object(archive, "table", "tableId", "table-formal").getJSONArray("definitions").size());
        List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(archive);
        Assertions.assertNotNull(decoded(definitions, "table", "tableId", "table-formal", "DRAFT", "0"));
        Assertions.assertNotNull(decoded(definitions, "table", "tableId", "table-formal", "FORMAL_BASELINE", null));
    }

    @Test
    void nativeIdEscapingKeepsRoleDirectoriesAndTableFilesSafeWithoutChangingIdentity() throws Exception {
        LoadedProject loaded = mixed();
        Map<String, String> names = Map.of(
                "TestOnt01:H2", "TestOnt01%3AH2", "path/segment", "path%2Fsegment",
                "path%2Fsegment", "path%252Fsegment", "中文.配置", "中文.配置");
        List<String> ids = new ArrayList<>(names.keySet());
        ids.addAll(List.of(".", "..", ".git", "CON", "NUL.txt", "CON.\n", "NUL.\r"));
        for (String id : ids) {
            loaded.definitions().add(current("role", JSONObject.of("roleCode", id), JSONObject.of("roleCode", id, "applicationId", "app", "roleType", "S")));
            loaded.definitions().add(def("table", JSONObject.of("tableId", id), "DRAFT", "0", null, "PROJECT",
                    JSONObject.of("tableId", id, "serviceId", "service", "metadataJson", new JSONObject())));
        }
        ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(manager.assemble(loaded,
                all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer")));
        for (Map.Entry<String, String> entry : names.entrySet()) {
            Assertions.assertEquals(entry.getKey(), jsonFile(restored, ".locode/config/role/" + entry.getValue() + "/roleinfo.json").getString("roleCode"));
            Assertions.assertEquals(entry.getKey(), jsonFile(restored, ".locode/design/tables/draft/" + entry.getValue() + ".json").getString("tableId"));
        }
        List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(restored);
        for (String id : ids) {
            JSONObject location = object(restored, "role", "roleCode", id).getJSONArray("definitions").getJSONObject(0).getJSONArray("locations").getJSONObject(0);
            Assertions.assertEquals(5, location.getString("path").split("/").length);
            Assertions.assertEquals(id, decoded(definitions, "role", "roleCode", id, "CURRENT", null).body().getString("roleCode"));
            Assertions.assertEquals(id, decoded(definitions, "table", "tableId", id, "DRAFT", "0").body().getString("tableId"));
        }
        Assertions.assertFalse(restored.files().containsKey(".locode/config/role/CON/roleinfo.json"));
        Assertions.assertFalse(restored.files().containsKey(".locode/design/tables/draft/NUL.txt.json"));
    }

    @Test
    void nativeIdPathsStillRejectCaseInsensitiveRoleDirectoryCollisions() {
        LoadedProject loaded = mixed();
        for (String id : List.of("RoleId", "roleid")) loaded.definitions().add(current("role",
                JSONObject.of("roleCode", id), JSONObject.of("roleCode", id, "applicationId", "app", "roleType", "S")));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(
                manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer")));
    }

    @Test
    void nativePageStringReactModulesAndMarkdownPreserveOriginalCrLfBytesThroughZipAndBatchDecode() throws Exception {
        LoadedProject loaded = mixed();
        String source = "export default () => <div>第一行</div>;\r\n// second\r\n";
        String module = "export const title = '请假';\r\n";
        String markdown = "# 计划\r\n下一行\r\n";
        String pageDefinition = null;
        for (SnapshotDefinition definition : loaded.definitions()) {
            if ("page-react".equals(definition.sourceKey().getString("pageId"))) {
                JSONObject config = definition.body().getJSONObject("pageDefinition").getJSONObject("config");
                config.put("source", source); config.put("modules", JSONObject.of("./lib/title.ts", module));
                pageDefinition = "{\r\n  \"config\": " + config.toJSONString() + "\r\n}";
                definition.body().put("pageDefinition", pageDefinition);
            }
            if ("plan".equals(definition.sourceKey().getString("docId"))) definition.body().put("docContent", markdown);
        }
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
        Assertions.assertEquals(pageDefinition, jsonFile(restored, "业务/组件.page.tsx.json").getString("pageDefinition"));
        List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(restored);
        JSONObject react = decoded(definitions, "page", "pageId", "page-react", "DRAFT", "0").body().getJSONObject("pageDefinition").getJSONObject("config");
        Assertions.assertEquals(pageDefinition, decoded(definitions, "page", "pageId", "page-react", "DRAFT", "0").body().getString("pageDefinition"));
        Assertions.assertEquals(source, react.getString("source"));
        Assertions.assertEquals(module, react.getJSONObject("modules").getString("./lib/title.ts"));
        Assertions.assertEquals(markdown, decoded(definitions, "document", "docId", "plan", "CURRENT", null).body().getString("docContent"));
    }

    @Test
    void releaseUsesFormalB0AndMetadataWhileWorkspaceRemainsOriginalOrganizationContext() {
        LoadedProject loaded = mixed();
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.RELEASE), "developer");
        ProjectArchiveIO.validate(archive);
        for (Object value : archive.manifest().getJSONArray("objects")) for (Object version : ((JSONObject) value).getJSONArray("definitions"))
            Assertions.assertNotEquals("DRAFT", ((JSONObject) version).getString("state"));
        Assertions.assertFalse(has(archive, "table", "tableId", "table-draft"));
        Assertions.assertTrue(has(archive, "table", "tableId", "table-formal"));
        JSONObject page = decoded(ProjectArchiveIO.decodeDefinitions(archive), "page", "pageId", "page-desktop", "PUBLISHED", "B0").body();
        Assertions.assertEquals("B0", page.getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        JSONObject databaseWorkspace = loaded.definitions().stream().filter(value -> "workspace-document".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body();
        assertWorkspaceArchiveMatchesDatabase(databaseWorkspace, jsonFile(archive, ".locode/workspace.json"));
    }

    @Test
    void exchangeAndGitUseDraftBusinessSourcesButOnlyGitKeepsTableDrafts() {
        LoadedProject loaded = mixed();
        loaded.definitions().removeIf(value -> "DRAFT".equals(value.state())
                && ("page-react".equals(value.sourceKey().getString("pageId")) || "api-cycle-b".equals(value.sourceKey().getString("optApiId"))));
        for (ProjectSnapshotRequest.SnapshotType type : List.of(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SnapshotType.CURRENT)) {
            ProjectArchivePackage archive = manager.assemble(loaded, all(type), "developer");
            ProjectArchiveIO.validate(archive);
            Assertions.assertEquals("DRAFT", archive.manifest().getString("snapshotType"));
            Assertions.assertFalse(has(archive, "page", "pageId", "page-react"));
            Assertions.assertFalse(has(archive, "api", "optApiId", "api-cycle-b"));
            Assertions.assertEquals(type == ProjectSnapshotRequest.SnapshotType.DRAFT, has(archive, "table", "tableId", "table-draft"));
            Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(archive).stream()
                    .filter(value -> Set.of("page", "api", "flow").contains(value.objectKey().getString("kind")))
                    .allMatch(value -> "DRAFT".equals(value.state()) && "0".equals(value.version())));
            Assertions.assertTrue(JSON.parseArray(text(archive, ".locode/workspace-nodes.json")).stream()
                    .noneMatch(value -> "react-file".equals(((JSONObject) value).getString("id"))));
            Assertions.assertTrue(jsonFile(archive, ".locode/workspace.json").getJSONObject("docContent").getJSONObject("fileTree")
                    .getJSONArray("nodes").stream().anyMatch(value -> "react-file".equals(((JSONObject) value).getString("id"))));
            Assertions.assertFalse(hasDiagnostic(archive, "snapshot.dependency_missing", "ERROR"));
        }
    }

    @Test
    void releaseRoundTripsDraftOnlyFlowWithoutRelabelingOrPermittingOtherDrafts() throws Exception {
        LoadedProject loaded = mixed();
        loaded.definitions().removeIf(value -> "flow".equals(value.kind()) && !"0".equals(value.version()));
        ProjectArchivePackage release = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.RELEASE), "developer");
        ProjectArchivePackage saved = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(release));
        Map<String, byte[]> tree = new LinkedHashMap<>(saved.files());
        tree.put("manifest.json", ProjectArchiveSupport.canonicalBytes(saved.manifest()));
        ProjectArchivePackage cold = ProjectArchiveIO.readTree(tree);
        Assertions.assertEquals(saved.manifest(), cold.manifest());
        JSONObject definition = object(saved, "flow", "flowCode", "approval").getJSONArray("definitions").getJSONObject(0);
        Assertions.assertEquals("DRAFT", definition.getString("state")); Assertions.assertEquals("0", definition.getString("version"));
        Assertions.assertEquals(0, decoded(ProjectArchiveIO.decodeDefinitions(saved), "flow", "flowCode", "approval", "DRAFT", "0").body().getIntValue("flowVersion"));
        Map<String, byte[]> wrongBody = new LinkedHashMap<>(release.files());
        String path = definition.getJSONArray("locations").getJSONObject(0).getString("path");
        JSONObject body = JSON.parseObject(wrongBody.get(path)); body.put("flowVersion", 1);
        wrongBody.put(path, ProjectArchiveSupport.canonicalBytes(body));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(release.manifest(), wrongBody)));
        for (String kind : List.of("page", "api")) {
            JSONObject manifest = release.manifest();
            manifest.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                    .filter(value -> kind.equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow()
                    .getJSONArray("definitions").getJSONObject(0).put("state", "DRAFT");
            Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, release.files())));
        }
    }

    @Test
    void partialExchangeAndFrozenSelectionKeepEveryDatabaseDescriptorIncludingUnusedOnes() {
        LoadedProject loaded = mixed();
        for (SnapshotDefinition value : loaded.definitions()) if ("service".equals(value.kind())) value.body().put("serviceType", "D");
        loaded.definitions().add(def("service", JSONObject.of("serviceId", "unused"), "CURRENT", null, null, "TENANT",
                JSONObject.of("serviceId", "unused", "serviceName", "Unused database", "serviceType", "D", "dbtype", "H2")));
        ProjectArchivePackage full = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.CURRENT), "developer");
        ProjectSnapshotRequest request = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.CURRENT,
                ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(key("api", "optApiId", "api-cycle-a")));
        for (ProjectArchivePackage partial : List.of(manager.assemble(loaded, request, "developer"), manager.selectArchive(full, request, "developer"))) {
            ProjectArchiveIO.validate(partial);
            JSONArray databases = net.locode.platform.application.utils.ProjectArchiveDatabases.read(partial);
            Assertions.assertEquals(2, databases.size());
            Assertions.assertTrue(databases.stream().anyMatch(value -> "unused".equals(((JSONObject) value).getString("serviceId"))));
            Assertions.assertFalse(has(partial, "page", "pageId", "page-unrelated"));
            Assertions.assertEquals("PARTIAL", partial.manifest().getString("packageScope"));
        }
    }

    private static void assertWorkspaceArchiveMatchesDatabase(JSONObject databaseBody, JSONObject archiveBody) {
        Assertions.assertInstanceOf(String.class, databaseBody.get("docContent"));
        Assertions.assertInstanceOf(JSONObject.class, archiveBody.get("docContent"));
        Assertions.assertEquals(JSON.parseObject(databaseBody.getString("docContent")), archiveBody.getJSONObject("docContent"));
        JSONObject databaseMetadata = new JSONObject(databaseBody), archiveMetadata = new JSONObject(archiveBody);
        databaseMetadata.remove("docContent"); archiveMetadata.remove("docContent");
        Assertions.assertEquals(databaseMetadata, archiveMetadata);
    }

    @Test
    void publishedVersionDoesNotRepeatFrameworkEditorValidation() {
        LoadedProject loaded = mixed();
        loaded.definitions().stream().filter(value -> "application".equals(value.kind())).findFirst().orElseThrow().body()
                .getJSONObject("appSetUp").put("frameworkPage", JSONObject.of("source", "platform", "id", "page-desktop"));
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.RELEASE), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertFalse(hasDiagnostic(archive, "snapshot.application_framework_invalid", "ERROR"));
        Assertions.assertEquals("RELEASE", archive.manifest().getString("snapshotType"));
    }

    @Test
    void archiveFormatRetainsRawApplicationSetupAndHistoricalBusinessDiagnostics() throws Exception {
        LoadedProject loaded = mixed();
        SnapshotDefinition app = loaded.definitions().stream().filter(value -> "application".equals(value.kind())).findFirst().orElseThrow();
        JSONObject setup = JSONObject.of("loginPage", "legacy-page", "i18n", true, "optAgent", JSONObject.of("userCode", "original-agent"), "applicationDesc", "Original description");
        app.body().put("appSetUp", setup);
        loaded.diagnostics().add(JSONObject.of("code", "DEVELOPMENT_CONFIG_NOT_READY", "severity", "ERROR", "message", "Unclassified settings"));
        ProjectArchivePackage archive = manager.assemble(loaded, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertEquals("FULL", archive.manifest().getString("packageScope"));
        Assertions.assertEquals(setup, jsonFile(archive, ".locode/application.json").getJSONObject("appSetUp"));
        Assertions.assertTrue(hasDiagnostic(archive, "DEVELOPMENT_CONFIG_NOT_READY", "ERROR"));
        ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
        Assertions.assertEquals(setup, decoded(ProjectArchiveIO.decodeDefinitions(restored), "application", "applicationId", "app", "CURRENT", null).body().getJSONObject("appSetUp"));
        Assertions.assertTrue(hasDiagnostic(restored, "DEVELOPMENT_CONFIG_NOT_READY", "ERROR"));
    }

    @Test
    void incompleteBusinessTreeShapesCaptureAndRoundTripWithoutReferenceCollectorValidation() throws Exception {
        LoadedProject loaded = mixed();
        JSONArray flowNodes = JSONArray.of("unfinished", 42, JSONObject.of("nodeType", "C", "optCode", "page-desktop", "optParam", new JSONArray()));
        JSONObject flowGraph = JSONObject.of("nodeList", JSONObject.of("unfinished", true));
        JSONArray columns = JSONArray.of("unfinished", false, JSONObject.of("checkRuleId", "rule", "referenceType", "1", "referenceData", "catalog"));
        JSONObject ontology = JSONObject.of(
                "objects", JSONArray.of(7, JSONObject.of("key", new JSONArray(), "properties", JSONArray.of(false,
                        JSONObject.of("source", "unfinished"), JSONObject.of("source", JSONObject.of("optApiId", "api-cycle-a"))))),
                "links", JSONObject.of("unfinished", true),
                "actions", JSONArray.of(false, JSONObject.of("implementation", new JSONArray())),
                "projections", JSONArray.of(JSONObject.of("implementation", false, "tableId", "table-formal")),
                "lifecycles", JSONArray.of("unfinished", JSONObject.of("source", 42)),
                "functions", JSONArray.of(false, JSONObject.of("implementation", new JSONArray())),
                "policies", JSONArray.of((Object) null, JSONObject.of("roles", new JSONObject(), "propertyRules",
                        JSONArray.of(17, JSONObject.of("roles", JSONArray.of("applicant"))))),
                "provenance", JSONObject.of("objects", new JSONArray(), "properties", JSONObject.of("unfinished", false,
                        "valid", JSONObject.of("requirementRef", JSONObject.of("docId", "plan")))));
        JSONObject design = JSONObject.of("format", "unified", "tables", JSONArray.of(false,
                JSONObject.of("sources", new JSONArray()),
                JSONObject.of("sources", JSONObject.of("draft", false, "metadata", JSONObject.of("id", "table-formal")))),
                "graph", JSONObject.of("relations", JSONArray.of(true, JSONObject.of("metadataRelationId", "relation"))));
        for (SnapshotDefinition definition : loaded.definitions()) {
            if ("flow".equals(definition.kind()) && "DRAFT".equals(definition.state())) {
                definition.body().put("nodeList", flowNodes); definition.body().put("flowJsonDesc", flowGraph);
            }
            if ("table-formal".equals(definition.sourceKey().getString("tableId"))) definition.body().put("columns", columns);
            if ("table-draft".equals(definition.sourceKey().getString("tableId"))) definition.body().put("metadataJson", JSONObject.of("columns", true));
            if ("ontology-draft".equals(definition.sourceKey().getString("docId"))) definition.body().put("docContent", ontology.toJSONString());
            if ("ontology".equals(definition.kind())) definition.body().put("definitionJson", ontology);
        }
        SnapshotDefinition designDefinition = def("document", JSONObject.of("docId", "incomplete-design"), "CURRENT", null,
                "tableDesign", "PROJECT", JSONObject.of("docId", "incomplete-design", "docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN,
                        "docContent", design.toJSONString()));
        loaded.definitions().add(designDefinition);

        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
        List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(restored);

        JSONObject flow = decoded(definitions, "flow", "flowCode", "approval", "DRAFT", "0").body();
        Assertions.assertEquals(flowNodes, flow.get("nodeList")); Assertions.assertEquals(flowGraph, flow.get("flowJsonDesc"));
        Assertions.assertEquals(columns, decoded(definitions, "table", "tableId", "table-formal", "FORMAL_BASELINE", null).body().get("columns"));
        Assertions.assertEquals(JSONObject.of("columns", true), decoded(definitions, "table", "tableId", "table-draft", "DRAFT", "0").body().get("metadataJson"));
        Assertions.assertEquals(ontology, JSON.parseObject(decoded(definitions, "document", "docId", "ontology-draft", "CURRENT", "0").body().getString("docContent")));
        Assertions.assertTrue(definitions.stream().noneMatch(value -> "ontology".equals(value.objectKey().getString("kind"))));
        Assertions.assertEquals(design, JSON.parseObject(decoded(definitions, "document", "docId", "incomplete-design", "CURRENT", null).body().getString("docContent")));
        Assertions.assertTrue(restored.manifest().getJSONObject("coverage").getJSONArray("diagnostics").stream()
                .map(value -> (JSONObject) value).noneMatch(value -> "ERROR".equals(value.getString("severity"))));
        JSONArray migrationFacts = new JSONArray();
        List<SnapshotReference> references = ProjectSnapshotReferences.extractForImport(designDefinition, migrationFacts);
        Assertions.assertTrue(references.stream().anyMatch(reference -> "table".equals(reference.kind()) && "table-formal".equals(reference.sourceKey().getString("tableId"))));
        Assertions.assertTrue(migrationFacts.stream().map(value -> (JSONObject) value)
                .anyMatch(value -> "$.docContent.tables[1].sources".equals(value.getString("referencePath"))));
    }

    @Test
    void partialDocumentsKeepApplicationRootContextAndSelectOnlyTheRealCommonModule() throws Exception {
        LoadedProject loaded = mixed();
        JSONObject common = loaded.definitions().stream().filter(value -> "app_common".equals(value.sourceKey().getString("moduleId"))).findFirst().orElseThrow().body();
        common.put("preModuleId", "app"); common.put("moduleType", "C");
        JSONObject requirement = JSONObject.of("docId", "requirement", "applicationId", "app", "moduleId", "app", "docType", "requirement", "docName", "需求", "docContent", "# app stays in prose\r\n");
        JSONObject technical = JSONObject.of("docId", "technical", "applicationId", "app", "moduleId", "app_common", "docType", "ontology", "docName", "技术", "docContent", "{}");
        loaded.definitions().add(def("document", JSONObject.of("docId", "requirement"), "CURRENT", null, "requirement", "PROJECT", requirement));
        loaded.definitions().add(def("document", JSONObject.of("docId", "technical"), "CURRENT", "0", "ontology", "PROJECT", technical));
        loaded.workspace().getJSONArray("nodes").add(node("requirement-file", null, "需求", "requirement", "requirement"));
        loaded.workspace().getJSONArray("nodes").add(node("technical-file", null, "技术", "ontology", "technical"));
        ProjectArchivePackage archive = manager.assemble(loaded, selectedNodes("requirement-file", "technical-file"), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertEquals("PARTIAL", archive.manifest().getString("packageScope"));
        Assertions.assertTrue(has(archive, "module", "moduleId", "app_common"));
        Assertions.assertFalse(has(archive, "module", "moduleId", "app"));
        Assertions.assertFalse(hasDiagnostic(archive, "snapshot.dependency_missing", "ERROR"));
        Assertions.assertTrue(archive.manifest().getJSONArray("dependencies").stream().map(value -> (JSONObject) value)
                .noneMatch(value -> key("module", "moduleId", "app").equals(value.getJSONObject("toObjectKey"))));
        List<ProjectArchiveIO.DecodedDefinition> decoded = ProjectArchiveIO.decodeDefinitions(ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive)));
        Assertions.assertEquals("app", decoded(decoded, "document", "docId", "requirement", "CURRENT", null).body().getString("moduleId"));
        Assertions.assertEquals(requirement.getString("docContent"), decoded(decoded, "document", "docId", "requirement", "CURRENT", null).body().getString("docContent"));
        Assertions.assertEquals("app", decoded(decoded, "module", "moduleId", "app_common", "CURRENT", null).body().getString("preModuleId"));
    }

    @Test
    void partialDirectoryExpandsDescendantsAndForwardCycleWithoutReverseBusinessOrPermissionClosure() {
        LoadedProject loaded = mixed();
        ProjectArchivePackage archive = manager.assemble(loaded, selectedNodes("category-directory"), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertTrue(has(archive, "api", "optApiId", "api-cycle-a"));
        Assertions.assertTrue(has(archive, "api", "optApiId", "api-cycle-b"));
        Assertions.assertTrue(has(archive, "table", "tableId", "table-formal"));
        Assertions.assertTrue(has(archive, "service", "serviceId", "service"));
        Assertions.assertFalse(has(archive, "page", "pageId", "page-unrelated"));
        Assertions.assertFalse(has(archive, "role", "roleCode", "applicant"));
        Assertions.assertFalse(has(archive, "flow", "flowCode", "approval"));
        Assertions.assertFalse(has(archive, "table", "tableId", "table-other"));
        Assertions.assertFalse(has(archive, "module", "moduleId", "category-directory"));
        Assertions.assertTrue(archive.manifest().getJSONObject("selection").getJSONArray("requiredObjectKeys").size() > 0);
        Assertions.assertFalse(jsonFile(archive, ".locode/application.json").containsKey("appSetUp"));
        Assertions.assertEquals(List.of("business-directory"), archive.manifest().getJSONObject("selection").getJSONArray("contextNodeIds"));
        Assertions.assertFalse(archive.files().containsKey(".locode/workspace.json"));
        Assertions.assertFalse(has(archive, "document", "docId", "workspace-document"));
        JSONArray selectedNodes = JSON.parseArray(text(archive, ".locode/workspace-nodes.json"));
        Assertions.assertEquals(Set.of("business-directory", "category-directory", "desktop-file", "api-file"), selectedNodes.stream().map(value -> ((JSONObject) value).getString("id")).collect(java.util.stream.Collectors.toSet()));
        Assertions.assertFalse(archive.files().values().stream().map(value -> new String(value, StandardCharsets.UTF_8)).anyMatch(value -> value.contains("deleted-file") || value.contains("react-file") || value.contains("outerExtension")));
    }

    @Test
    void createFlowReferencesHaveNoExactVersionAndNeverExpandTheSelectedSourceVersion() {
        LoadedProject loaded = mixed();
        JSONObject api = api("api-create", "create-flow", JSONObject.of("flowCode", "approval", "optParams",
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowVersion", "value", "1")))));
        loaded.definitions().add(def("api", JSONObject.of("optApiId", "api-create"), "DRAFT", "0", "api", "PROJECT", api));
        ProjectArchivePackage archive = manager.assemble(loaded, selectedObject(key("api", "optApiId", "api-create")), "developer");
        ProjectArchiveIO.validate(archive);
        JSONObject workflow = object(archive, "flow", "flowCode", "approval");
        Set<String> versions = new HashSet<>();
        for (Object value : workflow.getJSONArray("definitions")) versions.add(((JSONObject) value).getString("version"));
        Assertions.assertEquals(Set.of("0"), versions);
        Assertions.assertTrue(kinds(archive).containsAll(Set.of("flow-role", "flow-organize", "flow-stage", "flow-variable")));
        api.getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(1).getJSONObject("callParams")
                .getJSONObject("optParams").getJSONArray("value").getJSONObject(0).put("value", "9");
        ProjectArchivePackage missing = manager.assemble(loaded, selectedObject(key("api", "optApiId", "api-create")), "developer");
        Assertions.assertFalse(hasDiagnostic(missing, "snapshot.dependency_version_missing", "ERROR"));
        Assertions.assertTrue(missing.manifest().getJSONArray("dependencies").stream().map(value -> (JSONObject) value)
                .anyMatch(value -> "flow".equals(value.getJSONObject("toObjectKey").getString("kind")) && value.get("version") == null));
        ProjectArchiveIO.validate(missing);
        Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(missing).isEmpty());
    }

    @Test
    void ontologyDraftDeclaresOptionalTypedSourcesWithoutChangingReceiptText() {
        LoadedProject loaded = mixed();
        String tableReceipt = "0123456789abcdef0123456789abcdef";
        String apiReceipt = "1700000000123";
        String columnReceipt = "fedcba9876543210fedcba9876543210";
        JSONObject ontology = JSONObject.of("objects", JSONArray.of(JSONObject.of("id", "leave", "key", JSONObject.of("source",
                JSONObject.of("kind", "table", "tableId", "table-formal", "version", tableReceipt)), "properties",
                JSONArray.of(JSONObject.of("id", "leaveId", "source", JSONObject.of("kind", "column", "tableId", "table-formal", "column", "id", "version", columnReceipt))))),
                "actions", JSONArray.of(JSONObject.of("id", "apply", "implementation", JSONObject.of("kind", "dde-api", "optApiId", "api-cycle-a", "version", apiReceipt))));
        loaded.definitions().stream().filter(value -> "ontology-draft".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body().put("docContent", ontology.toJSONString());
        ProjectArchivePackage archive = manager.assemble(loaded, selectedObject(key("document", "docId", "ontology-draft")), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertFalse(hasDiagnostic(archive, "snapshot.dependency_version_missing", "ERROR"));
        JSONArray dependencies = archive.manifest().getJSONArray("dependencies");
        List<JSONObject> sourceDependencies = dependencies.stream().map(value -> (JSONObject) value)
                .filter(value -> "ontology-draft".equals(value.getJSONObject("fromObjectKey").getString("portableKey")))
                .filter(value -> !"$.moduleId".equals(value.getString("referencePath"))).toList();
        Assertions.assertEquals(Set.of("$.docContent.objects[0].key.source.tableId", "$.docContent.objects[0].properties[0].source.tableId"),
                sourceDependencies.stream().map(value -> value.getString("referencePath")).collect(java.util.stream.Collectors.toSet()));
        Assertions.assertTrue(sourceDependencies.stream().allMatch(value -> !value.getBooleanValue("required")
                && "table".equals(value.getJSONObject("toObjectKey").getString("kind"))));
        JSONObject decoded = JSON.parseObject(decoded(ProjectArchiveIO.decodeDefinitions(archive), "document", "docId", "ontology-draft", "CURRENT", "0").body().getString("docContent"));
        Assertions.assertEquals(tableReceipt, decoded.getJSONArray("objects").getJSONObject(0).getJSONObject("key").getJSONObject("source").getString("version"));
        Assertions.assertEquals(columnReceipt, decoded.getJSONArray("objects").getJSONObject(0).getJSONArray("properties").getJSONObject(0).getJSONObject("source").getString("version"));
        Assertions.assertEquals(apiReceipt, decoded.getJSONArray("actions").getJSONObject(0).getJSONObject("implementation").getString("version"));
        ProjectArchivePackage frozenSelection = manager.selectArchive(archive, selectedObject(key("document", "docId", "ontology-draft")), "importer");
        Assertions.assertEquals(archive.manifest().getJSONArray("dependencies"), frozenSelection.manifest().getJSONArray("dependencies"));
        Assertions.assertEquals(ontology, JSON.parseObject(decoded(ProjectArchiveIO.decodeDefinitions(frozenSelection), "document", "docId", "ontology-draft", "CURRENT", "0").body().getString("docContent")));
    }

    @Test
    void externalFileIsOnlyTypedDependencyAndHumanTextDoesNotBecomeReference() {
        LoadedProject loaded = mixed();
        JSONObject body = loaded.definitions().stream().filter(value -> "page".equals(value.kind()) && "page-desktop".equals(value.sourceKey().getString("pageId")) && "DRAFT".equals(value.state())).findFirst().orElseThrow().body();
        JSONObject definition = body.getJSONObject("pageDefinition");
        definition.put("asset", JSONObject.of("__type__", "fileId", "value", "external-image"));
        definition.put("debugText", JSONObject.of("apiId", "unknown-looking-id", "text", "page-unrelated"));
        ProjectArchivePackage archive = manager.assemble(loaded, selectedObject(key("page", "pageId", "page-desktop")), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertFalse(kinds(archive).contains("external-file"));
        Assertions.assertTrue(archive.manifest().getJSONArray("dependencies").stream().anyMatch(value -> "EXTERNAL_FILE".equals(((JSONObject) value).getString("dependencyType"))));
        Assertions.assertFalse(hasDiagnostic(archive, "snapshot.dependency_missing", "ERROR"));
        Assertions.assertTrue(text(archive, "业务/类别/类别.page.json").contains("unknown-looking-id"));
    }

    @Test
    void legalLongWorkspaceIdentityUsesDigestAndSelectionRejectsUnavailableOrDuplicateNodes() {
        LoadedProject loaded = mixed();
        String longId = "n".repeat(160);
        loaded.workspace().getJSONArray("nodes").getJSONObject(2).put("id", longId);
        ProjectArchivePackage archive = manager.assemble(loaded, selectedNodes(longId), "developer");
        ProjectArchiveIO.validate(archive);
        JSONObject node = object(archive, "file-node", "id", longId);
        Assertions.assertTrue(node.getJSONObject("objectKey").getString("portableKey").startsWith("sha256:"));
        Assertions.assertEquals(longId, node.getJSONObject("sourceKey").getString("id"));
        Assertions.assertThrows(ObjectException.class, () -> manager.assemble(loaded, selectedNodes("missing"), "developer"));
        Assertions.assertThrows(ObjectException.class, () -> manager.assemble(loaded, selectedNodes(longId, longId), "developer"));
    }

    @Test
    void fullWithoutWorkspaceDocumentKeepsNonNodeDesignsWithoutInventingNativeDocument() {
        LoadedProject loaded = mixed();
        loaded.definitions().removeIf(value -> "workspace-document".equals(value.sourceKey().getString("docId")));
        loaded.workspace().put("nodes", new JSONArray());
        // 此fixture是合法的无节点来源；不能同时留下指向已经移除节点的gatewayFileId。
        for (SnapshotDefinition definition : loaded.definitions()) if ("page-desktop".equals(definition.sourceKey().getString("pageId")))
            definition.body().getJSONObject("pageDefinition").remove("actions");
        JSONObject applicationKey = JSONObject.of("applicationId", "app");
        loaded.diagnostics().add(JSONObject.of("code", "snapshot.workspace_missing", "severity", "WARN",
                "message", "Synthetic missing singleton", "objectKey", ProjectArchiveSupport.objectKey("application", applicationKey),
                "sourceKey", applicationKey, "subject", JSONObject.of("kind", "document",
                        "key", JSONObject.of("docType", ApplicationDocument.DOC_TYPE_WORKSPACE))));
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchiveIO.validate(archive);
        Assertions.assertFalse(archive.files().containsKey(".locode/workspace.json"));
        Assertions.assertTrue(has(archive, "page", "pageId", "page-desktop"));
        Assertions.assertTrue(archive.files().keySet().stream().anyMatch(path -> path.startsWith(".locode/orphans/page/") && path.endsWith(".json")));
        Assertions.assertTrue(hasDiagnostic(archive, "snapshot.workspace_missing", "WARN"));
        JSONObject orphan = archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").stream()
                .map(value -> (JSONObject) value).filter(value -> "snapshot.object_without_node".equals(value.getString("code")))
                .filter(value -> "page".equals(value.getJSONObject("subject").getString("kind"))).findFirst().orElseThrow();
        Assertions.assertEquals(JSONObject.of("pageId", "page-desktop"), orphan.getJSONObject("sourceKey"));
        Assertions.assertEquals(JSONObject.of("pageId", "page-desktop"), orphan.getJSONObject("subject").getJSONObject("key"));
        Assertions.assertFalse(orphan.containsKey("sourceId"));
        Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(archive).stream().anyMatch(value -> "page".equals(value.objectKey().getString("kind"))));
    }

    @Test
    void selectedWorkspaceSingletonCannotSmuggleFullSourceTreeIntoPartialPackage() {
        Assertions.assertThrows(ObjectException.class, () -> manager.assemble(mixed(), selectedObject(key("document", "docId", "workspace-document")), "developer"));
    }

    @Test
    void selectedDiagnosticsFilterByOwningObjectKeyRatherThanMissingSubjectIdentity() {
        LoadedProject loaded = mixed();
        for (String pageId : List.of("page-desktop", "page-unrelated")) {
            JSONObject sourceKey = JSONObject.of("pageId", pageId);
            loaded.diagnostics().add(JSONObject.of("code", "snapshot.resource_missing", "severity", "ERROR",
                    "message", "Synthetic missing catalog", "objectKey", ProjectArchiveSupport.objectKey("page", sourceKey),
                    "sourceKey", sourceKey, "subject", JSONObject.of("kind", "catalog",
                            "key", JSONObject.of("catalogCode", pageId + "-catalog"))));
        }
        ProjectArchivePackage archive = manager.assemble(loaded,
                selectedObject(key("page", "pageId", "page-desktop")), "developer");
        List<JSONObject> diagnostics = archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").stream()
                .map(value -> (JSONObject) value).filter(value -> "snapshot.resource_missing".equals(value.getString("code"))).toList();
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("page-desktop", diagnostics.get(0).getJSONObject("sourceKey").getString("pageId"));
        Assertions.assertEquals("page-desktop-catalog", diagnostics.get(0).getJSONObject("subject")
                .getJSONObject("key").getString("catalogCode"));
    }

    @Test
    void everyNativeArchiveBodyUsesPrettyFormatAndFillsOnlyNullSourceIdentityInMemory() {
        LoadedProject loaded = mixed();
        SnapshotDefinition page = loaded.definitions().stream().filter(value -> "page-desktop".equals(value.sourceKey().getString("pageId")) && "DRAFT".equals(value.state())).findFirst().orElseThrow();
        String originalDefinition = "{\r\n \"body\": {\"componentName\": \"div\", \"text\": \"原文\"}\r\n}";
        page.body().put("pageDefinition", originalDefinition); page.body().put("sourceId", null); page.body().put("description", null);
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        String formatted = text(archive, "业务/类别/类别.page.json");
        JSONObject exported = JSON.parseObject(JSON.toJSONString(page.body(), JSONWriter.Feature.WriteMapNullValue)); exported.put("sourceId", "page-desktop");
        Assertions.assertEquals(JSON.toJSONString(exported, JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat), formatted);
        Assertions.assertTrue(formatted.startsWith("{\n")); Assertions.assertTrue(formatted.contains("\n"));
        JSONObject parsed = JSON.parseObject(formatted);
        Assertions.assertEquals(originalDefinition, parsed.get("pageDefinition"));
        Assertions.assertEquals("page-desktop", parsed.get("sourceId")); Assertions.assertNull(page.body().get("sourceId"));
        Assertions.assertTrue(parsed.containsKey("description")); Assertions.assertNull(parsed.get("description"));
        for (var entry : archive.files().entrySet()) {
            String body = new String(entry.getValue(), StandardCharsets.UTF_8);
            Assertions.assertEquals(JSON.toJSONString(JSON.parse(body), JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat),
                    body, entry.getKey());
        }
    }

    @Test
    void frozenReleaseDirectorySelectionUsesSameClosureWithoutSourceDatabaseReadsOrRecapture() {
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        ProjectSnapshotDatabaseLoader database = Mockito.mock(ProjectSnapshotDatabaseLoader.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "loader", database);
        ProjectArchivePackage release = manager.assemble(mixed(), all(ProjectSnapshotRequest.SnapshotType.RELEASE), "source-publisher");
        ProjectSnapshotRequest selection = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE,
                ProjectSnapshotRequest.SelectionMode.SELECTED, List.of("category-directory"), List.of());
        ProjectArchivePackage selected = manager.selectArchive(release, selection, "target-importer");
        Assertions.assertEquals("RELEASE", selected.manifest().getString("snapshotType")); Assertions.assertEquals("PARTIAL", selected.manifest().getString("packageScope"));
        for (String field : List.of("sourceProjectIdentity", "sourceApplicationId", "sourceTopUnit", "captureRevision", "createdAt", "createdBy")) Assertions.assertEquals(release.manifest().get(field), selected.manifest().get(field));
        Assertions.assertFalse(selected.files().containsKey(".locode/workspace.json"));
        Assertions.assertFalse(has(selected, "page", "pageId", "page-unrelated")); Assertions.assertTrue(has(selected, "api", "optApiId", "api-cycle-b"));
        Assertions.assertEquals("B0", decoded(ProjectArchiveIO.decodeDefinitions(selected), "page", "pageId", "page-desktop", "PUBLISHED", "B0").body().getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        Assertions.assertEquals(release.manifest(), manager.selectArchive(release, all(ProjectSnapshotRequest.SnapshotType.RELEASE), "another-user").manifest());
        Assertions.assertThrows(ObjectException.class, () -> manager.selectArchive(release, selectedNodes("category-directory"), "importer"));
        Mockito.verifyNoInteractions(applications, database);
    }

    @Test
    void selectingFrozenObjectKeepsItsSourceVersionAndUploadedPartialCanBeSelectedAgain() {
        LoadedProject loaded = mixed();
        JSONObject create = api("api-create", "create-flow", JSONObject.of("flowCode", "approval", "optParams",
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowVersion", "value", "1")))));
        loaded.definitions().add(def("api", JSONObject.of("optApiId", "api-create"), "DRAFT", "0", "api", "PROJECT", create));
        ProjectArchivePackage source = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "source-author");
        ProjectArchivePackage selected = manager.selectArchive(source, selectedObject(key("flow", "flowCode", "approval")), "importer");
        Set<String> versions = new HashSet<>();
        for (Object value : object(selected, "flow", "flowCode", "approval").getJSONArray("definitions")) versions.add(((JSONObject) value).getString("version"));
        Assertions.assertEquals(Set.of("0"), versions);
        ProjectArchivePackage partial = manager.assemble(mixed(), selectedNodes("category-directory"), "source-author");
        ProjectArchivePackage narrowed = manager.selectArchive(partial, selectedObject(key("api", "optApiId", "api-cycle-a")), "importer");
        Assertions.assertFalse(has(narrowed, "application", "applicationId", "app"));
        Assertions.assertEquals("app", jsonFile(narrowed, ".locode/application.json").getString("applicationId"));
        Assertions.assertFalse(narrowed.files().containsKey(".locode/workspace.json"));
        Assertions.assertTrue(has(narrowed, "api", "optApiId", "api-cycle-b"));
        Assertions.assertFalse(has(narrowed, "page", "pageId", "page-desktop"));
        Assertions.assertThrows(ObjectException.class, () -> manager.selectArchive(partial, selectedObject(key("page", "pageId", "page-unrelated")), "importer"));
    }

    static LoadedProject mixed() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setProjectRevision(3L);
        List<SnapshotDefinition> definitions = new ArrayList<>();
        definitions.add(def("application", JSONObject.of("applicationId", "app"), "CURRENT", null, null, "PROJECT",
                JSONObject.of("applicationId", "app", "topUnit", "tenant", "appName", "OA", "appSetUp", JSONObject.of("loginPage", JSONObject.of("source", "builtin", "id", "login-default"), "i18n", "zh_CN"))));
        for (String module : List.of("app_common", "business")) definitions.add(current("module", JSONObject.of("moduleId", module), JSONObject.of("moduleId", module, "applicationId", "app", "moduleName", module)));
        for (String state : List.of("DRAFT", "PUBLISHED")) {
            JSONObject body = page("page-desktop", "DRAFT".equals(state) ? "D1" : "B0");
            body.getJSONObject("pageDefinition").put("actions", JSONArray.of(JSONObject.of("type", "callGateway", "gatewayFileId", "api-file")));
            definitions.add(def("page", JSONObject.of("pageId", "page-desktop"), state, "DRAFT".equals(state) ? "0" : "B0", null, "PROJECT", body));
        }
        for (String pageId : List.of("page-react", "page-mobile", "page-unrelated")) {
            JSONObject body = page(pageId, pageId);
            if ("page-react".equals(pageId)) body.put("pageDefinition", JSONObject.of("config", JSONObject.of("type", "react-page", "source", "export default () => <div>api-cycle-a</div>;\n", "modules", JSONObject.of("./lib/title.ts", "export const label = 'page-desktop';\n"))));
            if ("page-mobile".equals(pageId)) { body.put("appPageDefinition", body.remove("pageDefinition")); }
            definitions.add(def("page", JSONObject.of("pageId", pageId), "DRAFT", "0", null, "PROJECT", body));
            definitions.add(def("page", JSONObject.of("pageId", pageId), "PUBLISHED", "B0", null, "PROJECT", JSON.parseObject(body.toJSONString())));
        }
        JSONObject a = api("api-cycle-a", "query", JSONObject.of("tableId", "table-formal"));
        a.getJSONObject("dataOptDescJson").getJSONArray("nodes").add(rawNode("call", "callModule", JSONObject.of("optApiId", "api-cycle-b")));
        JSONObject b = api("api-cycle-b", "call-module", JSONObject.of("optApiId", "api-cycle-a"));
        for (JSONObject api : List.of(a, b)) for (String state : List.of("DRAFT", "PUBLISHED")) definitions.add(def("api", JSONObject.of("optApiId", api.getString("optApiId")), state, "DRAFT".equals(state) ? "0" : "B0", "api", "PROJECT", JSON.parseObject(api.toJSONString())));
        for (int version : List.of(0, 1, 2)) definitions.add(def("flow", JSONObject.of("flowCode", "approval"), version == 0 ? "DRAFT" : "PUBLISHED", Integer.toString(version), "flow", "PROJECT", flow(version)));
        definitions.add(current("flow-role", JSONObject.of("moduleId", "business", "roleCode", "approver"), JSONObject.of("moduleId", "business", "roleCode", "approver", "formulaCode", "formula")));
        definitions.add(current("flow-organize", JSONObject.of("moduleId", "business", "roleCode", "dept"), JSONObject.of("moduleId", "business", "roleCode", "dept")));
        definitions.add(current("flow-stage", JSONObject.of("moduleId", "business", "stageCode", "review"), JSONObject.of("moduleId", "business", "stageCode", "review", "expireCallApi", "api-cycle-b")));
        definitions.add(current("flow-variable", JSONObject.of("moduleId", "business", "varName", "leaveDays"), JSONObject.of("moduleId", "business", "varName", "leaveDays")));
        definitions.add(current("role", JSONObject.of("roleCode", "applicant"), JSONObject.of("roleCode", "applicant", "applicationId", "app", "roleType", "S")));
        definitions.add(current("data-scope", JSONObject.of("optScopeCode", "self"), JSONObject.of("optScopeCode", "self", "moduleId", "business", "filterCondition", "creator = session.user")));
        definitions.add(current("role", JSONObject.of("roleCode", "applicant", "optApiId", "api-cycle-a"), JSONObject.of("roleCode", "applicant", "optApiId", "api-cycle-a", "powerType", "A", "optScopeCodes", "self")));
        definitions.add(current("i18n", JSONObject.of("applicationId", "app", "msgKey", "message".repeat(24)), JSONObject.of("applicationId", "app", "msgKey", "message".repeat(24), "msgValue", "page-desktop api-cycle-a must stay text")));
        for (String kind : List.of("service", "catalog", "rule", "formula")) {
            String pk = Map.of("service", "serviceId", "catalog", "catalogCode", "rule", "ruleId", "formula", "formulaCode").get(kind);
            JSONObject body = JSONObject.of(pk, kind, "topUnit", "tenant");
            if ("catalog".equals(kind)) body.put("dataDictionaries", JSONArray.of(JSONObject.of("dataCode", "annual", "dataValue", "年假")));
            definitions.add(def(kind, JSONObject.of(pk, kind), "CURRENT", null, null, "TENANT", body));
            definitions.add(current("resource-binding", JSONObject.of("applicationId", "app", "resourceId", kind), JSONObject.of("applicationId", "app", "resourceId", kind, "resourceType", Map.of("service", "1", "catalog", "2", "rule", "3", "formula", "4").get(kind))));
        }
        for (String table : List.of("table-formal", "table-other")) definitions.add(def("table", JSONObject.of("tableId", table), "FORMAL_BASELINE", null, null, "PROJECT", JSONObject.of("tableId", table, "serviceId", "service", "columns", JSONArray.of(JSONObject.of("tableId", table, "columnName", "id", "checkRuleId", "rule", "referenceType", "1", "referenceData", "catalog")))));
        definitions.add(def("table", JSONObject.of("tableId", "table-draft"), "DRAFT", "0", null, "PROJECT", JSONObject.of("tableId", "table-draft", "serviceId", "service", "metadataJson", JSONObject.of("columns", new JSONArray()))));
        definitions.add(def("relation", JSONObject.of("relationId", "relation"), "FORMAL_BASELINE", null, null, "PROJECT", JSONObject.of("relationId", "relation", "parentTableId", "table-formal", "childTableId", "table-other")));
        JSONObject workspaceBody = JSONObject.of("docId", "workspace-document", "applicationId", "app", "docName", "workspace", "docType", "workspace", "creator", "source-author");
        definitions.add(current("document", JSONObject.of("docId", "workspace-document"), workspaceBody));
        definitions.add(def("document", JSONObject.of("docId", "plan"), "CURRENT", null, "plan", "PROJECT", JSONObject.of("docId", "plan", "docType", ApplicationDocument.DOC_TYPE_DEVELOP_PLAN, "docName", "计划", "docContent", "# 计划\n必须保持普通文字 page-desktop。\n")));
        definitions.add(def("document", JSONObject.of("docId", "ontology-draft"), "CURRENT", "0", "ontology", "PROJECT", JSONObject.of("docId", "ontology-draft", "moduleId", "business", "docType", "ontology", "docName", "本体", "docContent", "{\"objects\":[]}")));
        definitions.add(def("ontology", JSONObject.of("ontologyId", "ontology"), "PUBLISHED", "1", null, "PROJECT", JSONObject.of("ontologyId", "ontology", "version", 1, "moduleId", "business", "sourceDraftId", "ontology-draft", "definitionJson", JSONObject.of("objects", new JSONArray(), "links", new JSONArray()), "dependencyEvidence", new JSONArray())));
        JSONArray nodes = JSONArray.of(dir("business-directory", null, "业务"), dir("category-directory", "business-directory", "类别"),
                node("desktop-file", "category-directory", "类别", "page", "page-desktop"), node("api-file", "category-directory", "类别接口", "api", "api-cycle-a"),
                node("react-file", "business-directory", "组件", "react-page", "page-react"), node("mobile-file", "business-directory", "移动", "mobile", "page-mobile"), dir("empty-directory", null, "空目录"));
        nodes.getJSONObject(0).put("nodeRevision", 3);
        JSONObject workspace = JSONObject.of("version", 1, "applicationId", "app", "nodes", nodes, "tombstones", JSONArray.of(JSONObject.of("id", "deleted-file", "remoteId", "deleted-page")), "workspaceSync", JSONObject.of("revision", 7), "archiveSources", JSONObject.of("old", "mapping"));
        workspaceBody.put("docContent", "{\r\n  \"fileTree\":" + workspace.toJSONString() + ",\r\n  \"workspaceSync\":{\"revision\":7},\"outerExtension\":{\"label\":\"source-only\"}\r\n}");
        return new LoadedProject(app, workspace, definitions, new JSONArray());
    }

    private static JSONObject page(String id, String content) { return JSONObject.of("pageId", id, "pageName", id, "moduleId", "business", "applicationId", "app", "pageDefinition", JSONObject.of("body", JSONObject.of("componentName", "div", "text", content)), "dataStructure", new JSONObject()); }
    private static JSONObject api(String id, String kind, JSONObject config) {
        String backendType = Map.of("query", "query", "call-module", "callModule", "create-flow", "createFlow").get(kind);
        return JSONObject.of("optApiId", id, "optName", id, "moduleId", "business", "applicationId", "app", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(rawNode("start", "start", new JSONObject()), rawNode("operation", backendType, config), rawNode("end", "results", new JSONObject())), "edges", new JSONArray()));
    }
    private static JSONObject rawNode(String id, String type, JSONObject config) { return JSONObject.of("id", id, "type", type, "name", id, "callParams", config); }
    private static JSONObject flow(int version) {
        JSONArray nodes = JSONArray.of(JSONObject.of("nodeId", "start", "nodeType", "A", "nodeName", "开始"), JSONObject.of("nodeId", "end", "nodeType", "F", "nodeName", "结束"));
        JSONArray transitions = JSONArray.of(JSONObject.of("transId", "line", "startNodeId", "start", "endNodeId", "end"));
        JSONArray nativeNodes = JSON.parseArray(nodes.toJSONString()); JSONArray nativeTransitions = JSON.parseArray(transitions.toJSONString());
        for (Object value : nativeNodes) { ((JSONObject) value).put("flowCode", "approval"); ((JSONObject) value).put("flowVersion", version); }
        for (Object value : nativeTransitions) { ((JSONObject) value).put("flowCode", "approval"); ((JSONObject) value).put("flowVersion", version); }
        return JSONObject.of("flowCode", "approval", "flowName", "审批", "moduleId", "business", "flowVersion", version, "flowState", "B", "firstNodeId", "start", "nodeList", nativeNodes, "transList", nativeTransitions,
                "flowJsonDesc", JSONObject.of("nodeList", nodes, "transList", transitions));
    }
    private static JSONObject dir(String id, String parent, String name) { return JSONObject.of("id", id, "parentId", parent, "name", name, "type", "directory"); }
    private static JSONObject node(String id, String parent, String name, String type, String remoteId) { return JSONObject.of("id", id, "parentId", parent, "name", name, "type", "file", "docType", type, "remoteId", remoteId); }
    private static SnapshotDefinition def(String kind, JSONObject key, String state, String version, String docType, String scope, JSONObject body) { return new SnapshotDefinition(kind, key, state, version, docType, scope, body); }
    private static SnapshotDefinition current(String kind, JSONObject key, JSONObject body) { return def(kind, key, "CURRENT", null, null, "PROJECT", body); }
    private static JSONObject key(String kind, String field, String id) { return ProjectArchiveSupport.objectKey(kind, JSONObject.of(field, id)); }
    private static ProjectSnapshotRequest all(ProjectSnapshotRequest.SnapshotType type) { return new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()); }
    private static ProjectSnapshotRequest selectedNodes(String... nodes) { return new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(nodes), List.of()); }
    private static ProjectSnapshotRequest selectedObject(JSONObject key) { return new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(key)); }
    private static JSONObject jsonFile(ProjectArchivePackage archive, String path) { return JSON.parseObject(archive.files().get(path)); }
    private static JSONArray arrayFile(ProjectArchivePackage archive, String path) { return JSON.parseArray(text(archive, path)); }
    private static Set<String> values(JSONArray rows, String field) { Set<String> result = new HashSet<>(); for (Object row : rows) result.add(((JSONObject) row).getString(field)); return result; }
    private static Set<String> configPaths(ProjectArchivePackage archive) { Set<String> result = new HashSet<>(); for (String path : archive.files().keySet()) if (path.startsWith(".locode/config/")) result.add(path); return result; }
    private static String text(ProjectArchivePackage archive, String path) { return new String(archive.files().get(path), StandardCharsets.UTF_8); }
    private static Set<String> kinds(ProjectArchivePackage archive) { Set<String> result = new HashSet<>(); for (Object value : archive.manifest().getJSONArray("objects")) result.add(((JSONObject) value).getJSONObject("objectKey").getString("kind")); return result; }
    private static JSONObject object(ProjectArchivePackage archive, String kind, String field, String id) { return archive.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value).filter(value -> key(kind, field, id).equals(value.getJSONObject("objectKey"))).findFirst().orElseThrow(); }
    private static boolean has(ProjectArchivePackage archive, String kind, String field, String id) { return archive.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value).anyMatch(value -> key(kind, field, id).equals(value.getJSONObject("objectKey"))); }
    private static boolean hasDiagnostic(ProjectArchivePackage archive, String code, String severity) { return archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").stream().map(value -> (JSONObject) value).anyMatch(value -> code.equals(value.getString("code")) && severity.equals(value.getString("severity"))); }
    private static ProjectArchiveIO.DecodedDefinition decoded(List<ProjectArchiveIO.DecodedDefinition> definitions, String kind, String field, String id, String state, String version) { return definitions.stream().filter(value -> key(kind, field, id).equals(value.objectKey()) && state.equals(value.state()) && Objects.equals(version, value.version())).findFirst().orElseThrow(); }
}
