package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.context.support.StaticMessageSource;

import java.util.Locale;

class FlowDefinitionQueryOperationTest {
    private final FlowInfoDao definitions = Mockito.mock(FlowInfoDao.class);
    private final ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
    private final FlowQueryOperation operation = new FlowQueryOperation();
    private final DataOptContext context = new DataOptContext(Locale.CHINA);

    FlowDefinitionQueryOperationTest() {
        ReflectionTestUtils.setField(operation, "flowInfoDao", definitions);
        ReflectionTestUtils.setField(operation, "moduleInfoDao", modules);
        StaticMessageSource messages = new StaticMessageSource();
        messages.addMessage("dde.614.parameter_not_correct", Locale.CHINA, "Invalid parameter {0}");
        ReflectionTestUtils.setField(operation, "messageSource", messages);
        OptApiInfo api = new OptApiInfo(); api.setApplicationId("app"); api.setTopUnit("tenant"); api.setModuleId("api-module");
        context.setOptApiInfo(api);
        ModuleInfo common = new ModuleInfo(); common.setModuleId("common-real-id");
        Mockito.when(modules.getCommonModule("app")).thenReturn(common);
    }

    private FlowInfo definition(String state) {
        FlowInfo f = new FlowInfo(); f.setFlowCode("f1"); f.setFlowVersion(4); f.setFlowState(state);
        f.setDeleted(false); f.setTopUnit("tenant"); f.setApplicationId("app"); f.setModuleId("common-real-id");
        f.setFlowJsonDesc(JSONObject.of("sensitiveGraph", "not returned")); return f;
    }
    private OptNode node(JSONObject params) {
        return new OptNode(JSONObject.of("id", "definition", "type", "flowQuery", "callParams",
            JSONObject.of("queryType", "definition", "queryParams", params, "isReturnPageInfo", false)));
    }

