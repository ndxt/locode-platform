package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowTransitionDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * FlowExecutionService.createInstance 端到端集成测试（Phase 3.4/3.5 安全前提）。
 *
 * <p>在 H2（MODE=MySQL）上构造最小可运行流程定义（开始 A → 业务 C → 结束 F + 2 条流转），
 * 调用 {@code flowExecutionService.createInstance(options, context)}，断言：</p>
 * <ul>
 *   <li>返回的 FlowInstance 非空，flowCode 与定义一致，instState=N</li>
 *   <li>FlowInstance 已入库（flowInstanceDao 验证）</li>
 *   <li>首节点实例已创建并入库（nodeInstanceDao 验证）</li>
 * </ul>
 *
 * <p>外部依赖：createInstance 路径在本测试只触及 WorkCalendarManager（无需数据）、
 * OperationLogCenter（异步队列，不写库）。NotificationCenter/FlowEventManager/CallDdeApi
 * 在 START 节点 + noticeType=null + 非自动节点路径下不会被触发，无需 mock。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class CreateFlowInstanceIntegrationTest {

    private static final String TOP_UNIT = "test-tenant-001";
    private static final String APPLICATION_ID = "test-app-001";
    private static final String MODULE_ID = "test-module-001";
    private static final String FLOW_CODE = "TEST_FLOW_CREATE_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String USER_CODE = "test-user-001";
    private static final String UNIT_CODE = "test-unit-001";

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

    @BeforeEach
    void setUp() {
        // 清理可能残留的数据（同 VM 内多个测试方法共享 H2）
        flowInstanceDao.deleteObjectsByProperties(new java.util.HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new java.util.HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new java.util.HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new java.util.HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new java.util.HashMap<>());
    }

    @Test
    void createInstance_endToEnd_createsFlowInstanceAndFirstNodeInstance() {
        // 1) 构造最小流程定义：A(开始) → C(业务) → F(结束)，2 条流转
        String nodeAId = "node-a-start-00000000001";
        String nodeCId = "node-c-opt-000000000002";
        String nodeFId = "node-f-end-0000000000003";
        seedMinimalFlowDefine(nodeAId, nodeCId, nodeFId);

        // 2) 构造 context 与 options
        //    必须传 loginInfo：createInstanceInside 末尾 OperationLogCenter.log 会调用 loginInfo.getLoginIp()
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(USER_CODE);
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginIp("127.0.0.1");

        UserInfo operator = new UserInfo();
        operator.setUserCode(USER_CODE);

        WorkflowExecutionContext context = WorkflowExecutionContext.builder()
            .topUnit(TOP_UNIT)
            .applicationId(APPLICATION_ID)
            .operator(operator)
            .loginInfo(loginInfo)
            .build();

        // 注意：user/unit/optName 等 fluent 方法在父类 FlowOptParamOptions 中返回父类型，
        // 链式调用会丢失 CreateFlowOptions 类型；这里用 fluent 设 flow/version，其余用 setter。
        CreateFlowOptions options = CreateFlowOptions.create()
            .flow(FLOW_CODE)
            .version(FLOW_VERSION);
        options.setUserCode(USER_CODE);
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-创建流程实例");
        options.setFlowOptId("biz-001");

        // 3) 执行
        FlowInstance instance = flowExecutionService.createInstance(options, context);

        // 4) 断言返回值
        assertNotNull(instance, "createInstance 应返回非空 FlowInstance");
        assertEquals(FLOW_CODE, instance.getFlowCode());
        assertEquals(FLOW_VERSION, instance.getFlowVersion());
        assertEquals(TOP_UNIT, instance.getTopUnit());
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, instance.getInstState(),
            "新建实例状态应为 N");
        assertEquals(USER_CODE, instance.getUserCode());
        assertEquals(UNIT_CODE, instance.getUnitCode());

        // 5) 断言 FlowInstance 已入库
        FlowInstance fromDb = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertNotNull(fromDb, "FlowInstance 应已持久化");
        assertEquals(FLOW_CODE, fromDb.getFlowCode());

        // 6) 断言首节点实例（START）已创建并入库
        List<NodeInstance> nodeInsts = nodeInstanceDao.listObjectsByProperties(
            java.util.Collections.singletonMap("flowInstId", instance.getFlowInstId()));
        assertNotNull(nodeInsts);
        assertFalse(nodeInsts.isEmpty(), "应至少创建一个首节点实例");
        boolean hasStartNode = false;
        for (NodeInstance ni : nodeInsts) {
            assertEquals(instance.getFlowInstId(), ni.getFlowInstId());
            if (nodeAId.equals(ni.getNodeId())) {
                hasStartNode = true;
                assertEquals(NodeInstance.NODE_STATE_NORMAL, ni.getNodeState(),
                    "首节点状态应为 N");
            }
        }
        assertTrue(hasStartNode, "首节点实例（A 开始）应已入库");
    }

    /**
     * 在 H2 中播种最小流程定义。
     *
     * <p>关键点：</p>
     * <ul>
     *   <li>每个节点都设 stageCode（非空），避免 submitToNextOptNode 的 else 分支
     *       试图查 stage_define 时的 NPE</li>
     *   <li>START 节点 nodeType=A，submitToNextOptNode 中 NODE_TYPE_OPT 分支不会触发
     *       人员校验，所以业务节点 C 的 roleType/roleCode 仅作为流转结构占位</li>
     *   <li>flowJsonDesc 存最小 JSON 占位（createInstance 走关联表，不走 JSON）</li>
     * </ul>
     */
    private void seedMinimalFlowDefine(String nodeAId, String nodeCId, String nodeFId) {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-创建流程");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(nodeAId);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        // 节点 A：开始
        NodeInfo nodeA = new NodeInfo();
        nodeA.setNodeId(nodeAId);
        nodeA.setFlowCode(FLOW_CODE);
        nodeA.setFlowVersion(FLOW_VERSION);
        nodeA.setNodeCode("START");
        nodeA.setNodeName("开始");
        nodeA.setNodeType(NodeInfo.NODE_TYPE_START);
        nodeA.setStageCode("S1");
        nodeA.setApplicationId(APPLICATION_ID);
        nodeA.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeA);

        // 节点 C：业务节点（roleType=GW 岗位 + roleCode 占位；createInstance 路径不会进入人员校验）
        NodeInfo nodeC = new NodeInfo();
        nodeC.setNodeId(nodeCId);
        nodeC.setFlowCode(FLOW_CODE);
        nodeC.setFlowVersion(FLOW_VERSION);
        nodeC.setNodeCode("APPROVE");
        nodeC.setNodeName("审批");
        nodeC.setNodeType(NodeInfo.NODE_TYPE_OPT);
        nodeC.setOptType(NodeInfo.OPT_RUN_TYPE_NORMAL);
        nodeC.setRoleType("GW");
        nodeC.setRoleCode("TEST_ROLE");
        nodeC.setStageCode("S1");
        nodeC.setApplicationId(APPLICATION_ID);
        nodeC.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeC);

        // 节点 F：结束
        NodeInfo nodeF = new NodeInfo();
        nodeF.setNodeId(nodeFId);
        nodeF.setFlowCode(FLOW_CODE);
        nodeF.setFlowVersion(FLOW_VERSION);
        nodeF.setNodeCode("END");
        nodeF.setNodeName("结束");
        nodeF.setNodeType(NodeInfo.NODE_TYPE_END);
        nodeF.setStageCode("S1");
        nodeF.setApplicationId(APPLICATION_ID);
        nodeF.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeF);

        // 流转 1：A → C
        FlowTransition trans1 = new FlowTransition();
        trans1.setTransId("trans-a-c-00000000000001");
        trans1.setFlowCode(FLOW_CODE);
        trans1.setFlowVersion(FLOW_VERSION);
        trans1.setTransName("开始→审批");
        trans1.setStartNodeId(nodeAId);
        trans1.setEndNodeId(nodeCId);
        flowTransitionDao.saveNewObject(trans1);

        // 流转 2：C → F
        FlowTransition trans2 = new FlowTransition();
        trans2.setTransId("trans-c-f-00000000000002");
        trans2.setFlowCode(FLOW_CODE);
        trans2.setFlowVersion(FLOW_VERSION);
        trans2.setTransName("审批→结束");
        trans2.setStartNodeId(nodeCId);
        trans2.setEndNodeId(nodeFId);
        flowTransitionDao.saveNewObject(trans2);
    }
}
