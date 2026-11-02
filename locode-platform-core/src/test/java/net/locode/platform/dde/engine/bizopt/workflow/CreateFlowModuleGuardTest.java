package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Locale;

class CreateFlowModuleGuardTest {
    @Test void gatewayStartsRespectOptionalVersionsAndKeepOtherNativeOptions() throws Exception {
        for (JSONObject version : java.util.List.of(new JSONObject(), JSONObject.of("flowVersion", null), JSONObject.of("flowVersion", 1))) {
            CreateFlowOperation operation = new CreateFlowOperation();
            FlowExecutionService engine = Mockito.mock(FlowExecutionService.class);
            ReflectionTestUtils.setField(operation, "flowExecutionService", engine);
            OptApiInfo api = new OptApiInfo(); api.setApplicationId("app"); api.setTopUnit("tenant"); api.setModuleId("module");
            DataOptContext context = new DataOptContext(Locale.CHINA); context.setOptApiInfo(api);
            JSONObject params = JSONObject.of("moduleId", "module", "timeLimitStr", "2D", "skipFirstNode", true);
            params.putAll(version);
            JSONObject config = JSONObject.of("flowCode", "f1", "flowOptId", "case1", "userCode", "u1", "optParams", params);
            String originalConfig = config.toJSONString();
            OptNode node = new OptNode(JSONObject.of("id", "create", "type", "createFlow", "callParams", config));
            FlowInstance instance = new FlowInstance(); instance.setFlowInstId("new-instance"); instance.setFlowVersion(9);
            Mockito.when(engine.createInstance(Mockito.any(), Mockito.any())).thenReturn(instance);
            BizModel model = new BizModel();
            Assertions.assertEquals(ResponseData.RESULT_OK, operation.runOpt(model, node, context).getCode());
            ArgumentCaptor<CreateFlowOptions> options = ArgumentCaptor.forClass(CreateFlowOptions.class);
            Mockito.verify(engine).createInstance(options.capture(), Mockito.any());
            Assertions.assertEquals(version.getInteger("flowVersion"), options.getValue().getFlowVersion(), "Omitted/null chooses latest; an explicit version remains exact");
            Assertions.assertEquals("module", options.getValue().getModuleId());
            Assertions.assertEquals("2D", options.getValue().getTimeLimitStr()); Assertions.assertTrue(options.getValue().isSkipFirstNode());
            Assertions.assertEquals(originalConfig, config.toJSONString(), "Starting must not rewrite stored API configuration");
            Assertions.assertEquals(version.containsKey("flowVersion"), params.containsKey("flowVersion"));
            Assertions.assertSame(instance, model.getDataSet("create")); Assertions.assertEquals(9, instance.getFlowVersion());
        }
    }

    @Test void missingTrustedModuleCannotBypassNativeModuleValidation() throws Exception {
        CreateFlowOperation operation = new CreateFlowOperation();
        FlowExecutionService engine = Mockito.mock(FlowExecutionService.class);
        ReflectionTestUtils.setField(operation, "flowExecutionService", engine);
        StaticMessageSource messages = new StaticMessageSource();
        messages.addMessage("error.701.field_is_blank", Locale.CHINA, "Missing {0}");
        ReflectionTestUtils.setField(operation, "messageSource", messages);
        OptApiInfo api = new OptApiInfo(); api.setApplicationId("app"); api.setTopUnit("tenant");
        DataOptContext context = new DataOptContext(Locale.CHINA); context.setOptApiInfo(api);
        OptNode node = new OptNode(JSONObject.of("id", "create", "type", "createFlow", "callParams",
            JSONObject.of("flowCode", "f1", "flowOptId", "case1", "userCode", "u1")));
        Assertions.assertNotEquals(ResponseData.RESULT_OK, operation.runOpt(new BizModel(), node, context).getCode());
        Mockito.verifyNoInteractions(engine);
    }
}
