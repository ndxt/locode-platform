package net.locode.platform.workflow.controller;

import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.filter.McpAccessTokenAuthenticationFilter;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowTransitionDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.impl.FlowNodeDispatchServiceImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class FlowManagerAuditContextTest {
    private void forceFromActualHttp(boolean pat) throws Exception {
        UserInfo user = new UserInfo(); user.setUserCode("manager");
        LoginInfo login = new LoginInfo(); login.setLoginIp("192.0.2.12");
        FlowInstance flow = new FlowInstance(); flow.setFlowInstId("instance"); flow.setApplicationId("app");
        flow.setModuleId("module"); flow.setTopUnit("tenant");
        NodeInstance node = new NodeInstance(); node.setNodeInstId("task"); node.setFlowInstId("instance");
        node.setNodeId("current"); node.setUserCode("assigned-user"); node.setRunToken("T");
        NodeInfo next = new NodeInfo(); next.setNodeType(NodeInfo.NODE_TYPE_OPT); next.setNodeId("next");
        FlowTransition transition = new FlowTransition(); transition.setEndNodeId("next");
        FlowRuntimeQueryService queries = Mockito.mock(FlowRuntimeQueryService.class);
        Mockito.when(queries.getNodeInstById("task")).thenReturn(node);
        Mockito.when(queries.getFlowInstById("instance")).thenReturn(flow);
        NodeInstanceDao nodes = Mockito.mock(NodeInstanceDao.class); Mockito.when(nodes.getObjectById("task")).thenReturn(node);
        FlowInstanceDao flows = Mockito.mock(FlowInstanceDao.class); Mockito.when(flows.getObjectById("instance")).thenReturn(flow);
        NodeInfoDao definitions = Mockito.mock(NodeInfoDao.class); Mockito.when(definitions.getObjectById("next")).thenReturn(next);
        FlowTransitionDao transitions = Mockito.mock(FlowTransitionDao.class);
        Mockito.when(transitions.getNodeTrans("current")).thenReturn(List.of(transition));
        FlowExecutionService execution = Mockito.mock(FlowExecutionService.class);
        Mockito.when(execution.submitOpt(Mockito.any(), Mockito.any())).thenReturn(List.of("next-task"));
        FlowNodeDispatchServiceImpl dispatch = new FlowNodeDispatchServiceImpl();
        ReflectionTestUtils.setField(dispatch, "nodeInstanceDao", nodes); ReflectionTestUtils.setField(dispatch, "flowInstanceDao", flows);
        ReflectionTestUtils.setField(dispatch, "nodeInfoDao", definitions); ReflectionTestUtils.setField(dispatch, "flowTransitionDao", transitions);
        ReflectionTestUtils.setField(dispatch, "flowExecutionService", execution);
        FlowManagerController controller = new FlowManagerController();
        ReflectionTestUtils.setField(controller, "flowRuntimeQueryService", queries);
        ReflectionTestUtils.setField(controller, "flowNodeDispatchService", dispatch);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/flow/manager/node/task/forceCommit");
        request.setRemoteAddr("192.0.2.41");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            if (pat) {
                McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal(); principal.setUserInfo(user);
                McpAccessTokenManager tokens = Mockito.mock(McpAccessTokenManager.class);
                Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.anyString())).thenReturn(principal);
                request.addHeader("Authorization", "Bearer loc_pat_fixture.audit");
                new McpAccessTokenAuthenticationFilter(tokens).doFilter(request, new MockHttpServletResponse(),
                        (req, res) -> controller.forceCommit("task", request));
            } else {
                SessionDataUtils.setSessionUser(request, user); request.getSession().setAttribute("loginInfo", login);
                controller.forceCommit("task", request);
            }
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "manager"));
        }
        ArgumentCaptor<WorkflowExecutionContext> context = ArgumentCaptor.forClass(WorkflowExecutionContext.class);
        ArgumentCaptor<SubmitOptOptions> options = ArgumentCaptor.forClass(SubmitOptOptions.class);
        Mockito.verify(execution).submitOpt(options.capture(), context.capture());
        Assertions.assertEquals("manager", context.getValue().getOperator().getUserCode());
        Assertions.assertEquals("tenant", context.getValue().getTopUnit()); Assertions.assertEquals("app", context.getValue().getApplicationId());
        Assertions.assertEquals("module", context.getValue().getModuleId()); Assertions.assertEquals("192.0.2.41", context.getValue().getRequestIp());
        if (pat) { Assertions.assertNull(context.getValue().getLoginInfo()); } else { Assertions.assertSame(login, context.getValue().getLoginInfo()); }
        Assertions.assertEquals("assigned-user", options.getValue().getUserCode());
        Mockito.verify(nodes).updateObject(node);
    }

    @Test
    void actualPatForceCommitKeepsTrustedManagerAndRequestAddress() throws Exception { forceFromActualHttp(true); }

    @Test
    void actualBrowserForceCommitKeepsExistingLoginAndIndependentRequestAddress() throws Exception { forceFromActualHttp(false); }
}