    @Test void returnsRealPositiveVersionWithoutGraphOrCallerScopeOverride() throws Exception {
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(definition("B"));
        BizModel model = new BizModel();
        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(model,
            node(JSONObject.of("flowCode", "f1", "applicationId", "forged", "topUnit", "forged")), context).getCode());
        JSONArray records = (JSONArray) model.getDataSet("definition");
        Assertions.assertEquals(1, records.size()); Assertions.assertEquals(4, records.getJSONObject(0).getIntValue("flowVersion"));
        Assertions.assertEquals("app", records.getJSONObject(0).getString("applicationId"));
        Assertions.assertFalse(records.getJSONObject(0).containsKey("flowJsonDesc"));
        Assertions.assertFalse(records.getJSONObject(0).containsKey("definition"));
        Mockito.verify(definitions, Mockito.never()).getFlowDefineWithReferencesById(Mockito.anyString(), Mockito.anyInt());
    }

    @Test void crossModuleQueryUsesRealResolverWithThreeRetiredContainers() throws Exception {
        Mockito.doCallRealMethod().when(modules).getCommonModule("app");
        var rows = new java.util.ArrayList<ModuleInfo>();
        for (String id : java.util.List.of("app_db", "app_files", "app_flow", "common-real-id")) {
            ModuleInfo row = new ModuleInfo(); row.setModuleId(id);
            row.setApplicationId("app"); row.setModuleType("C"); rows.add(row);
        }
        Mockito.when(modules.listObjectsByProperties(java.util.Map.of("applicationId", "app", "moduleType", "C")))
                .thenReturn(rows);
        Mockito.when(definitions.getFlowDefineById("f1", 4)).thenReturn(definition("B"));
        BizModel model = new BizModel();
        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(model,
                node(JSONObject.of("flowCode", "f1", "flowVersion", 4)), context).getCode());
        Assertions.assertEquals(4, ((JSONArray) model.getDataSet("definition")).getJSONObject(0).getIntValue("flowVersion"));
        Assertions.assertEquals(4, rows.size());
        Mockito.verify(definitions, Mockito.never()).getLastVersionFlowByCode(Mockito.anyString());
    }

    @Test void rejectsDisabledAndLeavesNoDataset() {
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(definition("D"));
        BizModel model = new BizModel();
        Assertions.assertThrows(ObjectException.class, () -> operation.runOpt(model, node(JSONObject.of("flowCode", "f1")), context));
        Assertions.assertNull(model.getDataSet("definition"));
    }

    @Test void doesNotReadDraftWhenPositiveVersionRequested() throws Exception {
        Mockito.when(definitions.getFlowDefineById("f1", 4)).thenReturn(definition("B"));
        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(new BizModel(),
            node(JSONObject.of("flowCode", "f1", "flowVersion", 4)), context).getCode());
        Mockito.verify(definitions, Mockito.never()).getLastVersionFlowByCode("f1");
    }

    @Test void rejectsOtherModuleInSameApplication() {
        FlowInfo f = definition("B"); f.setModuleId("sibling");
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(f);
        Assertions.assertThrows(ObjectException.class, () -> operation.runOpt(new BizModel(), node(JSONObject.of("flowCode", "f1")), context));
    }

    @Test void sameModuleQueryDoesNotResolveUnrelatedCommonModules() throws Exception {
        FlowInfo f = definition("B");
        f.setModuleId("api-module");
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(f);
        Mockito.when(modules.getCommonModule("app")).thenThrow(new ObjectException("ambiguous common modules"));
        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(new BizModel(),
            node(JSONObject.of("flowCode", "f1")), context).getCode());
        Mockito.verify(modules, Mockito.never()).getCommonModule("app");
        Mockito.verify(definitions, Mockito.never()).getFlowDefineWithReferencesById(Mockito.anyString(), Mockito.anyInt());
    }

    @Test void optionalDefinitionReturnsNativeNodeAndTransitionFieldsDetachedFromEntities() throws Exception {
        FlowInfo flow = definition("B");
        flow.setFirstNodeId("new-published-id");
        NodeInfo first = new NodeInfo(); first.setNodeId("new-published-id"); first.setNodeCode("first");
        first.setNodeType("C"); first.setOptType("A"); first.setOptCode("form-page");
        first.setApplicationId("app"); first.setModuleId("common-real-id");
        first.setRoleType("GW"); first.setRoleCode("reviewer");
        first.setUnitExp("D(F)"); first.setPowerExp("U(P)");
        first.setOptParam(JSONObject.of("mode", "form", "params", JSONArray.of(
            JSONObject.of("name", "djId", "from", "flow", "expr", "flowOptId"))));
        flow.addFlowNode(first);
        FlowTransition route = new FlowTransition(); route.setTransId("new-route-id");
        route.setStartNodeId(first.getNodeId()); route.setEndNodeId("end-id");
        route.setTransCondition("approved == true"); flow.addFlowTransition(route);
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(flow);
        Mockito.when(definitions.getFlowDefineWithReferencesById("f1", 4)).thenReturn(flow);
        BizModel model = new BizModel();
        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(model,
            node(JSONObject.of("flowCode", "f1", "includeDefinition", true)), context).getCode());
        JSONObject snapshot = ((JSONArray) model.getDataSet("definition")).getJSONObject(0).getJSONObject("definition");
        Assertions.assertEquals("new-published-id", snapshot.getString("firstNodeId"));
        Assertions.assertEquals(4, snapshot.getIntValue("flowVersion"));
        Assertions.assertEquals("tenant", snapshot.getString("topUnit"));
        Assertions.assertFalse(snapshot.containsKey("flowJsonDesc"));
        JSONObject node = snapshot.getJSONArray("nodeList").getJSONObject(0);
        Assertions.assertEquals("reviewer", node.getString("roleCode"));
        Assertions.assertEquals("GW", node.getString("roleType"));
        Assertions.assertEquals("D(F)", node.getString("unitExp"));
        Assertions.assertEquals("U(P)", node.getString("powerExp"));
        Assertions.assertEquals("form-page", node.getString("optCode"));
        Assertions.assertEquals(first.getOptParam(), node.getJSONObject("optParam"));
        Assertions.assertEquals("approved == true", snapshot.getJSONArray("transList").getJSONObject(0).getString("transCondition"));
        node.getJSONObject("optParam").put("mode", "changed");
        Assertions.assertEquals("form", first.getOptParam().getString("mode"));
    }

    @Test void explicitFalseStillDoesNotLoadReferences() throws Exception {
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(definition("B"));
        Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(new BizModel(),
            node(JSONObject.of("flowCode", "f1", "includeDefinition", false)), context).getCode());
        Mockito.verify(definitions, Mockito.never()).getFlowDefineWithReferencesById(Mockito.anyString(), Mockito.anyInt());
    }

    @Test void rejectsUnscopedReferenceReadAndLeavesNoDataset() {
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(definition("B"));
        FlowInfo foreign = definition("B"); foreign.setTopUnit("other-tenant");
        Mockito.when(definitions.getFlowDefineWithReferencesById("f1", 4)).thenReturn(foreign);
        BizModel model = new BizModel();
        Assertions.assertThrows(ObjectException.class, () -> operation.runOpt(model,
            node(JSONObject.of("flowCode", "f1", "includeDefinition", true)), context));
        Assertions.assertNull(model.getDataSet("definition"));
    }

    @Test void concurrentPublicationInvalidatingSnapshotIsRejected() {
        Mockito.when(definitions.getLastVersionFlowByCode("f1")).thenReturn(definition("B"));
        Mockito.when(definitions.getFlowDefineWithReferencesById("f1", 4)).thenReturn(definition("C"));
        BizModel model = new BizModel();
        Assertions.assertThrows(ObjectException.class, () -> operation.runOpt(model,
            node(JSONObject.of("flowCode", "f1", "includeDefinition", true)), context));
        Assertions.assertNull(model.getDataSet("definition"));
        Mockito.verify(definitions, Mockito.never()).getFlowDefineWithReferencesById("f1", 5);
    }

    @Test void rejectsNonBooleanIncludeDefinitionWithoutAnyDefinitionRead() throws Exception {
        Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, operation.runOpt(new BizModel(),
            node(JSONObject.of("flowCode", "f1", "includeDefinition", "yes")), context).getCode());
        Mockito.verifyNoInteractions(definitions);
    }
}
