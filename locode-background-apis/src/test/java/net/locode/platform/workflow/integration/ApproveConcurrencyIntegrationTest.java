package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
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
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 审批组并发提交集成测试（先到先得口径，交叉检查 B3 修复验证）。
 *
 * <p>S 会签 2 人组，同意与拒绝并发提交。两种时序下都必须满足：</p>
 * <ul>
 *   <li>拒绝提交一定成功且整组否决（reject=end 流程置 F）；</li>
 *   <li>同意提交若成功（先到，PENDING 已落库），其 C 态实例与 agree tag 不得被
 *       后到者的兄弟收敛覆盖——先到先得：已落库结果不覆盖、不回滚；</li>
 *   <li>同意提交若失败（后到，待办已被收敛关闭），报节点状态错误且无脏写。</li>
 * </ul>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class ApproveConcurrencyIntegrationTest {

    private static final String TOP_UNIT = "test-tenant-appr-conc-001";
    private static final String APPLICATION_ID = "test-app-appr-conc-001";
    private static final String MODULE_ID = "test-module-appr-conc-001";
    private static final String FLOW_CODE = "TEST_FLOW_APPR_CONC_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String UNIT_CODE = "test-unit-appr-conc-001";

    private static final String NODE_A_ID = "node-conc-a-start-000001";
    private static final String NODE_C_ID = "node-conc-c-approve-00002";
    private static final String NODE_F_ID = "node-conc-f-end-000003";
    private static final String NODE_N2_ID = "node-conc-n2-alt-000004";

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
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;

    @BeforeEach
    void setUp() {
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDefineDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(MODULE_ID);
        stage.setStageCode("S1");
        stage.setStageName("Concurrent approval stage");
        flowStageDefineDao.saveNewObject(stage);
    }

    @Test
    void concurrentAgreeAndReject_neverOverwritesCommittedApproval() throws Exception {
        for (int round = 0; round < 3; round++) {
            setUp();
            seedFlowDefine();
            FlowInstance instance = createInstanceAndGet();
            seedGroupInstances(instance.getFlowInstId());

            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch fire = new CountDownLatch(1);
            AtomicReference<Throwable> agreeError = new AtomicReference<>();
            AtomicReference<Throwable> rejectError = new AtomicReference<>();

            Thread agreeThread = new Thread(() -> {
                ready.countDown();
                awaitLatch(fire);
                try {
                    submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");
                } catch (Throwable t) {
                    agreeError.set(t);
                }
            });
            Thread rejectThread = new Thread(() -> {
                ready.countDown();
                awaitLatch(fire);
                try {
                    submitApprover(instance.getFlowInstId(), "1.2", "u2", "reject");
                } catch (Throwable t) {
                    rejectError.set(t);
                }
            });
            agreeThread.start();
            rejectThread.start();
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            fire.countDown();
            agreeThread.join(TimeUnit.SECONDS.toMillis(30));
            rejectThread.join(TimeUnit.SECONDS.toMillis(30));

            // 拒绝提交在任何时序下都必须成功（先到直接否决；后到在最新状态上判否决）
            assertNull(rejectError.get(), "拒绝提交不应失败：" + rejectError.get());

            List<NodeInstance> all = nodeInstanceDao.listObjectsByProperties(
                    Collections.singletonMap("flowInstId", instance.getFlowInstId()));
            NodeInstance agreeInst = findByToken(all, "1.1");
            NodeInstance rejectInst = findByToken(all, "1.2");

            assertEquals(NodeInstance.NODE_STATE_COMPLETE, rejectInst.getNodeState());
            assertEquals("reject", rejectInst.getNodeOptTag());
            assertEquals(FlowInstance.FLOW_STATE_FORCE,
                    flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                    "一票否决 + end 策略应终止流程");

            if (agreeError.get() == null) {
                // 同意先到（PENDING 已落库）：后到者的兄弟收敛不得覆盖已落库的审批
                assertEquals(NodeInstance.NODE_STATE_COMPLETE, agreeInst.getNodeState(),
                        "已落库的同意不得被并发收敛覆盖为 F（先到先得核心断言）");
                assertEquals("agree", agreeInst.getNodeOptTag());
            } else {
                // 拒绝先到（组已收敛）：同意待办已被关闭，提交报状态错误且无脏写
                assertEquals(NodeInstance.NODE_STATE_FORCE, agreeInst.getNodeState());
                assertNull(agreeInst.getNodeOptTag(), "被收敛待办不应残留审批结果");
            }
        }
    }

    private static void awaitLatch(CountDownLatch latch) {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // ===================== 辅助方法（同 ApproveConvergenceIntegrationTest 模式） =====================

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

    private FlowInstance createInstanceAndGet() {
        CreateFlowOptions options = CreateFlowOptions.create().flow(FLOW_CODE).version(FLOW_VERSION);
        options.setUserCode("creator");
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-审批并发");
        options.setFlowOptId("biz-approve-conc-001");
        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance);
        return instance;
    }

    private void submitApprover(String flowInstId, String token, String userCode, String result) {
        NodeInstance target = findByToken(nodeInstanceDao.listObjectsByProperties(
                Collections.singletonMap("flowInstId", flowInstId)), token);
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(target.getNodeInstId());
        options.setUserCode(userCode);
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag(result);
        flowExecutionService.submitOpt(options, buildContext());
    }

    private void seedFlowDefine() {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-审批并发");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_A_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        seedNode(NODE_A_ID, "START", "开始", NodeInfo.NODE_TYPE_START);
        seedNode(NODE_F_ID, "END", "结束", NodeInfo.NODE_TYPE_END);
        seedNode(NODE_N2_ID, "N2", "否决后续", NodeInfo.NODE_TYPE_OPT);

        NodeInfo nodeC = new NodeInfo();
        nodeC.setNodeId(NODE_C_ID);
        nodeC.setFlowCode(FLOW_CODE);
        nodeC.setFlowVersion(FLOW_VERSION);
        nodeC.setNodeCode("APPROVE");
        nodeC.setNodeName("会签审批");
        nodeC.setNodeType(NodeInfo.NODE_TYPE_OPT);
        nodeC.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        nodeC.setRoleType("GW");
        nodeC.setRoleCode("TEST_ROLE");
        nodeC.setStageCode("S1");
        nodeC.setApplicationId(APPLICATION_ID);
        nodeC.setModuleId(MODULE_ID);
        JSONObject optParam = new JSONObject();
        JSONObject approve = new JSONObject();
        approve.put("mode", "S");
        approve.put("reject", "end");
        optParam.put("approve", approve);
        nodeC.setOptParam(optParam);
        nodeInfoDao.saveNewObject(nodeC);

        seedTransition("trans-conc-a-c-00001", "开始→审批", NODE_A_ID, NODE_C_ID, null);
        seedTransition("trans-conc-c-f-00002", "审批通过", NODE_C_ID, NODE_F_ID,
                "_approveResult == 'agree'");
        seedTransition("trans-conc-c-n2-0003", "审批否决", NODE_C_ID, NODE_N2_ID, "else");
    }

    private void seedNode(String nodeId, String nodeCode, String nodeName, String nodeType) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId);
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeCode(nodeCode);
        node.setNodeName(nodeName);
        node.setNodeType(nodeType);
        node.setStageCode("S1");
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(node);
    }

    private void seedTransition(String transId, String transName, String startNodeId, String endNodeId,
                                String condition) {
        FlowTransition trans = new FlowTransition();
        trans.setTransId(transId);
        trans.setFlowCode(FLOW_CODE);
        trans.setFlowVersion(FLOW_VERSION);
        trans.setTransName(transName);
        trans.setStartNodeId(startNodeId);
        trans.setEndNodeId(endNodeId);
        trans.setTransCondition(condition);
        flowTransitionDao.saveNewObject(trans);
    }

    /**
     * 播种审批组实例（模拟 G 多实例展开产物：token 1.1/1.2，同组令牌 "1"）。
     */
    private void seedGroupInstances(String flowInstId) {
        for (int i = 1; i <= 2; i++) {
            NodeInstance ni = new NodeInstance();
            ni.setNodeInstId("inst-conc-1-" + i);
            ni.setFlowInstId(flowInstId);
            ni.setNodeId(NODE_C_ID);
            ni.setRunToken("1." + i);
            ni.setNodeState(NodeInstance.NODE_STATE_NORMAL);
            ni.setUserCode("u" + i);
            ni.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
            ni.setUnitCode(UNIT_CODE);
            ni.setCreateTime(new Date(2000 + i));
            ni.setLastUpdateTime(new Date(2000 + i));
            nodeInstanceDao.saveNewObject(ni);
        }
    }

    private NodeInstance findByToken(List<NodeInstance> nodeInstances, String token) {
        for (NodeInstance ni : nodeInstances) {
            if (token.equals(ni.getRunToken())) {
                return ni;
            }
        }
        throw new AssertionError("未找到 token=" + token + " 的节点实例");
    }
}
