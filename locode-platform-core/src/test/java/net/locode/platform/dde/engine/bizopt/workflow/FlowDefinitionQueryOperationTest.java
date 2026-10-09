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
import net.locode.platform.workflow.dao.FlowInfoDao;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Locale;

class FlowDefinitionQueryOperationTest {
    private final FlowInfoDao definitions = Mockito.mock(FlowInfoDao.class);
    private final ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
    private final FlowQueryOperation operation = new FlowQueryOperation();
    private final DataOptContext context = new DataOptContext(Locale.CHINA);

    FlowDefinitionQueryOperationTest() {
        ReflectionTestUtils.setField(operation, "flowInfoDao", definitions);
        ReflectionTestUtils.setField(operation, "moduleInfoDao", modules);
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
}
