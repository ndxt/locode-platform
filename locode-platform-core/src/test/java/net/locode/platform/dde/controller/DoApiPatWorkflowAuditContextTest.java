package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.workflow.CreateFlowOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.filter.McpAccessTokenAuthenticationFilter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;


class DoApiPatWorkflowAuditContextTest {
    private final DoApiController controller = new DoApiController() {};

    private OptApiInfo api() {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("submit"); api.setApplicationId("app");
        api.setTopUnit("tenant"); api.setModuleId("module");
        return api;
    }

    @Test
    void actualPatFilterToGatewayCreateFlowRetainsRealOperatorWithoutInventedLogin() throws Exception {
        UserInfo user = new UserInfo(); user.setUserCode("applicant");
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal(); principal.setUserInfo(user);
        McpAccessTokenManager tokens = Mockito.mock(McpAccessTokenManager.class);
        Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.anyString())).thenReturn(principal);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/dde/run/submit");
        request.addHeader("Authorization", "Bearer loc_pat_fixture.audit");
        request.setRemoteAddr("192.0.2.41"); request.setContentType("application/json");
        request.setContent("{\"requestId\":\"request\",\"requestIp\":\"client-forged\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        DataOptContext[] captured = new DataOptContext[1];
        new McpAccessTokenAuthenticationFilter(tokens).doFilter(request, new MockHttpServletResponse(),
                (req, res) -> captured[0] = controller.makeDataOptContext(
                        SessionDataUtils.assertGetSessionUser(request), api(),
                        ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_POST, null, request));
        DataOptContext context = captured[0];
        Assertions.assertEquals("applicant", context.getCurrentUserCode());
        Assertions.assertNull(context.getCurrentLoginInfo());
        Assertions.assertEquals("192.0.2.41", context.getRequestIp());
        BizModel model = new BizModel(); model.setCallStackData(context.getCallStackData());
        OptNode node = new OptNode(JSONObject.of("id", "create", "type", "createFlow", "callParams",
                JSONObject.of("flowCode", "flow", "flowOptId", "request", "userCode",
                        JSONObject.of("__type__", "variable", "value", "__session_user.userCode"))));
        FlowExecutionService engine = Mockito.mock(FlowExecutionService.class);
        CreateFlowOperation operation = new CreateFlowOperation();
        ReflectionTestUtils.setField(operation, "flowExecutionService", engine);
        ReflectionTestUtils.setField(operation, "messageSource", new StaticMessageSource());
        operation.runOpt(model, node, context);
        ArgumentCaptor<CreateFlowOptions> options = ArgumentCaptor.forClass(CreateFlowOptions.class);
        ArgumentCaptor<WorkflowExecutionContext> trusted = ArgumentCaptor.forClass(WorkflowExecutionContext.class);
        Mockito.verify(engine).createInstance(options.capture(), trusted.capture());
        Assertions.assertEquals("applicant", options.getValue().getUserCode());
        Assertions.assertEquals("applicant", trusted.getValue().getOperator().getUserCode());
        Assertions.assertEquals("tenant", trusted.getValue().getTopUnit());
        Assertions.assertEquals("app", trusted.getValue().getApplicationId());
        Assertions.assertEquals("module", trusted.getValue().getModuleId());
        Assertions.assertNull(trusted.getValue().getLoginInfo());
        Assertions.assertEquals("192.0.2.41", trusted.getValue().getRequestIp());
    }

    @Test
    void ordinarySessionKeepsExistingLoginRecordAndAuditAddress() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/dde/run/submit");
        UserInfo user = new UserInfo(); user.setUserCode("applicant");
        SessionDataUtils.setSessionUser(request, user);
        LoginInfo login = new LoginInfo(); login.setLoginIp("192.0.2.12");
        request.getSession().setAttribute("loginInfo", login); request.setRemoteAddr("192.0.2.41");
        request.setContentType("application/json"); request.setContent("{}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        WorkflowExecutionContext context = WorkflowExecutionContext.fromDataOptContext(controller.makeDataOptContext(
                SessionDataUtils.assertGetSessionUser(request), api(), ConstantValue.RUN_TYPE_NORMAL,
                ConstantValue.TASK_TYPE_POST, null, request));
        Assertions.assertSame(login, context.getLoginInfo());
        Assertions.assertEquals("192.0.2.41", context.getRequestIp());
        CreateFlowOptions options = CreateFlowOptions.create();
        options.setLoginInfo(context.getLoginInfo()); options.setRequestIp(context.getRequestIp());
        Assertions.assertEquals("192.0.2.12", options.getAuditLoginIp());
        CreateFlowOptions copied = CreateFlowOptions.create(); copied.copy(options);
        Assertions.assertSame(login, copied.getLoginInfo());
        Assertions.assertEquals("192.0.2.41", copied.getRequestIp());
        Assertions.assertEquals("192.0.2.12", copied.getAuditLoginIp());
    }
}
