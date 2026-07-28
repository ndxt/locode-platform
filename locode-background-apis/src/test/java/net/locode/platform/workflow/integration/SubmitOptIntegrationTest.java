package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.commons.WorkflowException;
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

import java.util.Collections;
import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * FlowExecutionService.submitOpt 端到端集成测试（Phase 3.4/3.5 的核心安全前提）。
 *
 * <p>覆盖不变式：</p>
 * <ul>
 *   <li><b>正常流转</b>：createInstance → submitOpt(开始 A) → submitOpt(业务 C) → 流程结束 F</li>
 *   <li><b>不变式 3</b>：流程已完成（instState=C/F）后 submitOpt 被拒绝（抛 IncorrectNodeState）</li>
 *   <li><b>不变式 4</b>：节点已完成（nodeState=C）但流程仍在运行时，重复 submitOpt 同一节点被拒绝</li>
 * </ul>
 *
 * <p>构造的最小流程：A(开始) → C(业务) → F(结束)，2 条流转。
 * 业务节点 C 设 optType=DYNAMIC + roleType=GW：
 * <ul>
 *   <li>DYNAMIC：submitToNextOptNode 不强制解析操作人（避开 NodeUserNotFound）</li>
 *   <li>GW：submitOptInside 跳过 checkTaskGrantor 权限校验，直接采纳 options.userCode</li>
 *   <li>noticeType 留空：避免触发 NotificationCenter.sendMessage</li>
 *   <li>stageCode 非空：避免 submitToNextOptNode 进入 stage_define 查询的 NPE 分支</li>
 * </ul>
 *
 * <p>外部依赖：submitOpt 路径在本测试只触及 OperationLogCenter（异步队列，不写库）。
 * NotificationCenter/FlowEventManager/callDdeApi/flowScriptRuntime 在 C 节点 noticeType=null、
 * 非自动节点、非同步节点路径下不会被触发，无需 mock。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class SubmitOptIntegrationTest {

    private static final String TOP_UNIT = "test-tenant-submit-001";
    private static final String APPLICATION_ID = "test-app-submit-001";
    private static final String MODULE_ID = "test-module-submit-001";
    private static final String FLOW_CODE = "TEST_FLOW_SUBMIT_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String USER_CODE = "test-user-submit-001";
    private static final String UNIT_CODE = "test-unit-submit-001";

    private static final String NODE_A_ID = "node-submit-a-start-000001";
    private static final String NODE_C_ID = "node-submit-c-opt-000002";
    private static final String NODE_F_ID = "node-submit-f-end-000003";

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
        // 清理同 VM 内多个测试方法共享 H2 的残留数据
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
    }

    /**
     * 正常流转第一步：submitOpt 开始节点 A → 流转到业务节点 C。
     * 断言 A 节点实例状态变为完成（C），C 节点实例被创建且状态为正常（N）。
     */
    @Test
    void submitOpt_startNode_advancesToBusinessNodeAndCreatesIt() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());
        assertNotNull(nodeA, "createInstance 应创建首节点实例 A");
        assertEquals(NODE_A_ID, nodeA.getNodeId(), "首节点应为 A");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeA.getNodeState(),
            "新建首节点状态应为 N");

        // 提交 A
        SubmitOptOptions opt = buildSubmitOptions(nodeA.getNodeInstId());
        List<String> nextNodeInsts = flowExecutionService.submitOpt(opt, buildContext());

        // 断言返回下一节点（C）实例ID列表
        assertNotNull(nextNodeInsts);
        assertFalse(nextNodeInsts.isEmpty(), "submitOpt(A) 应返回下一节点实例ID");

        // A 节点应已完成
        NodeInstance nodeAAfter = nodeInstanceDao.getObjectById(nodeA.getNodeInstId());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, nodeAAfter.getNodeState(),
            "提交后 A 节点状态应为 C");
        assertEquals(USER_CODE, nodeAAfter.getLastUpdator(),
            "A 节点 lastUpdator 应为提交人");

        // C 节点实例应已创建且状态为 N
        List<NodeInstance> allNodeInsts = nodeInstanceDao.listObjectsByProperties(
            Collections.singletonMap("flowInstId", instance.getFlowInstId()));
        NodeInstance nodeC = null;
        for (NodeInstance ni : allNodeInsts) {
            if (NODE_C_ID.equals(ni.getNodeId())) {
                nodeC = ni;
            }
        }
        assertNotNull(nodeC, "submitOpt(A) 后应创建 C 节点实例");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeC.getNodeState(),
            "新建的 C 节点状态应为 N");
        // DYNAMIC 节点的 taskAssigned 应为 DYNAMIC
        assertEquals(NodeInstance.TASK_ASSIGN_TYPE_DYNAMIC, nodeC.getTaskAssigned(),
            "DYNAMIC 业务节点的 taskAssigned 应为 D");

        // 返回的下一节点实例ID应指向新创建的 C 节点实例
        assertTrue(nextNodeInsts.contains(nodeC.getNodeInstId()),
            "submitOpt(A) 返回的节点实例ID应包含新创建的 C 节点实例ID");

        // 流程实例仍应为运行中（N）
        FlowInstance flowInstAfter = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, flowInstAfter.getInstState(),
            "提交 A 后流程实例状态应仍为 N");
    }

    /**
     * 正常流转完整路径：submitOpt(A) → submitOpt(C) → 流程结束（F）。
     * 断言 submitOpt(C) 返回 ["0"]（流程结束信号），flowInst.instState=C，
     * A/C/F 三个节点实例均为完成状态。
     */
    @Test
    void submitOpt_businessNode_completesFlowToEnd() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());

        // step1：提交 A
        List<String> afterA = flowExecutionService.submitOpt(buildSubmitOptions(nodeA.getNodeInstId()), buildContext());
        assertFalse(afterA.isEmpty(), "submitOpt(A) 应返回下一节点实例ID");
        String nodeCInstId = afterA.iterator().next();

        // step2：提交 C —— 这里 C 的 roleType=GW，submitOptInside 跳过 checkTaskGrantor，
        // 直接采纳 options.userCode 作为操作人；流转到 F 触发 endFlowInstance。
        SubmitOptOptions submitC = buildSubmitOptions(nodeCInstId);
        List<String> afterC = flowExecutionService.submitOpt(submitC, buildContext());

        // 断言返回 ["0"]：submitToNextNode 对 END 节点返回 CollectionsOpt.createList("0")
        assertNotNull(afterC);
        assertEquals(1, afterC.size(), "submitOpt(C) 路由到结束节点应仅返回一个标识");
        assertEquals("0", afterC.get(0), "submitOpt(C) 应返回 \"0\" 表示流程结束");

        // 流程实例状态应为完成（C）
        FlowInstance flowInstAfter = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE, flowInstAfter.getInstState(),
            "提交 C 到结束节点后流程实例状态应为 C");

        // 所有节点实例应均为完成状态
        List<NodeInstance> allNodeInsts = nodeInstanceDao.listObjectsByProperties(
            Collections.singletonMap("flowInstId", instance.getFlowInstId()));
        assertFalse(allNodeInsts.isEmpty());
        boolean hasA = false, hasC = false, hasF = false;
        for (NodeInstance ni : allNodeInsts) {
            assertEquals(NodeInstance.NODE_STATE_COMPLETE, ni.getNodeState(),
                "流程完成后所有节点实例状态应为 C：" + ni.getNodeId());
            if (NODE_A_ID.equals(ni.getNodeId())) hasA = true;
            if (NODE_C_ID.equals(ni.getNodeId())) hasC = true;
            if (NODE_F_ID.equals(ni.getNodeId())) hasF = true;
        }
        assertTrue(hasA, "应存在 A 节点实例");
        assertTrue(hasC, "应存在 C 节点实例");
        assertTrue(hasF, "应存在 F（结束）节点实例——由 endFlowInstance 创建");
    }

    /**
     * <b>不变式 3</b>：流程已完成（instState=C/F）后 submitOpt 必须被拒绝。
     *
     * <p>构造方式：createInstance 后手动将 flowInst.instState 改为 C（模拟已完成流程），
     * 此时首节点 A 仍是 N，但流程层面已结束。submitOptInside 第 1270 行的
     * {@code !flowInst.checkIsInRunning()} 应首先命中并抛 IncorrectNodeState。</p>
     */
    @Test
    void submitOpt_onCompletedFlow_throwsIncorrectNodeState_invariant3() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());

        // 手动将流程置为完成状态（C），模拟一个已结束的流程；
        // 节点 A 仍为 N，从而隔离出"流程级"不变式
        instance.setInstState(FlowInstance.FLOW_STATE_COMPLETE);
        flowInstanceDao.updateObject(instance);

        SubmitOptOptions opt = buildSubmitOptions(nodeA.getNodeInstId());
        ObjectException ex = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(opt, buildContext()),
            "已完成流程上 submitOpt 应抛 ObjectException");
        assertEquals(WorkflowException.IncorrectNodeState, ex.getExceptionCode(),
            "不变式 3：错误码应为 IncorrectNodeState(654)，实际=" + ex.getExceptionCode());

        // 同样验证 F（强制结束）状态
        instance.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updateObject(instance);
        ObjectException exF = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(opt, buildContext()),
            "强制结束(F)状态的流程上 submitOpt 应抛 ObjectException");
        assertEquals(WorkflowException.IncorrectNodeState, exF.getExceptionCode(),
            "不变式 3（F 态）：错误码应为 IncorrectNodeState(654)");
    }

    /**
     * <b>不变式 4</b>：同一节点重复 submitOpt 必须被拒绝。
     *
     * <p>构造方式：submitOpt(A) 后 A 节点状态变为 C（完成），但流程实例仍为 N（因为 C 已激活）。
     * 再次 submitOpt(A) 时，submitOptInside 第 1270 行的
     * {@code !nodeInst.checkIsInRunning()} 应命中（nodeState=C 不在 N/W/T 中）并抛异常，
     * 从而隔离出"节点级"不变式。</p>
     */
    @Test
    void submitOpt_onCompletedNode_throwsIncorrectNodeState_invariant4() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());

        // 第一次提交 A —— 正常通过
        List<String> afterA = flowExecutionService.submitOpt(buildSubmitOptions(nodeA.getNodeInstId()), buildContext());
        assertFalse(afterA.isEmpty(), "首次 submitOpt(A) 应成功并返回下一节点实例ID");

        // 此时 A 节点状态应为 C，但流程仍为 N
        NodeInstance nodeAAfter = nodeInstanceDao.getObjectById(nodeA.getNodeInstId());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, nodeAAfter.getNodeState(),
            "首次提交后 A 节点应为 C");
        FlowInstance flowInstAfter = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, flowInstAfter.getInstState(),
            "流程实例仍应为 N（C 节点已激活）");

        // 重复 submitOpt(A) —— 必须被拒绝
        SubmitOptOptions dupOpt = buildSubmitOptions(nodeA.getNodeInstId());
        ObjectException ex = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(dupOpt, buildContext()),
            "对已完成节点重复 submitOpt 应抛 ObjectException");
        assertEquals(WorkflowException.IncorrectNodeState, ex.getExceptionCode(),
            "不变式 4：错误码应为 IncorrectNodeState(654)，实际=" + ex.getExceptionCode());
    }

    // ===================== 辅助方法 =====================

    private WorkflowExecutionContext buildContext() {
        // submitOptInside 末尾 OperationLogCenter.log 会调用 loginInfo.getLoginIp()，必须非空
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(USER_CODE);
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginIp("127.0.0.1");

        UserInfo operator = new UserInfo();
        operator.setUserCode(USER_CODE);

        return WorkflowExecutionContext.builder()
            .topUnit(TOP_UNIT)
            .applicationId(APPLICATION_ID)
            .operator(operator)
            .loginInfo(loginInfo)
            .build();
    }

    private SubmitOptOptions buildSubmitOptions(String nodeInstId) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(USER_CODE);
        options.setUnitCode(UNIT_CODE);
        return options;
    }

    private FlowInstance createInstanceAndGet() {
        CreateFlowOptions options = CreateFlowOptions.create()
            .flow(FLOW_CODE)
            .version(FLOW_VERSION);
        options.setUserCode(USER_CODE);
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-提交流程");
        options.setFlowOptId("biz-submit-001");

        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance, "createInstance 应返回非空 FlowInstance");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, instance.getInstState(),
            "新建实例状态应为 N");
        return instance;
    }

    private NodeInstance findFirstNodeInstance(String flowInstId) {
        List<NodeInstance> nodeInsts = nodeInstanceDao.listObjectsByProperties(
            Collections.singletonMap("flowInstId", flowInstId));
        assertNotNull(nodeInsts);
        assertFalse(nodeInsts.isEmpty(), "应至少存在一个首节点实例");
        // 首节点为 A（START）
        for (NodeInstance ni : nodeInsts) {
            if (NODE_A_ID.equals(ni.getNodeId())) {
                return ni;
            }
        }
        throw new AssertionError("未找到首节点 A 的实例");
    }

    /**
     * 播种 A(开始) → C(业务) → F(结束) 流程定义。
     *
     * <p>业务节点 C 关键设置：</p>
     * <ul>
     *   <li>optType=DYNAMIC：submitToNextOptNode 不强制解析操作人，避免 NodeUserNotFound</li>
     *   <li>roleType=GW：submitOptInside 跳过 checkTaskGrantor，直接采纳 options.userCode</li>
     *   <li>noticeType 不设（null）：避免触发 NotificationCenter.sendMessage</li>
     *   <li>stageCode 非空：避免 submitToNextOptNode 的 stage_define 查询 NPE</li>
     * </ul>
     */
    private void seedFlowDefine() {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-提交流程");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_A_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        // 节点 A：开始
        NodeInfo nodeA = new NodeInfo();
        nodeA.setNodeId(NODE_A_ID);
        nodeA.setFlowCode(FLOW_CODE);
        nodeA.setFlowVersion(FLOW_VERSION);
        nodeA.setNodeCode("START");
        nodeA.setNodeName("开始");
        nodeA.setNodeType(NodeInfo.NODE_TYPE_START);
        nodeA.setStageCode("S1");
        nodeA.setApplicationId(APPLICATION_ID);
        nodeA.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeA);

        // 节点 C：业务节点
        // optType=DYNAMIC + roleType=GW：解析操作人时不报错，submitOpt 时跳过权限校验
        NodeInfo nodeC = new NodeInfo();
        nodeC.setNodeId(NODE_C_ID);
        nodeC.setFlowCode(FLOW_CODE);
        nodeC.setFlowVersion(FLOW_VERSION);
        nodeC.setNodeCode("APPROVE");
        nodeC.setNodeName("审批");
        nodeC.setNodeType(NodeInfo.NODE_TYPE_OPT);
        nodeC.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        nodeC.setRoleType("GW");
        nodeC.setRoleCode("TEST_ROLE");
        nodeC.setStageCode("S1");
        nodeC.setApplicationId(APPLICATION_ID);
        nodeC.setModuleId(MODULE_ID);
        // noticeType 故意留空：submitToNextOptNode 中 NODE_NOTICE_TYPE_DEFAULT.equals(null) 为 false，
        // 不会触发 notificationCenter.sendMessage
        nodeInfoDao.saveNewObject(nodeC);

        // 节点 F：结束
        NodeInfo nodeF = new NodeInfo();
        nodeF.setNodeId(NODE_F_ID);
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
        trans1.setTransId("trans-submit-a-c-00001");
        trans1.setFlowCode(FLOW_CODE);
        trans1.setFlowVersion(FLOW_VERSION);
        trans1.setTransName("开始→审批");
        trans1.setStartNodeId(NODE_A_ID);
        trans1.setEndNodeId(NODE_C_ID);
        flowTransitionDao.saveNewObject(trans1);

        // 流转 2：C → F
        FlowTransition trans2 = new FlowTransition();
        trans2.setTransId("trans-submit-c-f-00002");
        trans2.setFlowCode(FLOW_CODE);
        trans2.setFlowVersion(FLOW_VERSION);
        trans2.setTransName("审批→结束");
        trans2.setStartNodeId(NODE_C_ID);
        trans2.setEndNodeId(NODE_F_ID);
        flowTransitionDao.saveNewObject(trans2);
    }
}
