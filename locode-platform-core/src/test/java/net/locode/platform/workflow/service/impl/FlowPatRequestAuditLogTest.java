package net.locode.platform.workflow.service.impl;

import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowAssigneeResolver;
import net.locode.platform.workflow.service.FlowRoutingService;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;

class FlowPatRequestAuditLogTest {
    private final FlowInfoDao definitions = Mockito.mock(FlowInfoDao.class);
    private final FlowInstanceDao instances = Mockito.mock(FlowInstanceDao.class);
    private final NodeInstanceDao nodes = Mockito.mock(NodeInstanceDao.class);
    private final NodeInfoDao nodeDefinitions = Mockito.mock(NodeInfoDao.class);
    private final FlowAssigneeResolver assignees = Mockito.mock(FlowAssigneeResolver.class);
    private final FlowExecutionServiceImpl service = Mockito.spy(new FlowExecutionServiceImpl());

    FlowPatRequestAuditLogTest() {
        ReflectionTestUtils.setField(service, "flowInfoDao", definitions);
        ReflectionTestUtils.setField(service, "nodeInstanceDao", nodes);
        ReflectionTestUtils.setField(service, "nodeInfoDao", nodeDefinitions);
        ReflectionTestUtils.setField(service, "flowAssigneeResolver", assignees);
        ReflectionTestUtils.setField(service, "flowRoutingService", Mockito.mock(FlowRoutingService.class));
        ReflectionTestUtils.setField(service, "flowInstanceDao", instances);
        ReflectionTestUtils.setField(service, "flowVariableDao", Mockito.mock(FlowVariableDao.class));
        ReflectionTestUtils.setField(service, "flowOrganizeService", Mockito.mock(FlowOrganizeService.class));
        ReflectionTestUtils.setField(service, "flowTeamService", Mockito.mock(FlowTeamService.class));
    }

    private FlowInfo definition() {
        FlowInfo f = new FlowInfo(); f.setFlowCode("flow"); f.setFlowVersion(2);
        f.setApplicationId("app"); f.setTopUnit("tenant"); f.setModuleId("module");
        f.setFlowState("B"); f.setDeleted(false);
        NodeInfo first = new NodeInfo(); first.setNodeId("first"); first.setNodeType("C");
        f.setFirstNodeId("first"); f.setNodeList(new ArrayList<>(List.of(first)));
        f.setTransList(new ArrayList<>());
        Mockito.when(definitions.getFlowDefineById("flow", 2)).thenReturn(f);
        Mockito.when(definitions.getFlowDefineWithReferencesById("flow", 2)).thenReturn(f);
        Mockito.doReturn(List.of("native-node")).when(service).submitToNextNode(
                ArgumentMatchers.any(NodeInfo.class), ArgumentMatchers.anyString(), ArgumentMatchers.any(FlowInstance.class),
                ArgumentMatchers.eq(f), ArgumentMatchers.isNull(), ArgumentMatchers.isNull(), ArgumentMatchers.isNull(),
                ArgumentMatchers.any(FlowOptParamOptions.class), ArgumentMatchers.any(FlowVariableTranslate.class));
        return f;
    }

    @Test
    void realCreateInstanceReachesFinalAuditWithPatIdentityAndNoLoginInfo() {
        definition();
        UserInfo user = new UserInfo(); user.setUserCode("applicant");
        CreateFlowOptions options = CreateFlowOptions.create().flow("flow").version(2);
        options.setUserCode("applicant"); options.setFlowOptId("request");
        LoginInfo forged = new LoginInfo(); forged.setLoginIp("client-forged");
        options.setLoginInfo(forged); options.setRequestIp("client-forged");
        WorkflowExecutionContext context = WorkflowExecutionContext.builder().topUnit("tenant")
                .applicationId("app").moduleId("module").operator(user).requestIp("192.0.2.41").build();
        List<OperationLog> logs = new ArrayList<>();
        try (MockedStatic<OperationLogCenter> logger = Mockito.mockStatic(OperationLogCenter.class)) {
            logger.when(() -> OperationLogCenter.log(ArgumentMatchers.any(OperationLog.class)))
                    .thenAnswer(call -> { logs.add(call.getArgument(0)); return null; });
            FlowInstance actual = service.createInstance(options, context);
            Assertions.assertEquals("applicant", actual.getUserCode());
            Assertions.assertEquals("app", actual.getApplicationId());
            Assertions.assertEquals("tenant", actual.getTopUnit());
            Assertions.assertEquals("request", actual.getFlowOptId());
            Assertions.assertEquals(2, actual.getFlowVersion());
        }
        Assertions.assertNull(options.getLoginInfo());
        Assertions.assertSame(user, options.getSessionUser());
        Assertions.assertEquals("192.0.2.41", options.getRequestIp());
        Assertions.assertEquals(1, logs.size());
        Assertions.assertEquals("192.0.2.41", logs.get(0).getLoginIp());
        Mockito.verify(instances).saveNewObject(ArgumentMatchers.any(FlowInstance.class));
    }

