package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.lang.reflect.Field;
import java.util.*;

class ProjectSnapshotDatabaseLoaderTest {
    private final ProjectSnapshotDatabaseLoader loader = new ProjectSnapshotDatabaseLoader();
    private final Map<String, Object> mocks = new HashMap<>();

    ProjectSnapshotDatabaseLoaderTest() throws Exception {
        for (Field field : ProjectSnapshotDatabaseLoader.class.getDeclaredFields()) {
            if (!BaseDaoImpl.class.isAssignableFrom(field.getType())) continue;
            Object mock = Mockito.mock(field.getType()); field.setAccessible(true); field.set(loader, mock); mocks.put(field.getName(), mock);
        }
    }

    @Test
    void projectErWithoutWorkspaceNodeCapturesDraftMetadataColumnsAndOnlyExplicitRelation() {
        ApplicationInfo app = application();
        ApplicationDocument er = new ApplicationDocument(); er.setDocId("er"); er.setApplicationId("app");
        er.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); er.setDocName("ER");
        er.setDocContent(JSONObject.of("format", "unified", "tables", JSONArray.of(
                JSONObject.of("id", "local-one", "resourceId", "service", "sources", JSONObject.of("draft", JSONObject.of("id", "draft-one"), "metadata", JSONObject.of("id", "formal-one"))),
                JSONObject.of("id", "local-two", "resourceId", "service", "sources", JSONObject.of("metadata", JSONObject.of("id", "formal-two")))),
                "graph", JSONObject.of("relations", JSONArray.of(JSONObject.of("id", "local-edge", "source", "local-one", "target", "local-two", "metadataRelationId", "declared-relation")))).toJSONString());
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null)).thenReturn(List.of(er));
        bindService(app.getTopUnit());
        TableStruct draft = new TableStruct(); draft.setTableId("draft-one"); draft.setServiceId("service"); draft.setMetadataJson(JSONObject.of("columns", new JSONArray()));
        Mockito.when(mock("tableDrafts", TableStructDao.class).getObjectById("draft-one")).thenReturn(draft);
        MetaTable one = table("formal-one"); MetaTable two = table("formal-two");
        Mockito.when(mock("tables", MetaTableDao.class).getObjectById("formal-one")).thenReturn(one);
        Mockito.when(mock("tables", MetaTableDao.class).getObjectById("formal-two")).thenReturn(two);
        MetaColumn column = new MetaColumn(); column.setTableId("formal-one"); column.setColumnName("id");
        Mockito.when(mock("columns", MetaColumnDao.class).listObjectsByProperties(Map.of("tableId", "formal-one"))).thenReturn(List.of(column));
        MetaRelation declared = new MetaRelation(); declared.setRelationId("declared-relation"); declared.setParentTableId("formal-one"); declared.setChildTableId("formal-two");
        Mockito.when(mock("relations", MetaRelationDao.class).getObjectById("declared-relation")).thenReturn(declared);
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertTrue(has(loaded, "table", "DRAFT", "tableId", "draft-one"));
        Assertions.assertTrue(has(loaded, "table", "FORMAL_BASELINE", "tableId", "formal-one"));
        Assertions.assertTrue(has(loaded, "relation", "FORMAL_BASELINE", "relationId", "declared-relation"));
        Assertions.assertEquals(1, loaded.definitions().stream().filter(value -> "table".equals(value.kind()) && "formal-one".equals(value.sourceKey().getString("tableId"))).findFirst().orElseThrow().body().getJSONArray("columns").size());
        Assertions.assertFalse(loaded.definitions().stream().anyMatch(value -> "draft-one".equals(value.sourceKey().getString("tableId")) && "FORMAL_BASELINE".equals(value.state())));
        Mockito.verify(mock("relations", MetaRelationDao.class), Mockito.never()).listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class));
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void allocatedServiceSnapshotExcludesCredentialsAndCrossTenantResourceIsBlocked() {
        ApplicationInfo app = application(); bindService("tenant");
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        JSONObject service = loaded.definitions().stream().filter(value -> "service".equals(value.kind())).findFirst().orElseThrow().body();
        Assertions.assertFalse(service.containsKey("serviceUrl")); Assertions.assertFalse(service.containsKey("username"));
        Assertions.assertFalse(service.containsKey("password")); Assertions.assertFalse(service.containsKey("extProps"));
        Assertions.assertFalse(loaded.toString().contains("credential-marker"));
        bindService("other-tenant");
        LoadedProject denied = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertFalse(denied.definitions().stream().anyMatch(value -> "service".equals(value.kind())));
        Assertions.assertTrue(denied.diagnostics().stream().anyMatch(value -> "snapshot.resource_unauthorized".equals(((JSONObject) value).getString("code"))));
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void publishedWorkflowVersionsAreCapturedWithoutRunnableStateOrFirstNodeChecks() {
        ApplicationInfo app = application();
        FlowInfo draft = workflow(0, "A"); FlowInfo valid = workflow(1, "B"); FlowInfo invalid = workflow(2, "D"); invalid.setFirstNodeId("missing");
        FlowInfoDao dao = mock("flows", FlowInfoDao.class);
        Mockito.when(dao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft, valid, invalid));
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 0)).thenReturn(draft);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 1)).thenReturn(valid);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 2)).thenReturn(invalid);
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertTrue(has(loaded, "flow", "DRAFT", "flowCode", "flow"));
        Assertions.assertTrue(loaded.definitions().stream().anyMatch(value -> "flow".equals(value.kind()) && "PUBLISHED".equals(value.state()) && "1".equals(value.version())));
        Assertions.assertTrue(loaded.definitions().stream().anyMatch(value -> "flow".equals(value.kind()) && "PUBLISHED".equals(value.state()) && "2".equals(value.version())));
        Assertions.assertFalse(loaded.diagnostics().stream().anyMatch(value -> "snapshot.flow_not_runnable".equals(((JSONObject) value).getString("code"))));
        List<SnapshotDefinition> release = ProjectSnapshotManagerImpl.defaultDefinitions(
                loaded.definitions().stream().filter(value -> "flow".equals(value.kind())).toList(), ProjectSnapshotRequest.SnapshotType.RELEASE);
        Assertions.assertEquals(List.of("2"), release.stream().map(SnapshotDefinition::version).toList());
        Assertions.assertEquals("D", release.get(0).body().getString("flowState"));
        Assertions.assertEquals("missing", release.get(0).body().getString("firstNodeId"));
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void currentPublishedWorkflowIsReadableWithoutRuntimeReadinessChecks() {
        FlowInfo published = workflow(2, "D"); published.setTopUnit("tenant"); published.setFirstNodeId("missing");
        FlowInfoDao dao = mock("flows", FlowInfoDao.class);
        Mockito.when(dao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(published));
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 2)).thenReturn(published);
        SnapshotDefinition definition = loader.loadObject(application(), "flow", "flow");
        Assertions.assertEquals("PUBLISHED", definition.state()); Assertions.assertEquals("2", definition.version());
        Assertions.assertEquals("D", definition.body().getString("flowState"));
        Assertions.assertEquals("missing", definition.body().getString("firstNodeId"));
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void tableDesignDiscoverySkipsUnknownBusinessShapesAndKeepsStaticReferencesAndOriginalBody() {
        ApplicationDocument er = new ApplicationDocument(); er.setDocId("er"); er.setApplicationId("app");
        er.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        er.setDocContent(JSONObject.of("format", "unified", "tables", JSONArray.of(false,
                JSONObject.of("sources", "opaque"), JSONObject.of("sources", JSONObject.of("draft", 42, "metadata", new JSONArray())),
                JSONObject.of("sources", JSONObject.of("draft", JSONObject.of("id", "draft-one"), "metadata", JSONObject.of("id", "formal-one")))),
                "graph", JSONObject.of("relations", JSONArray.of(7,
                        JSONObject.of("metadataRelationId", JSONObject.of("__type__", "variable", "value", "edge")),
                        JSONObject.of("metadataRelationId", "declared-relation")))).toJSONString());
        ApplicationDocument unknown = new ApplicationDocument(); unknown.setDocId("unknown"); unknown.setApplicationId("app");
        unknown.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        unknown.setDocContent(JSONObject.of("format", "unified", "tables", JSONObject.of("unexpected", true), "graph", "opaque").toJSONString());
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null)).thenReturn(List.of(er, unknown));
        bindService("tenant");
        TableStruct draft = new TableStruct(); draft.setTableId("draft-one"); draft.setServiceId("service");
        draft.setMetadataJson(JSONObject.of("columns", "opaque"));
        Mockito.when(mock("tableDrafts", TableStructDao.class).getObjectById("draft-one")).thenReturn(draft);
        Mockito.when(mock("tables", MetaTableDao.class).getObjectById("formal-one")).thenReturn(table("formal-one"));
        MetaRelation relation = new MetaRelation(); relation.setRelationId("declared-relation"); relation.setParentTableId("formal-one"); relation.setChildTableId("formal-one");
        Mockito.when(mock("relations", MetaRelationDao.class).getObjectById("declared-relation")).thenReturn(relation);
        LoadedProject loaded = loader.load(application(), ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertTrue(has(loaded, "table", "DRAFT", "tableId", "draft-one"));
        Assertions.assertTrue(has(loaded, "table", "FORMAL_BASELINE", "tableId", "formal-one"));
        Assertions.assertTrue(has(loaded, "relation", "FORMAL_BASELINE", "relationId", "declared-relation"));
        for (ApplicationDocument document : List.of(er, unknown)) {
            SnapshotDefinition captured = loaded.definitions().stream().filter(value -> document.getDocId().equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow();
            Assertions.assertEquals(document.getDocContent(), captured.body().getString("docContent"));
        }
        Mockito.verify(mock("tableDrafts", TableStructDao.class)).getObjectById("draft-one");
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void developmentCaptureCopiesEveryApplicationSetupValueWithoutBusinessValidation() {
        ApplicationInfo app = application();
        app.setAppSetUp(JSONObject.of("loginPage", JSONObject.of("source", "builtin", "id", "login-default"), "logLevel", "3", "i18n", "zh_CN", "pageCode", "entry-page",
                "im", JSONObject.of("groupId", "runtime-group"), "mobile", JSONObject.of("token", "credential-marker"), "optAgent", JSONObject.of("userCode", "runtime-user")));
        JSONObject setup = ProjectSnapshotDatabaseLoader.applicationSetup(app);
        Assertions.assertEquals(app.getAppSetUp(), setup);
        Assertions.assertEquals("zh_CN", setup.get("i18n"));
        Assertions.assertEquals("credential-marker", setup.getJSONObject("mobile").getString("token"));
        setup.getJSONObject("optAgent").put("userCode", "changed-copy");
        Assertions.assertEquals("runtime-user", app.getAppSetUp().getJSONObject("optAgent").getString("userCode"));
    }

    @Test
    void snapshotKeepsLocaleAndLegacyBooleanValuesAndDistinguishesNullFromEmptySettings() {
        for (String locale : new String[]{"zh_CN", "zh_TW", "en_US"}) {
            ApplicationInfo app = application(); app.setAppSetUp(JSONObject.of("i18n", locale));
            Assertions.assertEquals(locale, ProjectSnapshotDatabaseLoader.applicationSetup(app).get("i18n"));
        }
        ApplicationInfo app = application(); app.setAppSetUp(JSONObject.of("i18n", true));
        Assertions.assertEquals(true, ProjectSnapshotDatabaseLoader.applicationSetup(app).get("i18n"));
        app.setAppSetUp(new JSONObject()); Assertions.assertEquals(new JSONObject(), ProjectSnapshotDatabaseLoader.applicationSetup(app));
        app.setAppSetUp(null); Assertions.assertNull(ProjectSnapshotDatabaseLoader.applicationSetup(app));
    }

    @Test
    void nativeStringsAuditAndPublicationEvidenceRemainWhileSchedulingRuntimeReceiptsAreExcluded() {
        ApplicationInfo app = application();
        String originalWorkspace = "{\r\n \"fileTree\": {\"version\":1,\"nodes\":[],\"tombstones\":[]},\"workspaceSync\":{\"revision\":7}\r\n}";
        ApplicationDocument workspace = new ApplicationDocument(); workspace.setDocId("workspace"); workspace.setApplicationId("app");
        workspace.setDocType(ApplicationDocument.DOC_TYPE_WORKSPACE); workspace.setDocContent(originalWorkspace); workspace.setCreator("source-author");
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null)).thenReturn(List.of(workspace));
        PageDraft page = new PageDraft(); page.setPageId("page"); page.setApplicationId("app");
        JSONObject originalPage = JSONObject.of("body", JSONObject.of("componentName", "div", "text", "原生字符串"));
        page.setPageDefinition(originalPage); page.setPublishTime(new Date(1700000000123L));
        Mockito.when(mock("pageDrafts", PageDraftDao.class).listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(page));
        OptApiInfo api = new OptApiInfo(); api.setOptApiId("api"); api.setApplicationId("app"); api.setCreator("source-author");
        api.setTaskCron("0 0 * * * ?"); api.setPublishTime(new Date(1700000000123L));
        api.setDataOptDescJson(JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "start", "type", "start", "callParams", new JSONObject())), "edges", new JSONArray()));
        api.setLastRunTime(new Date(1700000000223L)); api.setNextRunTime(new Date(1700000000323L));
        Mockito.when(mock("apis", OptApiInfoDao.class).listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(api));
        FlowInfo flow = workflow(1, "B"); flow.setFlowPublishTime(new Date(1700000000123L));
        FlowInfoDao flowDao = mock("flows", FlowInfoDao.class);
        Mockito.when(flowDao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(flow));
        Mockito.when(flowDao.getFlowDefineWithReferencesById("flow", 1)).thenReturn(flow);
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertEquals(originalWorkspace, loaded.definitions().stream().filter(value -> "workspace".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body().getString("docContent"));
        SnapshotDefinition nativePage = loaded.definitions().stream().filter(value -> "page".equals(value.kind())).findFirst().orElseThrow();
        Assertions.assertEquals(originalPage, nativePage.body().get("pageDefinition")); Assertions.assertNotNull(nativePage.body().get("publishTime"));
        SnapshotDefinition nativeApi = loaded.definitions().stream().filter(value -> "api".equals(value.kind())).findFirst().orElseThrow();
        Assertions.assertEquals("source-author", nativeApi.body().getString("creator")); Assertions.assertNotNull(nativeApi.body().get("publishTime")); Assertions.assertEquals(api.getTaskCron(), nativeApi.body().getString("taskCron"));
        SnapshotDefinition nativeFlow = loaded.definitions().stream().filter(value -> "flow".equals(value.kind())).findFirst().orElseThrow();
        Assertions.assertNotNull(nativeFlow.body().get("flowPublishTime"));
        for (SnapshotDefinition definition : List.of(nativeApi, nativeFlow)) {
            Assertions.assertFalse(definition.body().containsKey("lastRunTime")); Assertions.assertFalse(definition.body().containsKey("nextRunTime"));
        }
        Assertions.assertEquals(2, loaded.diagnostics().stream().filter(value -> "snapshot.scheduling_runtime_receipt_excluded".equals(((JSONObject) value).getString("code")) && "INFO".equals(((JSONObject) value).getString("severity"))).count());
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void directWorkflowRoleLoadsOnlyExplicitAuthorizedTenantRoleWithoutPermissionOrMemberExpansion() {
        ApplicationInfo app = application(); FlowInfo draft = workflow(0, "A");
        draft.getNodeList().get(0).setRoleType("RO"); draft.getNodeList().get(0).setRoleCode("tenant-reviewer");
        FlowInfoDao flowDao = mock("flows", FlowInfoDao.class);
        Mockito.when(flowDao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft));
        Mockito.when(flowDao.getFlowDefineWithReferencesById("flow", 0)).thenReturn(draft);
        RoleInfo tenantRole = new RoleInfo(); tenantRole.setRoleCode("tenant-reviewer"); tenantRole.setRoleType("D"); tenantRole.setTopUnit("tenant");
        RoleInfoDao roleDao = mock("roles", RoleInfoDao.class);
        Mockito.when(roleDao.getObjectById("tenant-reviewer")).thenReturn(tenantRole);
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        SnapshotDefinition role = loaded.definitions().stream().filter(value -> "role".equals(value.kind()) && "tenant-reviewer".equals(value.sourceKey().getString("roleCode"))).findFirst().orElseThrow();
        Assertions.assertEquals("TENANT", role.scope());
        Assertions.assertEquals(1, loaded.definitions().stream().filter(value -> "role".equals(value.kind())).count());
        Mockito.verify(roleDao).getObjectById("tenant-reviewer");
        Mockito.verify(roleDao, Mockito.never()).listObjectsByProperties(Mockito.anyMap());
        tenantRole.setTopUnit("other-tenant");
        LoadedProject denied = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertFalse(denied.definitions().stream().anyMatch(value -> "role".equals(value.kind())));
        Assertions.assertTrue(denied.diagnostics().stream().anyMatch(value -> "snapshot.external_role_invalid".equals(((JSONObject) value).getString("code"))));
        assertNoWritesOrRuntimeDaos();
    }

    @Test
    void derivedTestStatisticsCacheIsExplicitlyExcludedWhileTestDesignDocumentAndLogoReferenceRemain() {
        ApplicationInfo app = application(); app.setLogoFileId("logo-reference");
        ApplicationDocument statistics = new ApplicationDocument(); statistics.setDocId("statistics"); statistics.setApplicationId("app"); statistics.setDocType(ApplicationDocument.DOC_TYPE_TEST_STATS);
        statistics.setDocContent("{\"statsByTargetId\":{\"page-a\":{\"passed\":4}}}");
        ApplicationDocument design = new ApplicationDocument(); design.setDocId("test-design"); design.setApplicationId("app"); design.setDocType(ApplicationDocument.DOC_TYPE_REQUIREMENT); design.setDocName("测试设计"); design.setDocContent("passed 和 failed 是本测试设计的断言文字。");
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null)).thenReturn(List.of(statistics, design));
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertFalse(loaded.definitions().stream().anyMatch(value -> "statistics".equals(value.sourceKey().getString("docId"))));
        Assertions.assertEquals(design.getDocContent(), loaded.definitions().stream().filter(value -> "test-design".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body().getString("docContent"));
        Assertions.assertTrue(loaded.diagnostics().stream().anyMatch(value -> "snapshot.test_stats_cache_excluded".equals(((JSONObject) value).getString("code")) && "INFO".equals(((JSONObject) value).getString("severity"))));
        Assertions.assertEquals("logo-reference", loaded.definitions().stream().filter(value -> "application".equals(value.kind())).findFirst().orElseThrow().body().getString("logoFileId"));
        assertNoWritesOrRuntimeDaos();
    }

    private void bindService(String topUnit) {
        ApplicationResources binding = new ApplicationResources(); binding.setApplicationId("app"); binding.setResourceId("service"); binding.setResourceType("1");
        Mockito.when(mock("bindings", ApplicationResourcesDao.class).listObjectsByProperties(Map.of("applicationId", "app"))).thenReturn(List.of(binding));
        DataService service = new DataService(); service.setServiceId("service"); service.setTopUnit(topUnit); service.setServiceType("W");
        service.setServiceUrl("https://example.invalid/?token=credential-marker"); service.setUsername("credential-marker"); service.setPassword("credential-marker"); service.setExtProps(JSONObject.of("token", "credential-marker"));
        Mockito.when(mock("services", DataServiceDao.class).getObjectById("service")).thenReturn(service);
    }
    private void assertNoWritesOrRuntimeDaos() {
        for (Object mock : mocks.values()) for (var invocation : Mockito.mockingDetails(mock).getInvocations())
            Assertions.assertTrue(invocation.getMethod().getName().startsWith("get") || invocation.getMethod().getName().startsWith("list"), invocation.toString());
        for (Field field : ProjectSnapshotDatabaseLoader.class.getDeclaredFields())
            Assertions.assertFalse(field.getType().getSimpleName().matches(".*(UserInfo|UserRole|FlowInstance|NodeInstance|FileInfo|ImMessage)Dao"));
    }
    private <T> T mock(String name, Class<T> type) { return type.cast(mocks.get(name)); }
    private static ApplicationInfo application() { ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); app.setAppName("OA"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setProjectRevision(3L); return app; }
    private static MetaTable table(String id) { MetaTable table = new MetaTable(); table.setTableId(id); table.setServiceId("service"); return table; }
    private static FlowInfo workflow(int version, String state) { FlowInfo flow = new FlowInfo(); flow.setFlowCode("flow"); flow.setFlowVersion(version); flow.setApplicationId("app"); flow.setModuleId("business"); flow.setFlowState(state); flow.setFirstNodeId("start"); flow.setFlowJsonDesc(JSONObject.of("nodeList", new JSONArray(), "transList", new JSONArray())); NodeInfo start = new NodeInfo(); start.setNodeId("start"); flow.setNodeList(List.of(start)); flow.setTransList(List.of()); return flow; }
    private static boolean has(LoadedProject loaded, String kind, String state, String field, String value) { return loaded.definitions().stream().anyMatch(definition -> kind.equals(definition.kind()) && state.equals(definition.state()) && value.equals(definition.sourceKey().getString(field))); }
}
