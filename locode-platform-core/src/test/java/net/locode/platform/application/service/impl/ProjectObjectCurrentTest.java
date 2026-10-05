package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.FlowTransition;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Set;

class ProjectObjectCurrentTest {
    private final ProjectGitManagerImpl manager = new ProjectGitManagerImpl();
    private final ProjectSnapshotDatabaseLoader loader = new ProjectSnapshotDatabaseLoader();
    private final PageDraftDao pageDrafts = Mockito.mock(PageDraftDao.class);
    private final PageDefineDao pages = Mockito.mock(PageDefineDao.class);
    private final OptApiDraftDao apiDrafts = Mockito.mock(OptApiDraftDao.class);
    private final OptApiInfoDao apis = Mockito.mock(OptApiInfoDao.class);
    private final FlowInfoDao flows = Mockito.mock(FlowInfoDao.class);
    private final ApplicationDocumentDao documents = Mockito.mock(ApplicationDocumentDao.class);
    private final GitRepoManager git = Mockito.mock(GitRepoManager.class);
    private final ProjectSnapshotManager snapshots = Mockito.mock(ProjectSnapshotManager.class);
    private final ApplicationInfo app = new ApplicationInfo();
    private final UserInfo user = new UserInfo();

    @BeforeEach
    void setup() {
        app.setApplicationId("app"); app.setTopUnit("tenant"); app.setProjectIdentity("A".repeat(22));
        app.setAppStatus("T"); app.setProjectRevision(7L); app.setGeneration(0L); app.setGitConfigRevision(0L);
        app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity())); user.setUserCode("developer");
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(applications.getObjectById("app")).thenReturn(app);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "databaseLoader", loader);
        ReflectionTestUtils.setField(manager, "gitRepoManager", git);
        ReflectionTestUtils.setField(manager, "snapshotManager", snapshots);
        ReflectionTestUtils.setField(loader, "pageDrafts", pageDrafts); ReflectionTestUtils.setField(loader, "pages", pages);
        ReflectionTestUtils.setField(loader, "apiDrafts", apiDrafts); ReflectionTestUtils.setField(loader, "apis", apis);
        ReflectionTestUtils.setField(loader, "flows", flows);
        ReflectionTestUtils.setField(loader, "documents", documents);
    }

    @Test
    void currentPageReadsFullDraftAndFillsProvenanceOnlyInReturnedBody() {
        PageDraft draft = pageDraft();
        Mockito.when(pageDrafts.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft));
        JSONObject current = current("page", "page");
        Assertions.assertEquals("DRAFT", current.getString("state"));
        Assertions.assertInstanceOf(JSONObject.class, current.getJSONObject("body").get("pageDefinition"));
        Assertions.assertEquals(draft.getPageDefinition(), current.getJSONObject("body").getJSONObject("pageDefinition"));
        Assertions.assertEquals("page", current.getJSONObject("body").getString("sourceId"));
        Assertions.assertNull(draft.getSourceId());
        Mockito.verify(pageDrafts).listObjectsBySql(Mockito.eq("select * from F_PAGE_DRAFT where APPLICATION_ID = ? and PAGE_ID = ?"),
                org.mockito.AdditionalMatchers.aryEq(new Object[]{"app", "page"}));
        Mockito.verifyNoInteractions(pages, apiDrafts, apis, flows); assertReadOnly();
    }

    @Test
    void publishedOnlyPageReturnsNativeFormalWithoutCreatingDraft() {
        PageDefine formal = new PageDefine(); formal.setPageId("page"); formal.setApplicationId("app"); formal.setTopUnit("tenant");
        formal.setPageDefinition(JSONObject.of("body", JSONObject.of("text", "formal"))); formal.setSourceId("original-page");
        Mockito.when(pages.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(formal));
        JSONObject current = current("page", "page");
        Assertions.assertEquals("PUBLISHED", current.getString("state")); Assertions.assertTrue(current.getString("version").matches("[0-9a-f]{64}"));
        Assertions.assertInstanceOf(JSONObject.class, current.getJSONObject("body").get("pageDefinition"));
        Assertions.assertEquals(formal.getPageDefinition(), current.getJSONObject("body").getJSONObject("pageDefinition"));
        Assertions.assertEquals("original-page", current.getJSONObject("body").getString("sourceId")); assertReadOnly();
    }

    @Test
    void currentApiKeepsNativeJsonAndExcludesSchedulingReceiptsLikeCollector() {
        OptApiDraft draft = apiDraft(); draft.setLastRunTime(new Date(1000)); draft.setNextRunTime(new Date(2000));
        Mockito.when(apiDrafts.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft));
        JSONObject current = current("api", "api"); JSONObject body = current.getJSONObject("body");
        Assertions.assertEquals("DRAFT", current.getString("state")); Assertions.assertEquals(draft.getDataOptDescJson(), body.getJSONObject("dataOptDescJson"));
        Assertions.assertFalse(body.containsKey("lastRunTime")); Assertions.assertFalse(body.containsKey("nextRunTime"));
        Assertions.assertEquals(new Date(1000), draft.getLastRunTime()); Assertions.assertNull(draft.getSourceId());
        Mockito.verifyNoInteractions(apis, pageDrafts, pages, flows); assertReadOnly();
    }

    @Test
    void publishedOnlyApiReturnsFullFormalInsteadOfDraftGetterOrDocumentationView() {
        OptApiInfo formal = new OptApiInfo(); formal.setOptApiId("api"); formal.copyFrom(apiDraft()); formal.setExtProps(JSONObject.of("opaque", "original JSON"));
        Mockito.when(apis.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(formal));
        JSONObject current = current("api", "api");
        Assertions.assertEquals("PUBLISHED", current.getString("state")); Assertions.assertTrue(current.getString("version").matches("[0-9a-f]{64}"));
        Assertions.assertEquals(formal.getDataOptDescJson(), current.getJSONObject("body").getJSONObject("dataOptDescJson"));
        Assertions.assertEquals(formal.getExtProps(), current.getJSONObject("body").getJSONObject("extProps"));
        Assertions.assertEquals("api", current.getJSONObject("body").getString("sourceId")); assertReadOnly();
    }

    @Test
    void currentWorkflowPrefersDraftAndIncludesNativeNodesAndTransitions() {
        FlowInfo draft = flow(0), formal = flow(2);
        Mockito.when(flows.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(formal, draft));
        Mockito.when(flows.getFlowDefineWithReferencesById("flow", 0)).thenReturn(draft);
        JSONObject current = current("flow", "flow"); JSONObject body = current.getJSONObject("body");
        Assertions.assertEquals("DRAFT", current.getString("state")); Assertions.assertEquals("0", current.getString("version"));
        Assertions.assertEquals(draft.getFlowJsonDesc(), body.getJSONObject("flowJsonDesc"));
        Assertions.assertEquals("start", body.getJSONArray("nodeList").getJSONObject(0).getString("nodeId"));
        Assertions.assertEquals("edge", body.getJSONArray("transList").getJSONObject(0).getString("transId"));
        Assertions.assertNull(draft.getSourceId());
        Mockito.verify(flows, Mockito.never()).getFlowDefineWithReferencesById("flow", 2); assertReadOnly();
    }

    @Test
    void publishedOnlyWorkflowReadsLatestNativeAggregate() {
        FlowInfo first = flow(1), latest = flow(2);
        Mockito.when(flows.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(first, latest));
        Mockito.when(flows.getFlowDefineWithReferencesById("flow", 2)).thenReturn(latest);
        JSONObject current = current("flow", "flow");
        Assertions.assertEquals("PUBLISHED", current.getString("state")); Assertions.assertEquals("2", current.getString("version"));
        Assertions.assertEquals(2, current.getJSONObject("body").getIntValue("flowVersion"));
        Assertions.assertEquals("flow", current.getJSONObject("body").getString("sourceId")); assertReadOnly();
    }

    @Test
    void currentDocumentsReadStableIdentityAndRetainNativeContentForAllEditorTypes() {
        for (String type : new String[]{"plan", "requirement", "tableDesign", "ontology", "document"}) {
            ApplicationDocument document = document(type);
            Mockito.when(documents.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(document));
            JSONObject current = current("document", "doc");
            Assertions.assertEquals("CURRENT", current.getString("state")); Assertions.assertNull(current.get("version"));
            JSONObject body = current.getJSONObject("body");
            Assertions.assertEquals("doc", body.getString("docId")); Assertions.assertEquals(type, body.getString("docType"));
            Assertions.assertEquals(document.getDocContent(), body.getString("docContent"));
            Assertions.assertEquals("module", body.getString("moduleId"));
            Assertions.assertFalse(body.containsKey("sourceId")); Assertions.assertFalse(body.containsKey("topUnit"));
        }
        Mockito.verify(documents, Mockito.times(5)).listObjectsBySql(
                Mockito.eq("select * from F_APPLICATION_DOCUMENT where APPLICATION_ID = ? and DOC_ID = ?"),
                org.mockito.AdditionalMatchers.aryEq(new Object[]{"app", "doc"}));
        Mockito.verifyNoInteractions(pageDrafts, pages, apiDrafts, apis, flows); assertReadOnly();
    }

    @Test
    void deletedForeignMismatchedAndInternalDocumentsCannotExposeNativeContent() {
        ApplicationDocument document = document("plan");
        Mockito.when(documents.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(document));
        document.setDeleted(true); Assertions.assertThrows(ObjectException.class, () -> current("document", "doc"));
        document.setDeleted(false); document.setApplicationId("foreign");
        Assertions.assertThrows(ObjectException.class, () -> current("document", "doc"));
        document.setApplicationId("app"); document.setDocId("another");
        Assertions.assertThrows(ObjectException.class, () -> current("document", "doc"));
        document.setDocId("doc");
        for (String type : new String[]{null, " ", "workspace", "testStats"}) {
            document.setDocType(type); Assertions.assertThrows(ObjectException.class, () -> current("document", "doc"));
        }
        assertReadOnly();
    }

    @Test
    void missingOrInvalidIdentityCannotInventDefinitionOrReachUnrelatedDaos() {
        for (String kind : new String[]{"page", "api", "flow", "document"}) Assertions.assertThrows(ObjectException.class, () -> current(kind, "missing"));
        Mockito.clearInvocations(pageDrafts, pages, apiDrafts, apis, flows, documents);
        for (String kind : new String[]{null, "table", "PAGE"}) Assertions.assertThrows(ObjectException.class, () -> current(kind, "page"));
        for (String id : new String[]{null, "", "x\nkey", "x".repeat(161)}) Assertions.assertThrows(ObjectException.class, () -> current("page", id));
        Mockito.verifyNoInteractions(pageDrafts, pages, apiDrafts, apis, flows, documents); assertReadOnly();
    }

    @Test
    void deletedDraftDoesNotFallBackToFormalAndForeignScopeCannotLeakBody() {
        PageDraft draft = pageDraft(); draft.setDeleted(true);
        Mockito.when(pageDrafts.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft));
        Assertions.assertThrows(ObjectException.class, () -> current("page", "page")); Mockito.verifyNoInteractions(pages);
        draft.setDeleted(false); draft.setApplicationId("foreign"); Assertions.assertThrows(ObjectException.class, () -> current("page", "page"));
        draft.setApplicationId("app"); draft.setTopUnit("foreign"); Assertions.assertThrows(ObjectException.class, () -> current("page", "page"));
        assertReadOnly();
    }

    @Test
    void mismatchedWorkflowAggregateCannotExposeForeignObject() {
        FlowInfo selected = flow(0), foreign = flow(0); foreign.setApplicationId("foreign");
        Mockito.when(flows.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(selected));
        Mockito.when(flows.getFlowDefineWithReferencesById("flow", 0)).thenReturn(foreign);
        Assertions.assertThrows(ObjectException.class, () -> current("flow", "flow")); assertReadOnly();
    }

    @Test
    void currentReadRequiresProjectPermissionBeforeAnyNativeDao() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "developer"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "permission denied"));
            Assertions.assertThrows(ObjectException.class, () -> manager.objectCurrent("app", "page", "page", user));
            Assertions.assertThrows(ObjectException.class, () -> manager.objectCurrent("app", "document", "doc", user));
            Mockito.verifyNoInteractions(pageDrafts, pages, apiDrafts, apis, flows, documents); assertReadOnly();
        }
    }

    @Test
    void currentObjectUsesReadOnlyTransactionAndDoesNotChangeProjectCounters() throws Exception {
        Transactional transaction = ProjectGitManagerImpl.class.getMethod("objectCurrent", String.class, String.class, String.class, UserInfo.class)
                .getAnnotation(Transactional.class);
        Assertions.assertTrue(transaction.readOnly());
        PageDraft draft = pageDraft(); Mockito.when(pageDrafts.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(draft));
        current("page", "page"); Assertions.assertEquals(7L, app.getProjectRevision()); Assertions.assertEquals(0L, app.getGeneration()); assertReadOnly();
    }

    private JSONObject current(String kind, String id) {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) { return manager.objectCurrent("app", kind, id, user); }
    }

    private void assertReadOnly() {
        Mockito.verifyNoInteractions(git, snapshots);
        for (Object dao : List.of(pageDrafts, pages, apiDrafts, apis, flows, documents))
            for (var call : Mockito.mockingDetails(dao).getInvocations())
                Assertions.assertTrue(Set.of("listObjectsBySql", "getFlowDefineWithReferencesById").contains(call.getMethod().getName()),
                        "unexpected DAO call: " + call.getMethod().getName());
    }

    private static PageDraft pageDraft() {
        PageDraft draft = new PageDraft(); draft.setPageId("page"); draft.setApplicationId("app"); draft.setTopUnit("tenant");
        draft.setPageName("draft"); draft.setModuleId("module"); draft.setPageDefinition(JSONObject.of("body", JSONObject.of("text", "opaque raw JSON\n")));
        return draft;
    }

    private static ApplicationDocument document(String type) {
        ApplicationDocument document = new ApplicationDocument(); document.setDocId("doc"); document.setApplicationId("app");
        document.setModuleId("module"); document.setDocType(type); document.setDocName("design document");
        document.setDocContent("  # Markdown / opaque JSON string\n\n正文保持原样。\n");
        return document;
    }

    private static OptApiDraft apiDraft() {
        OptApiDraft draft = new OptApiDraft(); draft.setOptApiId("api"); draft.setApplicationId("app"); draft.setTopUnit("tenant");
        draft.setModuleId("module"); draft.setOptName("API"); draft.setDataOptDescJson(JSONObject.of("script", "text unchanged")); return draft;
    }

    private static FlowInfo flow(int version) {
        FlowInfo flow = new FlowInfo(); flow.setFlowCode("flow"); flow.setFlowVersion(version); flow.setApplicationId("app"); flow.setTopUnit("tenant");
        flow.setModuleId("module"); flow.setFlowName("flow"); flow.setFlowState(version == 0 ? FlowInfo.FLOW_STATE_DRAFT : FlowInfo.FLOW_STATE_NORMAL);
        flow.setFirstNodeId("start"); flow.setFlowJsonDesc(JSONObject.of("opaque", "original JSON"));
        NodeInfo start = new NodeInfo(); start.setNodeId("start"); start.setNodeType("A"); start.setFlowCode("flow"); start.setFlowVersion(version);
        FlowTransition transition = new FlowTransition(); transition.setTransId("edge"); transition.setStartNodeId("start"); transition.setEndNodeId("end");
        transition.setFlowCode("flow"); transition.setFlowVersion(version);
        flow.setNodeList(List.of(start)); flow.setTransList(List.of(transition)); return flow;
    }
}