    @Test
    void wrongActualApplicationStillFailsBeforeInstanceWrite() {
        definition();
        CreateFlowOptions options = CreateFlowOptions.create().flow("flow").version(2);
        options.setUserCode("applicant"); options.setFlowOptId("request");
        Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> service.createInstance(options,
                WorkflowExecutionContext.builder().topUnit("tenant").applicationId("other")
                        .requestIp("192.0.2.41").build()));
        Mockito.verifyNoInteractions(instances);
    }

    private NodeInstance submission(String nodeType) {
        FlowInfo f = new FlowInfo(); f.setFlowCode("flow"); f.setFlowVersion(2);
        f.setApplicationId("app"); f.setTopUnit("tenant"); f.setModuleId("module");
        Mockito.when(definitions.getFlowDefineWithReferencesById("flow", 2)).thenReturn(f);
        NodeInfo definition = new NodeInfo(); definition.setNodeId("current"); definition.setNodeType(nodeType);
        definition.setNodeName("Current task"); definition.setRoleType("S");
        Mockito.when(nodeDefinitions.getObjectById("current")).thenReturn(definition);
        FlowInstance flow = new FlowInstance(); flow.setFlowInstId("instance"); flow.setFlowCode("flow");
        flow.setFlowVersion(2); flow.setApplicationId("app"); flow.setTopUnit("tenant"); flow.setInstState("N");
        NodeInstance node = new NodeInstance(); node.setNodeInstId("task"); node.setFlowInstId("instance");
        node.setNodeId("current"); node.setNodeState("N"); node.setRunToken("R"); node.setUserCode("applicant");
        flow.addNodeInstance(node);
        Mockito.when(nodes.getObjectWithReferences("task")).thenReturn(node);
        Mockito.when(instances.getObjectWithReferences("instance")).thenReturn(flow);
        Mockito.when(nodes.updateNodeInstWithStateCheck(node)).thenReturn(1);
        if (NodeInfo.NODE_TYPE_OPT.equals(nodeType)) {
            Mockito.when(assignees.checkTaskGrantor(node, "applicant")).thenReturn("applicant");
        }
        return node;
    }

    private List<OperationLog> submit(WorkflowExecutionContext context, SubmitOptOptions options) {
        List<OperationLog> logs = new ArrayList<>();
        try (MockedStatic<OperationLogCenter> logger = Mockito.mockStatic(OperationLogCenter.class)) {
            logger.when(() -> OperationLogCenter.log(ArgumentMatchers.any(OperationLog.class)))
                    .thenAnswer(call -> { logs.add(call.getArgument(0)); return null; });
            Assertions.assertTrue(service.submitOpt(options, context).isEmpty());
        }
        return logs;
    }

    @Test
    void realSubmitInsideReachesFinalAuditAndKeepsTaskAuthorizationWithoutLogin() {
        NodeInstance node = submission(NodeInfo.NODE_TYPE_OPT);
        UserInfo user = new UserInfo(); user.setUserCode("applicant");
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst("task"); options.setUserCode("applicant");
        LoginInfo forged = new LoginInfo(); forged.setLoginIp("client-forged");
        options.setLoginInfo(forged); options.setRequestIp("client-forged");
        List<OperationLog> logs = submit(WorkflowExecutionContext.builder().topUnit("tenant")
                .applicationId("app").operator(user).requestIp("192.0.2.41").build(), options);
        Assertions.assertNull(options.getLoginInfo()); Assertions.assertSame(user, options.getSessionUser());
        Assertions.assertEquals("192.0.2.41", options.getRequestIp());
        Assertions.assertEquals(1, logs.size()); Assertions.assertEquals("192.0.2.41", logs.get(0).getLoginIp());
        Assertions.assertEquals("C", node.getNodeState());
        Mockito.verify(assignees).checkTaskGrantor(node, "applicant");
        Mockito.verify(nodes).updateNodeInstWithStateCheck(node);
    }

    @Test
    void actualSessionLoginAddressStillTakesPriorityDuringNativeSubmit() {
        submission(NodeInfo.NODE_TYPE_OPT);
        UserInfo user = new UserInfo(); user.setUserCode("applicant");
        LoginInfo login = new LoginInfo(); login.setLoginIp("192.0.2.12");
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst("task"); options.setUserCode("applicant");
        List<OperationLog> logs = submit(WorkflowExecutionContext.builder().topUnit("tenant")
                .applicationId("app").operator(user).loginInfo(login).requestIp("192.0.2.41").build(), options);
        Assertions.assertSame(login, options.getLoginInfo());
        Assertions.assertEquals("192.0.2.12", logs.get(0).getLoginIp());
    }

    @Test
    void timerAutoSubmitHasNoInventedHttpAddressOrLoginRecord() {
        NodeInstance node = submission(NodeInfo.NODE_TYPE_AUTO);
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst("task"); options.setUserCode("applicant");
        LoginInfo forged = new LoginInfo(); forged.setLoginIp("client-forged");
        options.setLoginInfo(forged); options.setRequestIp("client-forged");
        List<OperationLog> logs = submit(WorkflowExecutionContext.builder().topUnit("tenant")
                .applicationId("app").system(true).build(), options);
        Assertions.assertNull(options.getLoginInfo()); Assertions.assertNull(options.getRequestIp());
        Assertions.assertNull(logs.get(0).getLoginIp()); Assertions.assertEquals("C", node.getNodeState());
        Mockito.verifyNoInteractions(assignees);
    }

    @Test
    void wrongActualTenantIsRejectedBeforeNodeOrFlowUpdate() {
        submission(NodeInfo.NODE_TYPE_OPT);
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst("task"); options.setUserCode("applicant");
        Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> service.submitOpt(options,
                WorkflowExecutionContext.builder().topUnit("foreign").applicationId("app").requestIp("192.0.2.41").build()));
        Mockito.verify(nodes, Mockito.never()).updateNodeInstWithStateCheck(ArgumentMatchers.any());
        Mockito.verify(instances, Mockito.never()).updateObject(ArgumentMatchers.any());
        Mockito.verifyNoInteractions(assignees);
    }
}
