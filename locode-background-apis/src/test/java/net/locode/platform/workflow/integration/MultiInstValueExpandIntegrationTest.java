package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * V 变量型多实例路由展开端到端集成测试（A3-3，workflow-approve-mode-plan §4.5）。
 *
 * <p>拓扑：P(首环节，GW 动态) → MV(G 路由型，multiInstType=V，multiInstParam=变量名)
 * → C(动态业务节点) → F(结束)。变量在 createInstance 时经 CreateFlowOptions.variables
 * 挂全局层（token T），P 提交后按变量值有序逐人展开（子令牌 T.1/T.2，cu_ 变量 +
 * 办理人锁定）。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class MultiInstValueExpandIntegrationTest {

    private static final String TOP_UNIT = "test-tenant-miv-001";
    private static final String APPLICATION_ID = "test-app-miv-001";
    private static final String MODULE_ID = "test-module-miv-001";
    private static final String FLOW_CODE = "TEST_FLOW_MIV_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String UNIT_CODE = "test-unit-miv-001";

    private static final String NODE_P_ID = "node-miv-p-first-000001";
    private static final String NODE_MV_ID = "node-miv-mv-router-0002";
    private static final String NODE_C_ID = "node-miv-c-branch-000003";
    private static final String NODE_F_ID = "node-miv-f-end-000004";

    @Autowired
    private FlowExecutionService flowExecutionService;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private NodeInfoDao nodeInfoDao;
    @Autowired
    private FlowTransitionDao flowTransitionDao;
    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private FlowVariableDao flowVariableDao;

    @BeforeEach
    void setUp() {
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
    }

    /**
     * V 型正常展开：变量 "u1,u2,u3" → 三个子令牌实例（T.1/T.2/T.3），
     * 每实例锁定对应办理人并保存 cu_USERLIST 变量，顺序与变量列表一致。
     */
    @Test
    void valueVar_expandsPerUserInOrder() {
        seedFlowDefine();
        FlowInstance instance = createInstance(Map.of("userList", "u1,u2,u3"));
        submitFirst(instance.getFlowInstId());

        List<NodeInstance> branches = listBranchInstances(instance.getFlowInstId());
        assertEquals(3, branches.size(), "应按变量值逐人展开 3 个实例");
        // 展开顺序与变量列表一致（T.1→u1、T.2→u2、T.3→u3）
        for (NodeInstance ni : branches) {
            int seq = Integer.parseInt(ni.getRunToken().substring(ni.getRunToken().lastIndexOf('.') + 1));
            assertEquals("u" + seq, ni.getUserCode(), "子令牌顺序应与变量列表顺序一致");
            assertEquals(NodeInstance.NODE_STATE_NORMAL, ni.getNodeState());
            assertEquals("u" + seq, flowVariableDao.getFlowVariableById(
                    instance.getFlowInstId(), ni.getRunToken(), "cu_USERLIST").getVarValue(),
                    "每个子令牌应保存 cu_<nodeCode> 持久变量");
        }
    }

    /**
     * V 型变量缺失：multiInstParam 指向的变量为空 → 提交抛 657（NoValueForMultiInst），
     * 不产生任何分支实例。
     */
    @Test
    void valueVar_missingVariableThrows657() {
        seedFlowDefine();
        FlowInstance instance = createInstance(null);

        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> submitFirst(instance.getFlowInstId()));
        assertEquals(WorkflowException.NoValueForMultiInst, thrown.getExceptionCode());
        assertTrue(listBranchInstances(instance.getFlowInstId()).isEmpty(), "失败不得产生分支实例");
    }

    // ===================== 辅助方法 =====================

    private WorkflowExecutionContext buildContext() {
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode("approver");
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginIp("127.0.0.1");
        UserInfo operator = new UserInfo();
        operator.setUserCode("approver");
        return WorkflowExecutionContext.builder()
                .topUnit(TOP_UNIT)
                .applicationId(APPLICATION_ID)
                .operator(operator)
                .loginInfo(loginInfo)
                .build();
    }

    private FlowInstance createInstance(Map<String, Object> variables) {
        CreateFlowOptions options = CreateFlowOptions.create().flow(FLOW_CODE).version(FLOW_VERSION);
        options.setUserCode("creator");
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-V型展开");
        options.setFlowOptId("biz-miv-001");
        if (variables != null) {
            options.setVariables(new HashMap<>(variables));
        }
        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance);
        return instance;
    }

    private void submitFirst(String flowInstId) {
        String firstInstId = null;
        for (NodeInstance ni : nodeInstanceDao.listObjectsByProperties(
                Collections.singletonMap("flowInstId", flowInstId))) {
            if (NODE_P_ID.equals(ni.getNodeId())) {
                firstInstId = ni.getNodeInstId();
            }
        }
        assertNotNull(firstInstId, "未找到首环节实例");
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(firstInstId);
        options.setUserCode("creator");
        options.setUnitCode(UNIT_CODE);
        flowExecutionService.submitOpt(options, buildContext());
    }

    private void seedFlowDefine() {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-V型展开");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_P_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        seedOptNode(NODE_P_ID, "FIRST", "首环节");
        // 分支业务节点为静态型（非动态）：lockOptUser 展开产物 optUsers 唯一人 → 锁定 userCode
        seedStaticOptNode(NODE_C_ID, "BRANCH", "分支业务");
        seedEndNode();

        // MV 路由节点：nodeType=R + optType=G（多实例），multiInstType=V 按变量逐人展开
        NodeInfo nodeMv = new NodeInfo();
        nodeMv.setNodeId(NODE_MV_ID);
        nodeMv.setFlowCode(FLOW_CODE);
        nodeMv.setFlowVersion(FLOW_VERSION);
        nodeMv.setNodeCode("USERLIST");
        nodeMv.setNodeName("按变量逐人展开");
        nodeMv.setNodeType(NodeInfo.NODE_TYPE_ROUTE);
        nodeMv.setOptType(NodeInfo.ROUTER_TYPE_MULTI_INST);
        nodeMv.setMultiInstType(NodeInfo.ROUTER_MULTI_TYPE_VALUE);
        nodeMv.setMultiInstParam("userList");
        nodeMv.setStageCode("S1");
        nodeMv.setApplicationId(APPLICATION_ID);
        nodeMv.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeMv);

        seedTransition("trans-miv-p-mv-0001", "首环节→路由", NODE_P_ID, NODE_MV_ID);
        seedTransition("trans-miv-mv-c-0002", "路由→分支", NODE_MV_ID, NODE_C_ID);
        seedTransition("trans-miv-c-f-0003", "分支→结束", NODE_C_ID, NODE_F_ID);
    }

    private void seedOptNode(String nodeId, String nodeCode, String nodeName) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId);
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeCode(nodeCode);
        node.setNodeName(nodeName);
        node.setNodeType(NodeInfo.NODE_TYPE_OPT);
        node.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        node.setRoleType("GW");
        node.setRoleCode("TEST_ROLE");
        node.setStageCode("S1");
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(node);
    }

    /** 静态业务节点：无角色配置，人员由展开链路 lockOptUser 唯一 optUsers 锁定 */
    private void seedStaticOptNode(String nodeId, String nodeCode, String nodeName) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId);
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeCode(nodeCode);
        node.setNodeName(nodeName);
        node.setNodeType(NodeInfo.NODE_TYPE_OPT);
        node.setStageCode("S1");
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(node);
    }

    private void seedEndNode() {
        NodeInfo node = new NodeInfo();
        node.setNodeId(NODE_F_ID);
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeCode("END");
        node.setNodeName("结束");
        node.setNodeType(NodeInfo.NODE_TYPE_END);
        node.setStageCode("S1");
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(node);
    }

    private void seedTransition(String transId, String transName, String startNodeId, String endNodeId) {
        FlowTransition trans = new FlowTransition();
        trans.setTransId(transId);
        trans.setFlowCode(FLOW_CODE);
        trans.setFlowVersion(FLOW_VERSION);
        trans.setTransName(transName);
        trans.setStartNodeId(startNodeId);
        trans.setEndNodeId(endNodeId);
        flowTransitionDao.saveNewObject(trans);
    }

    private List<NodeInstance> listBranchInstances(String flowInstId) {
        return nodeInstanceDao.listObjectsByProperties(Collections.singletonMap("flowInstId", flowInstId))
                .stream().filter(ni -> NODE_C_ID.equals(ni.getNodeId())).toList();
    }
}
