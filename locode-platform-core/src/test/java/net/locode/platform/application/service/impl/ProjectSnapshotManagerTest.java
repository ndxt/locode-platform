package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** Real domain-shaped codec bodies, not the minimal normalized S01 envelopes. */
class ProjectSnapshotManagerTest {
    private final ProjectSnapshotManagerImpl manager = new ProjectSnapshotManagerImpl();

    @Test
    void captureAuthorizesLoadedTenantAndRejectsUnavailableProjectBeforeAnyDomainRead() {
        ApplicationInfoDao applicationDao = Mockito.mock(ApplicationInfoDao.class);
        ProjectSnapshotDatabaseLoader loader = Mockito.mock(ProjectSnapshotDatabaseLoader.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applicationDao);
        ReflectionTestUtils.setField(manager, "loader", loader);
        LoadedProject loaded = mixed(); ApplicationInfo app = loaded.application(); app.setAppStatus("T");
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        ProjectSnapshotRequest request = all(ProjectSnapshotRequest.SnapshotType.DRAFT);
        Mockito.when(applicationDao.getObjectById("app")).thenReturn(app);
        Mockito.when(loader.load(app, request.snapshotType())).thenReturn(loaded);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchiveIO.validate(manager.capture("app", request, user));
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "developer"));
            Mockito.verify(loader).load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
            Mockito.clearInvocations(loader);
            app.setAppStatus("F");
            Assertions.assertThrows(ObjectException.class, () -> manager.capture("app", request, user));
            Mockito.verifyNoInteractions(loader);
            app.setAppStatus("T");
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "developer"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic permission denial"));
            Assertions.assertThrows(ObjectException.class, () -> manager.capture("app", request, user));
            Mockito.verifyNoInteractions(loader);
            Mockito.when(applicationDao.getObjectById("missing")).thenReturn(null);
            Assertions.assertThrows(ObjectException.class, () -> manager.capture("missing", request, user));
            Mockito.verifyNoInteractions(loader);
        }
    }

    @Test
    void fullDraftCoversAllFamiliesAndRoundTripsOriginalReactAndNonNodeDocuments() throws Exception {
        ProjectArchivePackage archive = manager.assemble(mixed(), all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchiveIO.validate(archive);
        Set<String> kinds = kinds(archive);
        Set<String> expected = new HashSet<>(ProjectArchiveSupport.KINDS); expected.remove("external-file");
        Assertions.assertEquals(expected, kinds);
        JSONObject workspace = jsonFile(archive, ".locode/workspace.json");
        Assertions.assertEquals(1, workspace.getJSONArray("tombstones").size());
        Assertions.assertFalse(workspace.containsKey("archiveSources"));
        Assertions.assertFalse(workspace.containsKey("workspaceSync"));
        Assertions.assertFalse(workspace.getJSONArray("nodes").getJSONObject(0).containsKey("nodeRevision"));
        Assertions.assertEquals("export default () => <div>api-cycle-a</div>;\n", text(archive, "workspace/业务/组件.page.tsx"));
        Assertions.assertEquals("export const label = 'page-desktop';\n", text(archive, "workspace/业务/组件.modules/lib/title.ts"));
        JSONObject decoded = ProjectArchiveIO.decodeArtifact(archive, key("page", "pageId", "page-react"), "DRAFT", "0");
        Assertions.assertEquals("export default () => <div>api-cycle-a</div>;\n", decoded.getJSONObject("pageDefinition").getJSONObject("config").getString("source"));
        Assertions.assertEquals("export const label = 'page-desktop';\n", decoded.getJSONObject("pageDefinition").getJSONObject("config").getJSONObject("modules").getString("./lib/title.ts"));
        JSONObject mobile = ProjectArchiveIO.decodeArtifact(archive, key("page", "pageId", "page-mobile"), "DRAFT", "0");
        Assertions.assertNotNull(mobile.getJSONObject("appPageDefinition"));
        Assertions.assertEquals("D1", ProjectArchiveIO.decodeArtifact(archive, key("page", "pageId", "page-desktop"), "DRAFT", "0")
                .getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        Assertions.assertTrue(archive.files().keySet().stream().anyMatch(path -> path.startsWith(".locode/orphans/document/")));
        Assertions.assertEquals("default", jsonFile(archive, ".locode/application.json").getJSONObject("appSetUp").getString("loginPage"));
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
        Assertions.assertEquals(workspace, JSON.parseObject(nativeWorkspace.getString("docContent")).getJSONObject("fileTree"));
        Assertions.assertEquals("# 计划\n必须保持普通文字 page-desktop。\n", decoded(definitions, "document", "docId", "plan", "CURRENT", null).body().getString("docContent"));
        Assertions.assertEquals("D1", decoded(definitions, "page", "pageId", "page-desktop", "DRAFT", "0").body().getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        Assertions.assertEquals("B0", decoded(definitions, "page", "pageId", "page-desktop", "PUBLISHED", "B0").body().getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        Assertions.assertEquals("table-formal", decoded(definitions, "table", "tableId", "table-formal", "FORMAL_BASELINE", null).body().getJSONArray("columns").getJSONObject(0).getString("tableId"));
        Assertions.assertEquals("self", definitions.stream().filter(value -> "role".equals(value.objectKey().getString("kind")) && value.sourceKey().containsKey("optApiId")).findFirst().orElseThrow().body().getString("optScopeCodes"));
        Assertions.assertEquals("annual", decoded(definitions, "catalog", "catalogCode", "catalog", "CURRENT", null).body().getJSONArray("dataDictionaries").getJSONObject(0).getString("dataCode"));
        JSONObject nativeFlow = decoded(definitions, "flow", "flowCode", "approval", "PUBLISHED", "2").body();
        Assertions.assertEquals("start", nativeFlow.getJSONArray("nodeList").getJSONObject(0).getString("nodeId"));
        Assertions.assertEquals("approval", nativeFlow.getJSONArray("nodeList").getJSONObject(0).getString("flowCode"));
        Assertions.assertEquals(2, nativeFlow.getJSONArray("nodeList").getJSONObject(0).getIntValue("flowVersion"));
        Assertions.assertEquals("start", nativeFlow.getJSONArray("transList").getJSONObject(0).getString("startNodeId"));
        for (ProjectArchiveIO.DecodedDefinition value : definitions) {
            Assertions.assertEquals(ProjectArchiveSupport.objectKey(value.objectKey().getString("kind"), value.sourceKey()), value.objectKey());
            JSONObject callerBody = value.body(); callerBody.put("callerMutation", true);
            Assertions.assertFalse(value.body().containsKey("callerMutation"));
        }
    }

    @Test
    void rawReactModulesAndMarkdownPreserveOriginalCrLfBytesThroughZipAndBatchDecode() throws Exception {
        LoadedProject loaded = mixed();
        String source = "export default () => <div>第一行</div>;\r\n// second\r\n";
        String module = "export const title = '请假';\r\n";
        String markdown = "# 计划\r\n下一行\r\n";
        for (SnapshotDefinition definition : loaded.definitions()) {
            if ("page-react".equals(definition.sourceKey().getString("pageId"))) {
                JSONObject config = definition.body().getJSONObject("pageDefinition").getJSONObject("config");
                config.put("source", source); config.put("modules", JSONObject.of("./lib/title.ts", module));
            }
            if ("plan".equals(definition.sourceKey().getString("docId"))) definition.body().put("docContent", markdown);
        }
        ProjectArchivePackage archive = manager.assemble(loaded, all(ProjectSnapshotRequest.SnapshotType.DRAFT), "developer");
        ProjectArchivePackage restored = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
        Assertions.assertArrayEquals(source.getBytes(StandardCharsets.UTF_8), restored.files().get("workspace/业务/组件.page.tsx"));
        Assertions.assertArrayEquals(module.getBytes(StandardCharsets.UTF_8), restored.files().get("workspace/业务/组件.modules/lib/title.ts"));
        List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(restored);
        JSONObject react = decoded(definitions, "page", "pageId", "page-react", "DRAFT", "0").body().getJSONObject("pageDefinition").getJSONObject("config");
        Assertions.assertEquals(source, react.getString("source"));
        Assertions.assertEquals(module, react.getJSONObject("modules").getString("./lib/title.ts"));
        Assertions.assertEquals(markdown, decoded(definitions, "document", "docId", "plan", "CURRENT", null).body().getString("docContent"));
    }

    @Test
    void releaseUsesFormalB0AndMetadataExcludesUnpublishedDraftAndTombstones() {
        ProjectArchivePackage archive = manager.assemble(mixed(), all(ProjectSnapshotRequest.SnapshotType.RELEASE), "developer");
        ProjectArchiveIO.validate(archive);
        for (Object value : archive.manifest().getJSONArray("objects")) for (Object version : ((JSONObject) value).getJSONArray("definitions"))
            Assertions.assertNotEquals("DRAFT", ((JSONObject) version).getString("state"));
        Assertions.assertFalse(has(archive, "table", "tableId", "table-draft"));
        Assertions.assertTrue(has(archive, "table", "tableId", "table-formal"));
        JSONObject page = ProjectArchiveIO.decodeArtifact(archive, key("page", "pageId", "page-desktop"), "PUBLISHED", "B0");
        Assertions.assertEquals("B0", page.getJSONObject("pageDefinition").getJSONObject("body").getString("text"));
        Assertions.assertTrue(jsonFile(archive, ".locode/workspace.json").getJSONArray("tombstones").isEmpty());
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
        Assertions.assertTrue(jsonFile(archive, ".locode/workspace.json").getJSONArray("tombstones").isEmpty());
    }

    @Test
    void exactFlowVersionAlsoFreezesLatestAndModuleContextButMissingVersionBlocksWriter() {
        LoadedProject loaded = mixed();
        JSONObject api = api("api-create", "create-flow", JSONObject.of("flowCode", "approval", "optParams",
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowVersion", "value", "1")))));
        loaded.definitions().add(def("api", JSONObject.of("optApiId", "api-create"), "DRAFT", "0", "api", "PROJECT", api));
        ProjectArchivePackage archive = manager.assemble(loaded, selectedObject(key("api", "optApiId", "api-create")), "developer");
        ProjectArchiveIO.validate(archive);
        JSONObject workflow = object(archive, "flow", "flowCode", "approval");
        Set<String> versions = new HashSet<>();
        for (Object value : workflow.getJSONArray("definitions")) versions.add(((JSONObject) value).getString("version"));
        Assertions.assertEquals(Set.of("0", "1", "2"), versions);
        Assertions.assertTrue(kinds(archive).containsAll(Set.of("flow-role", "flow-organize", "flow-stage", "flow-variable")));
        api.getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(1).getJSONObject("callParams")
                .getJSONObject("optParams").getJSONArray("value").getJSONObject(0).put("value", "9");
        ProjectArchivePackage missing = manager.assemble(loaded, selectedObject(key("api", "optApiId", "api-create")), "developer");
        Assertions.assertTrue(hasDiagnostic(missing, "snapshot.dependency_version_missing", "ERROR"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(missing));
    }

    @Test
    void ontologyNativeTableAndApiReceiptsRemainEvidenceWithoutSelectingPublicationDigestVersions() {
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
        Assertions.assertTrue(dependencies.stream().anyMatch(value -> tableReceipt.equals(((JSONObject) value).getString("version")) && "table".equals(((JSONObject) value).getJSONObject("toObjectKey").getString("kind"))));
        Assertions.assertTrue(dependencies.stream().anyMatch(value -> apiReceipt.equals(((JSONObject) value).getString("version")) && "api".equals(((JSONObject) value).getJSONObject("toObjectKey").getString("kind"))));
        Assertions.assertFalse(dependencies.stream().anyMatch(value -> columnReceipt.equals(((JSONObject) value).getString("version"))));
        Assertions.assertNull(object(archive, "table", "tableId", "table-formal").getJSONArray("definitions").getJSONObject(0).get("version"));
        JSONObject decoded = JSON.parseObject(decoded(ProjectArchiveIO.decodeDefinitions(archive), "document", "docId", "ontology-draft", "CURRENT", null).body().getString("docContent"));
        Assertions.assertEquals(tableReceipt, decoded.getJSONArray("objects").getJSONObject(0).getJSONObject("key").getJSONObject("source").getString("version"));
        Assertions.assertEquals(columnReceipt, decoded.getJSONArray("objects").getJSONObject(0).getJSONArray("properties").getJSONObject(0).getJSONObject("source").getString("version"));
        Assertions.assertEquals(apiReceipt, decoded.getJSONArray("actions").getJSONObject(0).getJSONObject("implementation").getString("version"));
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
        Assertions.assertTrue(text(archive, "workspace/业务/类别/类别.page.json").contains("unknown-looking-id"));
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

    static LoadedProject mixed() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setProjectRevision(3L);
        List<SnapshotDefinition> definitions = new ArrayList<>();
        definitions.add(def("application", JSONObject.of("applicationId", "app"), "CURRENT", null, null, "PROJECT",
                JSONObject.of("applicationId", "app", "topUnit", "tenant", "appName", "OA", "appSetUp", JSONObject.of("loginPage", "default", "i18n", true))));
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
        definitions.add(current("document", JSONObject.of("docId", "workspace-document"), JSONObject.of("docId", "workspace-document", "docType", "workspace")));
        definitions.add(def("document", JSONObject.of("docId", "plan"), "CURRENT", null, "md", "PROJECT", JSONObject.of("docId", "plan", "docType", ApplicationDocument.DOC_TYPE_DEVELOP_PLAN, "docName", "计划", "docContent", "# 计划\n必须保持普通文字 page-desktop。\n")));
        definitions.add(def("document", JSONObject.of("docId", "ontology-draft"), "CURRENT", null, "ontology", "PROJECT", JSONObject.of("docId", "ontology-draft", "moduleId", "business", "docType", "ontology", "docName", "本体", "docContent", "{\"objects\":[]}")));
        definitions.add(def("ontology", JSONObject.of("ontologyId", "ontology"), "PUBLISHED", "1", null, "PROJECT", JSONObject.of("ontologyId", "ontology", "moduleId", "business", "sourceDraftId", "ontology-draft", "definitionJson", "{\"objects\":[],\"links\":[]}", "dependencyEvidence", new JSONArray())));
        JSONArray nodes = JSONArray.of(dir("business-directory", null, "业务"), dir("category-directory", "business-directory", "类别"),
                node("desktop-file", "category-directory", "类别", "page", "page-desktop"), node("api-file", "category-directory", "类别接口", "api", "api-cycle-a"),
                node("react-file", "business-directory", "组件", "react-page", "page-react"), node("mobile-file", "business-directory", "移动", "mobile", "page-mobile"), dir("empty-directory", null, "空目录"));
        nodes.getJSONObject(0).put("nodeRevision", 3);
        JSONObject workspace = JSONObject.of("version", 1, "applicationId", "app", "nodes", nodes, "tombstones", JSONArray.of(JSONObject.of("id", "deleted-file", "remoteId", "deleted-page")), "workspaceSync", JSONObject.of("revision", 7), "archiveSources", JSONObject.of("old", "mapping"));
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
    private static JSONObject node(String id, String parent, String name, String type, String remoteId) { return JSONObject.of("id", id, "parentId", parent, "name", name, "type", "file", "fileType", type, "remoteId", remoteId); }
    private static SnapshotDefinition def(String kind, JSONObject key, String state, String version, String fileType, String scope, JSONObject body) { return new SnapshotDefinition(kind, key, state, version, fileType, scope, body); }
    private static SnapshotDefinition current(String kind, JSONObject key, JSONObject body) { return def(kind, key, "CURRENT", null, null, "PROJECT", body); }
    private static JSONObject key(String kind, String field, String id) { return ProjectArchiveSupport.objectKey(kind, JSONObject.of(field, id)); }
    private static ProjectSnapshotRequest all(ProjectSnapshotRequest.SnapshotType type) { return new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()); }
    private static ProjectSnapshotRequest selectedNodes(String... nodes) { return new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(nodes), List.of()); }
    private static ProjectSnapshotRequest selectedObject(JSONObject key) { return new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(key)); }
    private static JSONObject jsonFile(ProjectArchivePackage archive, String path) { return JSON.parseObject(archive.files().get(path)); }
    private static String text(ProjectArchivePackage archive, String path) { return new String(archive.files().get(path), StandardCharsets.UTF_8); }
    private static Set<String> kinds(ProjectArchivePackage archive) { Set<String> result = new HashSet<>(); for (Object value : archive.manifest().getJSONArray("objects")) result.add(((JSONObject) value).getJSONObject("objectKey").getString("kind")); return result; }
    private static JSONObject object(ProjectArchivePackage archive, String kind, String field, String id) { return archive.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value).filter(value -> key(kind, field, id).equals(value.getJSONObject("objectKey"))).findFirst().orElseThrow(); }
    private static boolean has(ProjectArchivePackage archive, String kind, String field, String id) { return archive.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value).anyMatch(value -> key(kind, field, id).equals(value.getJSONObject("objectKey"))); }
    private static boolean hasDiagnostic(ProjectArchivePackage archive, String code, String severity) { return archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").stream().map(value -> (JSONObject) value).anyMatch(value -> code.equals(value.getString("code")) && severity.equals(value.getString("severity"))); }
    private static ProjectArchiveIO.DecodedDefinition decoded(List<ProjectArchiveIO.DecodedDefinition> definitions, String kind, String field, String id, String state, String version) { return definitions.stream().filter(value -> key(kind, field, id).equals(value.objectKey()) && state.equals(value.state()) && Objects.equals(version, value.version())).findFirst().orElseThrow(); }
}
