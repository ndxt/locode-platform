package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.lang.reflect.Field;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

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
    void onlyReleaseReadsFormalOntologyAndItsMatchingDependencyIndex() {
        JSONObject definition = JSONObject.of("ontologyId", "semantic-name", "objects", JSONArray.of(
                JSONObject.of("id", "业务对象", "description", "text".repeat(1000), "optional", null)),
                "source", "line one\r\nline two", "extension", JSONObject.of("enabled", false));
        OntologyDefine published = new OntologyDefine();
        published.setOntologyId("stored-id"); published.setApplicationId("app"); published.setModuleId("app_common");
        published.setVersion(1); published.setPublishState(OntologyDefine.PUBLISH_STATE_PUBLISHED);
        published.setDefinitionJson(definition);
        Mockito.when(mock("ontologies", OntologyDefineDao.class).listObjectsByProperties(Map.of("applicationId", "app")))
                .thenReturn(List.of(published));
        OntologyDependency dependency = new OntologyDependency();
        dependency.setOntologyId("stored-id"); dependency.setVersion(1); dependency.setFromType("object");
        dependency.setFromId("业务对象"); dependency.setToType("table"); dependency.setToId("table-id");
        dependency.setDependencyKind("source"); dependency.setRequiredVersion("table-version"); dependency.setVerificationState("declared");
        Mockito.when(mock("ontologyDependencies", OntologyDependencyDao.class).listObjectsByProperties(Map.of("ontologyId", "stored-id", "version", 1)))
                .thenReturn(List.of(dependency));
        ApplicationDocument draft = new ApplicationDocument(); draft.setDocId("draft-id"); draft.setApplicationId("app");
        draft.setModuleId("app_common"); draft.setDocType(ApplicationDocument.DOC_TYPE_ONTOLOGY); draft.setDocContent("{\"incomplete\":true}");
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null)).thenReturn(List.of(draft));
        for (ProjectSnapshotRequest.SnapshotType type : List.of(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SnapshotType.CURRENT)) {
            LoadedProject loaded = loader.load(application(), type);
            Assertions.assertTrue(loaded.definitions().stream().noneMatch(value -> "ontology".equals(value.kind())));
            SnapshotDefinition stored = loaded.definitions().stream().filter(value -> "document".equals(value.kind())).findFirst().orElseThrow();
            Assertions.assertEquals("0", stored.version()); Assertions.assertEquals("CURRENT", stored.state());
            Assertions.assertEquals(draft.getDocContent(), stored.body().getString("docContent"));
            Mockito.verifyNoInteractions(mock("ontologies", OntologyDefineDao.class), mock("ontologyDependencies", OntologyDependencyDao.class));
        }
        {
            JSONObject body = loader.load(application(), ProjectSnapshotRequest.SnapshotType.RELEASE).definitions().stream()
                    .filter(value -> "ontology".equals(value.kind())).findFirst().orElseThrow().body();
            Assertions.assertInstanceOf(JSONObject.class, body.get("definitionJson"));
            Assertions.assertEquals(definition, body.get("definitionJson"));
            JSONObject evidence = body.getJSONArray("dependencyEvidence").getJSONObject(0);
            Assertions.assertEquals("stored-id", evidence.getString("ontologyId"));
            Assertions.assertEquals(1, evidence.getIntValue("version"));
            Assertions.assertEquals("table-id", evidence.getString("toId"));
            Assertions.assertEquals("table-version", evidence.getString("requiredVersion"));
            Assertions.assertEquals("declared", evidence.getString("verificationState"));
            Assertions.assertTrue(body.getJSONObject("definitionJson").getJSONArray("objects")
                    .getJSONObject(0).containsKey("optional"));
        }
        Mockito.verify(mock("ontologyDependencies", OntologyDependencyDao.class))
                .listObjectsByProperties(Map.of("ontologyId", "stored-id", "version", 1));
    }

    @Test
    void projectErWithoutWorkspaceNodeCapturesDraftMetadataColumnsAndOnlyExplicitRelation() {
        ApplicationInfo app = application();
        ApplicationDocument er = new ApplicationDocument(); er.setDocId("er"); er.setApplicationId("app");
        er.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); er.setDocName("ER");
        er.setDocContent(JSONObject.of("format", "unified", "tables", JSONArray.of(
                JSONObject.of("id", "local-one", "resourceId", "service", "sources", JSONObject.of("draft", JSONObject.of("id", "draft-one"), "metadata", JSONObject.of("id", "formal-one"))),
                JSONObject.of("id", "local-two", "resourceId", "service", "sources", JSONObject.of("metadata", JSONObject.of("id", "formal-two")))),
                "graph", JSONObject.of("relations", JSONArray.of(JSONObject.of("id", "local-edge", "source", "local-one", "target", "local-two", "data", JSONObject.of("metadataRelationId", "declared-relation"))))).toJSONString());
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
        Mockito.clearInvocations(mock("tableDrafts", TableStructDao.class));
        LoadedProject exchange = loader.load(app, ProjectSnapshotRequest.SnapshotType.CURRENT);
        Assertions.assertFalse(has(exchange, "table", "DRAFT", "tableId", "draft-one"));
        Mockito.verifyNoInteractions(mock("tableDrafts", TableStructDao.class));
        JSONObject projected = JSONObject.parseObject(exchange.definitions().stream().filter(value -> "er".equals(value.sourceKey().getString("docId")))
                .findFirst().orElseThrow().body().getString("docContent"));
        Assertions.assertEquals("unified", projected.getString("format"));
        Assertions.assertTrue(projected.getJSONArray("tables").stream().map(value -> ((JSONObject) value).getJSONObject("sources"))
                .allMatch(value -> value.size() == 1 && value.containsKey("metadata")));
        Assertions.assertEquals(er.getDocContent(), loaded.definitions().stream().filter(value -> "er".equals(value.sourceKey().getString("docId")))
                .findFirst().orElseThrow().body().getString("docContent"));
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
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
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
    }

    @Test
    void commonModuleDiagnosticsDistinguishMissingFromAmbiguousAndExposeEveryModuleId() {
        ModuleInfo common = module("app_common", "C");
        JSONArray diagnostics = new JSONArray();
        ProjectSnapshotDatabaseLoader.diagnoseCommonModules(diagnostics, "app", List.of(common));
        Assertions.assertTrue(diagnostics.isEmpty());

        ProjectSnapshotDatabaseLoader.diagnoseCommonModules(diagnostics, "app", List.of());
        JSONObject missing = diagnostics.stream().map(value -> (JSONObject) value)
                .filter(value -> "snapshot.common_module_missing".equals(value.getString("code"))).findFirst().orElseThrow();
        assertIdentity(missing, "application", JSONObject.of("applicationId", "app"),
                "module", JSONObject.of("moduleId", ModuleInfo.commonModuleId("app")));

        diagnostics.clear();
        ProjectSnapshotDatabaseLoader.diagnoseCommonModules(diagnostics, "app", List.of(
                common, module("common-one", "C"), module("common-two", "C"), module("common-three", "C")));
        JSONObject ambiguous = diagnostics.stream().map(value -> (JSONObject) value)
                .filter(value -> "snapshot.common_module_ambiguous".equals(value.getString("code"))).findFirst().orElseThrow();
        Assertions.assertEquals(List.of("app_common", "common-one", "common-three", "common-two"),
                ambiguous.getJSONObject("subject").getJSONObject("key").getJSONArray("moduleIds").toJavaList(String.class));
        Assertions.assertFalse(ambiguous.containsKey("sourceId"));
    }

    @Test
    void missingAllocatedResourcesExposeTheirConcreteKindsAndNativeIds() {
        ApplicationInfo app = application();
        List<ApplicationResources> rows = List.of(binding("service", "1"), binding("catalog", "2"),
                binding("rule", "3"), binding("formula", "4"));
        Mockito.when(mock("bindings", ApplicationResourcesDao.class)
                .listObjectsByProperties(Map.of("applicationId", "app"))).thenReturn(rows);
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Map<String, String> fields = Map.of("service", "serviceId", "catalog", "catalogCode",
                "rule", "ruleId", "formula", "formulaCode");
        List<JSONObject> diagnostics = loaded.diagnostics().stream().map(value -> (JSONObject) value)
                .filter(value -> "snapshot.resource_missing".equals(value.getString("code"))).toList();
        Assertions.assertEquals(4, diagnostics.size());
        for (JSONObject diagnostic : diagnostics) {
            JSONObject subject = diagnostic.getJSONObject("subject");
            String kind = subject.getString("kind");
            assertIdentity(diagnostic, "resource-binding",
                    JSONObject.of("applicationId", "app", "resourceId", kind), kind,
                    JSONObject.of(fields.get(kind), kind));
            Assertions.assertFalse(diagnostic.containsKey("sourceId"));
        }
    }

    @Test
    void documentDiagnosticsExposeDocumentTypeAndId() {
        ApplicationDocument workspace = new ApplicationDocument();
        workspace.setDocId("workspace-doc"); workspace.setApplicationId("app");
        workspace.setDocType(ApplicationDocument.DOC_TYPE_WORKSPACE); workspace.setDocContent("not-json");
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null))
                .thenReturn(List.of(workspace));
        LoadedProject loaded = loader.load(application(), ProjectSnapshotRequest.SnapshotType.DRAFT);
        for (String code : List.of("snapshot.document_invalid", "snapshot.workspace_invalid")) {
            JSONObject diagnostic = diagnostic(loaded, code);
            assertIdentity(diagnostic, "document", JSONObject.of("docId", "workspace-doc"),
                    "document", JSONObject.of("docType", ApplicationDocument.DOC_TYPE_WORKSPACE, "docId", "workspace-doc"));
        }
    }

    @Test
    void sourceLoadsOnlySelectedWorkflowBodyWithoutRunnableStateOrFirstNodeChecks() {
        ApplicationInfo app = application();
        FlowInfo draft = workflow(0, "A"); FlowInfo valid = workflow(1, "B"); FlowInfo invalid = workflow(2, "D"); invalid.setFirstNodeId("missing");
        FlowInfoDao dao = mock("flows", FlowInfoDao.class);
        Mockito.when(dao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft, valid, invalid));
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 0)).thenReturn(draft);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 1)).thenReturn(valid);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 2)).thenReturn(invalid);
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertTrue(has(loaded, "flow", "DRAFT", "flowCode", "flow"));
        Mockito.verify(dao, Mockito.never()).getFlowDefineWithReferencesById("flow", 1);
        Mockito.verify(dao, Mockito.never()).getFlowDefineWithReferencesById("flow", 2);
        Assertions.assertFalse(loaded.diagnostics().stream().anyMatch(value -> "snapshot.flow_not_runnable".equals(((JSONObject) value).getString("code"))));
        loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.RELEASE);
        List<SnapshotDefinition> release = ProjectSnapshotManagerImpl.defaultDefinitions(
                loaded.definitions().stream().filter(value -> "flow".equals(value.kind())).toList(), ProjectSnapshotRequest.SnapshotType.RELEASE);
        Assertions.assertEquals(List.of("2"), release.stream().map(SnapshotDefinition::version).toList());
        Assertions.assertEquals("D", release.get(0).body().getString("flowState"));
        Assertions.assertEquals("missing", release.get(0).body().getString("firstNodeId"));
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
    }

    @Test
    void singleGitObjectRequiresDraftAndNeverFallsBackToPublishedPageApiOrFlow() {
        FlowInfo published = workflow(2, "D"); published.setTopUnit("tenant"); published.setFirstNodeId("missing");
        FlowInfoDao dao = mock("flows", FlowInfoDao.class);
        Mockito.when(dao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(published));
        for (String kind : List.of("page", "api", "flow"))
            Assertions.assertThrows(ObjectException.class, () -> loader.loadObject(application(), kind, kind));
        Mockito.verifyNoInteractions(mock("pages", net.locode.platform.page.dao.PageDefineDao.class), mock("apis", OptApiInfoDao.class));
        Mockito.verify(dao, Mockito.never()).getFlowDefineWithReferencesById(Mockito.anyString(), Mockito.anyInt());
        FlowInfo draft = workflow(0, "D"); draft.setTopUnit("tenant"); draft.setFirstNodeId("missing");
        Mockito.when(dao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft));
        Mockito.when(dao.getFlowDefineWithReferencesById("flow", 0)).thenReturn(draft);
        SnapshotDefinition definition = loader.loadObject(application(), "flow", "flow");
        Assertions.assertEquals("DRAFT", definition.state()); Assertions.assertEquals("0", definition.version());
        Assertions.assertEquals("missing", definition.body().getString("firstNodeId"));
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
    }

    @Test
    void dependencyDiscoveryNeverFollowsAnExactVersionIntoAnotherSourceDefinition() {
        FlowInfo draft = workflow(0, "A"), historical = workflow(1, "B"), published = workflow(2, "B");
        FlowInfoDao flowDao = mock("flows", FlowInfoDao.class);
        Mockito.when(flowDao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft, historical, published));
        for (FlowInfo flow : List.of(draft, historical, published)) {
            flow.getNodeList().get(0).setRoleType("RO"); flow.getNodeList().get(0).setRoleCode("role-version-" + flow.getFlowVersion());
            Mockito.when(flowDao.getFlowDefineWithReferencesById("flow", flow.getFlowVersion())).thenReturn(flow);
        }
        OptApiDraft api = new OptApiDraft(); api.setOptApiId("create-flow"); api.setApplicationId("app");
        api.setDataOptDescJson(JSONObject.of("nodes", JSONArray.of(JSONObject.of("type", "createFlow", "callParams",
                JSONObject.of("flowCode", "flow", "optParams", JSONObject.of("flowVersion", 1))))));
        Mockito.when(mock("apiDrafts", OptApiDraftDao.class).listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(api));
        RoleInfoDao roleDao = mock("roles", RoleInfoDao.class);
        loader.load(application(), ProjectSnapshotRequest.SnapshotType.CURRENT);
        Mockito.verify(roleDao).getObjectById("role-version-0");
        Mockito.verify(roleDao, Mockito.never()).getObjectById("role-version-1");
        Mockito.verify(roleDao, Mockito.never()).getObjectById("role-version-2");
        Mockito.clearInvocations(roleDao);
        loader.load(application(), ProjectSnapshotRequest.SnapshotType.RELEASE);
        Mockito.verify(roleDao).getObjectById("role-version-2");
        Mockito.verify(roleDao, Mockito.never()).getObjectById("role-version-0");
        Mockito.verify(roleDao, Mockito.never()).getObjectById("role-version-1");
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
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
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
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
        OptApiDraft api = new OptApiDraft(); api.setOptApiId("api"); api.setApplicationId("app"); api.setCreator("source-author");
        api.setTaskCron("0 0 * * * ?"); api.setPublishTime(new Date(1700000000123L));
        api.setDataOptDescJson(JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "start", "type", "start", "callParams", new JSONObject())), "edges", new JSONArray()));
        api.setLastRunTime(new Date(1700000000223L)); api.setNextRunTime(new Date(1700000000323L));
        Mockito.when(mock("apiDrafts", OptApiDraftDao.class).listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(api));
        FlowInfo flow = workflow(0, "B"); flow.setFlowPublishTime(new Date(1700000000123L));
        FlowInfoDao flowDao = mock("flows", FlowInfoDao.class);
        Mockito.when(flowDao.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(flow));
        Mockito.when(flowDao.getFlowDefineWithReferencesById("flow", 0)).thenReturn(flow);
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
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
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
        Assertions.assertFalse(denied.diagnostics().stream().anyMatch(value -> "snapshot.external_role_invalid".equals(((JSONObject) value).getString("code"))));
        Assertions.assertEquals("tenant-reviewer", denied.definitions().stream().filter(value -> "flow".equals(value.kind()))
                .findFirst().orElseThrow().body().getJSONArray("nodeList").getJSONObject(0).getString("roleCode"));
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
    }

    @Test
    void ordinaryDocumentsAndLogoReferenceRemain() {
        ApplicationInfo app = application(); app.setLogoFileId("logo-reference");
        ApplicationDocument design = new ApplicationDocument(); design.setDocId("test-design"); design.setApplicationId("app"); design.setDocType(ApplicationDocument.DOC_TYPE_REQUIREMENT); design.setDocName("测试设计"); design.setDocContent("passed 和 failed 是本测试设计的断言文字。");
        Mockito.when(mock("documents", ApplicationDocumentDao.class).listDocumentsWithContent("app", null)).thenReturn(List.of(design));
        LoadedProject loaded = loader.load(app, ProjectSnapshotRequest.SnapshotType.DRAFT);
        Assertions.assertEquals(design.getDocContent(), loaded.definitions().stream().filter(value -> "test-design".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body().getString("docContent"));
        Assertions.assertEquals("logo-reference", loaded.definitions().stream().filter(value -> "application".equals(value.kind())).findFirst().orElseThrow().body().getString("logoFileId"));
        assertOnlySourceIdentityWritesAndNoRuntimeDaos();
    }

    private void bindService(String topUnit) {
        ApplicationResources binding = new ApplicationResources(); binding.setApplicationId("app"); binding.setResourceId("service"); binding.setResourceType("1");
        Mockito.when(mock("bindings", ApplicationResourcesDao.class).listObjectsByProperties(Map.of("applicationId", "app"))).thenReturn(List.of(binding));
        DataService service = new DataService(); service.setServiceId("service"); service.setTopUnit(topUnit); service.setServiceType("W");
        service.setServiceUrl("https://example.invalid/?token=credential-marker"); service.setUsername("credential-marker"); service.setPassword("credential-marker"); service.setExtProps(JSONObject.of("token", "credential-marker"));
        Mockito.when(mock("services", DataServiceDao.class).getObjectById("service")).thenReturn(service);
    }
    private static ApplicationResources binding(String resourceId, String resourceType) {
        ApplicationResources binding = new ApplicationResources();
        binding.setApplicationId("app"); binding.setResourceId(resourceId); binding.setResourceType(resourceType);
        return binding;
    }
    private static ModuleInfo module(String moduleId, String moduleType) {
        ModuleInfo module = new ModuleInfo();
        module.setModuleId(moduleId); module.setApplicationId("app"); module.setModuleType(moduleType);
        return module;
    }
    private static JSONObject diagnostic(LoadedProject loaded, String code) {
        return loaded.diagnostics().stream().map(value -> (JSONObject) value)
                .filter(value -> code.equals(value.getString("code"))).findFirst().orElseThrow();
    }
    private static void assertIdentity(JSONObject diagnostic, String ownerKind, JSONObject ownerSourceKey,
                                       String subjectKind, JSONObject subjectKey) {
        Assertions.assertEquals(ownerKind, diagnostic.getJSONObject("objectKey").getString("kind"));
        Assertions.assertEquals(ownerSourceKey, diagnostic.getJSONObject("sourceKey"));
        Assertions.assertEquals(subjectKind, diagnostic.getJSONObject("subject").getString("kind"));
        Assertions.assertEquals(subjectKey, diagnostic.getJSONObject("subject").getJSONObject("key"));
        Assertions.assertFalse(diagnostic.containsKey("sourceId"));
    }
    private void assertOnlySourceIdentityWritesAndNoRuntimeDaos() {
        for (Object mock : mocks.values()) for (var invocation : Mockito.mockingDetails(mock).getInvocations())
            Assertions.assertTrue(invocation.getMethod().getName().startsWith("get") || invocation.getMethod().getName().startsWith("list")
                    || invocation.getMethod().getName().equals("updateSourceId"), invocation.toString());
        for (Field field : ProjectSnapshotDatabaseLoader.class.getDeclaredFields())
            Assertions.assertFalse(field.getType().getSimpleName().matches(".*(UserInfo|UserRole|FlowInstance|NodeInstance|FileInfo|ImMessage)Dao"));
    }
    private <T> T mock(String name, Class<T> type) { return type.cast(mocks.get(name)); }
    private static ApplicationInfo application() { ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); app.setAppName("OA"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setProjectRevision(3L); return app; }
    private static MetaTable table(String id) { MetaTable table = new MetaTable(); table.setTableId(id); table.setServiceId("service"); return table; }
    private static FlowInfo workflow(int version, String state) { FlowInfo flow = new FlowInfo(); flow.setFlowCode("flow"); flow.setFlowVersion(version); flow.setApplicationId("app"); flow.setModuleId("business"); flow.setFlowState(state); flow.setFirstNodeId("start"); flow.setFlowJsonDesc(JSONObject.of("nodeList", new JSONArray(), "transList", new JSONArray())); NodeInfo start = new NodeInfo(); start.setNodeId("start"); flow.setNodeList(List.of(start)); flow.setTransList(List.of()); return flow; }
    private static boolean has(LoadedProject loaded, String kind, String state, String field, String value) { return loaded.definitions().stream().anyMatch(definition -> kind.equals(definition.kind()) && state.equals(definition.state()) && value.equals(definition.sourceKey().getString(field))); }
}
