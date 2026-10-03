package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;

class ProjectImportDraftWriterTest {
    @Test
    void formalOnlyPageAndApiBecomeNormalDraftsWithTargetIdentityAndNoPublicationOrScheduleReceipt() {
        ProjectImportDraftWriter writer = writer(); var pages = Mockito.mock(PageDefineManager.class); var apis = Mockito.mock(OptApiInfoManager.class);
        ReflectionTestUtils.setField(writer, "pages", pages); ReflectionTestUtils.setField(writer, "apis", apis);
        String original = "{\r\n  \"body\":{\"text\":\"ordinary source-id remains literal\"}\r\n}";
        JSONObject page = JSONObject.of("pageId", "target-page", "applicationId", "source", "topUnit", "source-tenant", "pageDefinition", original, "publishTime", new Date(1), "sourceId", "source-page");
        writer.write(application(), converted("page", "pageId", "target-page", "PUBLISHED", page), Decision.CREATE, null, user());
        ArgumentCaptor<PageDraft> pageDraft = ArgumentCaptor.forClass(PageDraft.class); Mockito.verify(pages).createPageDraft(pageDraft.capture());
        Assertions.assertEquals("B", pageDraft.getValue().getApplicationId()); Assertions.assertEquals("tenant", pageDraft.getValue().getTopUnit()); Assertions.assertEquals(JSON.parseObject(original), pageDraft.getValue().getPageDefinition());
        Assertions.assertNull(pageDraft.getValue().getPublishTime()); Assertions.assertEquals("source-page", pageDraft.getValue().getSourceId());
        JSONObject api = JSONObject.of("optApiId", "target-api", "applicationId", "source", "topUnit", "source-tenant", "taskType", "T", "taskCron", "0 0 0 * * ?", "publishTime", new Date(1), "lastRunTime", new Date(2), "nextRunTime", new Date(3), "sourceId", "source-api");
        writer.write(application(), converted("api", "optApiId", "target-api", "PUBLISHED", api), Decision.CREATE, null, user());
        ArgumentCaptor<OptApiDraft> apiDraft = ArgumentCaptor.forClass(OptApiDraft.class); Mockito.verify(apis).createOptApiDraft(apiDraft.capture());
        Assertions.assertEquals("B", apiDraft.getValue().getApplicationId()); Assertions.assertEquals("T", apiDraft.getValue().getTaskType()); Assertions.assertEquals("0 0 0 * * ?", apiDraft.getValue().getTaskCron());
        Assertions.assertNull(apiDraft.getValue().getLastRunTime()); Assertions.assertNull(apiDraft.getValue().getNextRunTime()); Assertions.assertNull(apiDraft.getValue().getPublishTime()); Assertions.assertEquals("developer", apiDraft.getValue().getCreator());
        Assertions.assertEquals("source-api", apiDraft.getValue().getSourceId());
        Mockito.verify(pages, Mockito.never()).publishPageDraft(Mockito.anyString(), Mockito.anyString()); Mockito.verify(apis, Mockito.never()).publishOptApiDraft(Mockito.anyString(), Mockito.anyString());
    }

    @Test
    void pageCreateAndUpdateKeepObjectFieldsNestedNullsAndReactSourceText() {
        ProjectImportDraftWriter writer = writer(); PageDefineManager pages = Mockito.mock(PageDefineManager.class);
        ReflectionTestUtils.setField(writer, "pages", pages);
        String source = "export default () => <div>source-page</div>;\r\n";
        String module = "export const value = null;\r\n";
        JSONObject desktop = JSONObject.of("config", JSONObject.of("type", "react-page", "source", source,
                "modules", JSONObject.of("main.tsx", module)), "nullable", null);
        JSONObject mobile = JSONObject.of("body", JSONArray.of(JSONObject.of("componentName", "Text", "text", "移动正文")), "nullable", null);
        JSONObject structure = JSONObject.of("state", JSONObject.of("initial", null), "script", "return 'source-page';\r\n");
        JSONObject body = JSONObject.of("pageId", "target-page", "pageDefinition", desktop,
                "appPageDefinition", mobile, "dataStructure", structure);
        ConvertedDefinition definition = converted("page", "pageId", "target-page", "DRAFT", body);
        writer.write(application(), definition, Decision.CREATE, null, user());
        ArgumentCaptor<PageDraft> created = ArgumentCaptor.forClass(PageDraft.class);
        Mockito.verify(pages).createPageDraft(created.capture());
        Assertions.assertEquals(desktop, created.getValue().getPageDefinition());
        Assertions.assertEquals(mobile, created.getValue().getAppPageDefinition());
        Assertions.assertEquals(structure, created.getValue().getDataStructure());
        Assertions.assertTrue(created.getValue().getPageDefinition().containsKey("nullable"));
        Assertions.assertEquals(source, created.getValue().getPageDefinition().getJSONObject("config").getString("source"));
        Assertions.assertEquals(module, created.getValue().getPageDefinition().getJSONObject("config").getJSONObject("modules").getString("main.tsx"));
        Mockito.when(pages.getPageDraft("target-page")).thenReturn(created.getValue());
        body.put("appPageDefinition", null); body.put("dataStructure", null);
        writer.write(application(), converted("page", "pageId", "target-page", "DRAFT", body), Decision.UPDATE, null, user());
        ArgumentCaptor<PageDraft> updated = ArgumentCaptor.forClass(PageDraft.class);
        Mockito.verify(pages).updatePageDraft(updated.capture());
        Assertions.assertEquals(desktop, updated.getValue().getPageDefinition());
        Assertions.assertNull(updated.getValue().getAppPageDefinition()); Assertions.assertNull(updated.getValue().getDataStructure());
    }

    @Test
    void approvalFormalFlowBecomesVersionZeroWithoutCloningGlobalNativeNodeAndTransitionIds() {
        ProjectImportDraftWriter writer = writer(); FlowInfoDao flows = Mockito.mock(FlowInfoDao.class); ArtifactModuleResolver modules = Mockito.mock(ArtifactModuleResolver.class);
        ReflectionTestUtils.setField(writer, "flows", flows); ReflectionTestUtils.setField(writer, "moduleResolver", modules);
        Mockito.when(modules.requireFlowModule("B", "target-module", null)).thenReturn("target-module");
        JSONObject graph = JSONObject.of("nodeList", JSONArray.of(JSONObject.of("nodeId", "local-node", "nodeType", "A")), "transList", new JSONArray());
        JSONObject flow = JSONObject.of("flowCode", "target-flow", "flowVersion", 7, "flowClass", "A", "flowState", "E", "flowPublishTime", new Date(1), "moduleId", "target-module", "sourceId", "source-flow", "firstNodeId", "old-native-node", "nodeList", JSONArray.of(JSONObject.of("nodeId", "old-native-node", "flowCode", "target-flow", "flowVersion", 7)), "transList", JSONArray.of(JSONObject.of("transId", "old-native-transition")), "flowJsonDesc", graph);
        writer.write(application(), converted("flow", "flowCode", "target-flow", "PUBLISHED", flow), Decision.CREATE, null, user());
        ArgumentCaptor<FlowInfo> draft = ArgumentCaptor.forClass(FlowInfo.class); Mockito.verify(flows).saveNewObject(draft.capture());
        Assertions.assertEquals(0, draft.getValue().getFlowVersion()); Assertions.assertEquals("A", draft.getValue().getFlowClass()); Assertions.assertEquals(FlowInfo.FLOW_STATE_DRAFT, draft.getValue().getFlowState());
        Assertions.assertNull(draft.getValue().getFlowPublishTime()); Assertions.assertNull(draft.getValue().getFirstNodeId()); Assertions.assertTrue(draft.getValue().getNodeList().isEmpty()); Assertions.assertTrue(draft.getValue().getTransList().isEmpty());
        Assertions.assertEquals(graph, draft.getValue().getFlowJsonDesc()); Assertions.assertEquals(7, flow.getIntValue("flowVersion"));
        Assertions.assertEquals("source-flow", draft.getValue().getSourceId());
    }

    @Test
    void ontologyDocumentUsesNormalDraftGuardWithSourceRevisionAndReviewClaimsCleared() {
        ProjectImportDraftWriter writer = writer(); ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class); ReflectionTestUtils.setField(writer, "documents", documents);
        JSONObject ontology = JSONObject.of("scope", JSONObject.of("applicationId", "B", "moduleId", "target-module"), "version", JSONObject.of("number", 12, "baseVersion", 11, "state", "published"), "x-draft-revisions", JSONArray.of("source-history"), "x-design-review", JSONObject.of("approved", true), "x-publish-review", JSONObject.of("approved", true), "objects", new JSONArray());
        JSONObject body = JSONObject.of("docId", "a".repeat(32), "applicationId", "B", "moduleId", "target-module", "docType", "ontology", "docContent", ontology.toJSONString());
        writer.write(application(), converted("document", "docId", "a".repeat(32), "CURRENT", body), Decision.CREATE, null, user());
        ArgumentCaptor<ApplicationDocument> document = ArgumentCaptor.forClass(ApplicationDocument.class); Mockito.verify(documents).saveWorkspaceDocument(document.capture(), Mockito.eq("developer"));
        JSONObject content = JSON.parseObject(document.getValue().getDocContent()); Assertions.assertEquals("draft", content.getJSONObject("version").getString("state"));
        Assertions.assertFalse(content.getJSONObject("version").containsKey("baseVersion")); Assertions.assertFalse(content.containsKey("x-draft-revisions")); Assertions.assertFalse(content.containsKey("x-design-review")); Assertions.assertFalse(content.containsKey("x-publish-review"));
        Assertions.assertEquals("published", ontology.getJSONObject("version").getString("state"));
    }

    @Test
    void formalMetadataNeverCreatesAHiddenGlobalTableDraft() {
        ProjectImportDraftWriter writer = writer(); TableStructDao tables = Mockito.mock(TableStructDao.class); ReflectionTestUtils.setField(writer, "tables", tables);
        Assertions.assertThrows(ObjectException.class, () -> writer.write(application(), converted("table", "tableId", "existing-formal-table", "FORMAL_BASELINE", JSONObject.of("tableId", "existing-formal-table", "serviceId", "service", "tableName", "LEAVE_REQUEST")), Decision.CREATE, null, user()));
        Mockito.verifyNoInteractions(tables);
    }

    private static ApplicationInfo application() { ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("B"); app.setTopUnit("tenant"); return app; }
    private static ProjectImportDraftWriter writer() { ProjectImportDraftWriter writer = new ProjectImportDraftWriter(); ReflectionTestUtils.setField(writer, "gate", Mockito.mock(ProjectWriteGateManager.class)); return writer; }
    private static UserInfo user() { UserInfo user = new UserInfo(); user.setUserCode("developer"); return user; }
    private static ConvertedDefinition converted(String kind, String field, String id, String state, JSONObject body) {
        TypedKey source = TypedKey.of(kind, JSONObject.of(field, "source-" + id)), target = TypedKey.of(kind, JSONObject.of(field, id));
        return new ConvertedDefinition(source, target, state, "PUBLISHED".equals(state) ? "1" : null, "PUBLISHED".equals(state) || "FORMAL_BASELINE".equals(state) ? "PROVENANCE_ONLY" : "DRAFT_ONLY", JSONObject.class.getName(), JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue));
    }
}
