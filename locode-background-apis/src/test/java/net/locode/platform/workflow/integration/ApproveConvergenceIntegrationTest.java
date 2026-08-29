package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 审批节点声明式收敛端到端集成测试（A2，workflow-approve-mode-plan §4.3）。
 *
 * <p>覆盖收敛钩子的三类行为与拒绝策略：</p>
 * <ul>
 *   <li>S 会签：1/3 同意 → 组未定不流转；第 2 人 reject → 立即否决（兄弟待办消失）；
 *       全员同意 → 条件出口线（_approveResult == 'agree'）流转到结束节点；</li>
 *   <li>O 或签：任一同意 → 通过并关闭兄弟；</li>
 *   <li>拒绝策略 toPrev：回上一环节（复制旧实例 + 新建 NORMAL 实例）。</li>
 * </ul>
 *
 * <p>构造方式：A(开始)→C(审批，双出口线)→F(结束，通过线)/N2(否决线 else)。
 * G 多实例展开的组实例（token 1.1/1.2/1.3）直接手工插入——审批收敛按
 * "同 nodeId + 同组令牌"聚合，与 G 展开产物等效，避开 H2 环境的人员解析依赖。
 * C 节点 optType=DYNAMIC + roleType=GW：跳过 checkTaskGrantor（同 SubmitOptIntegrationTest）。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class ApproveConvergenceIntegrationTest {

    private static final String TOP_UNIT = "test-tenant-approve-001";
    private static final String APPLICATION_ID = "test-app-approve-001";
    private static final String MODULE_ID = "test-module-approve-001";
    private static final String FLOW_CODE = "TEST_FLOW_APPROVE_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String UNIT_CODE = "test-unit-approve-001";

    private static final String NODE_A_ID = "node-appr-a-start-000001";
    private static final String NODE_C_ID = "node-appr-c-approve-00002";
    private static final String NODE_F_ID = "node-appr-f-end-000003";
    private static final String NODE_N2_ID = "node-appr-n2-alt-000004";
    private static final String NODE_P_ID = "node-appr-p-prev-000005";

    @Autowired
    private FlowExecutionService flowExecutionService;
    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;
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
    private net.locode.platform.framework.notification.NotificationCenter notificationCenter;
    @Autowired
    private UserTaskListDao userTaskListDao;

    /** 捕获通知发送（E-2 被收敛人"无需审批"通知验证） */
    private final List<String> notifiedReceivers = new ArrayList<>();

    @BeforeEach
    void setUp() {
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
        notifiedReceivers.clear();
        notificationCenter.registerMessageSender("test-recording",
                (net.locode.platform.framework.notification.MessageSender) (sender, receiver, message) -> {
                    notifiedReceivers.add(receiver);
                    return net.locode.platform.framework.common.ResponseData.makeSuccessResponse();
                });
        notificationCenter.setDefaultSendType("test-recording");
    }

    /**
     * S 会签 1/3 同意：组未收敛——本实例正常完成但整组不流转，
     * 无后续节点实例产生，流程仍运行中。
     */
    @Test
    void countersign_oneOfThreeAgree_groupStaysPending() {
        seedFlowDefine("S", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");

        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        assertEquals(1 + 1 + 3, all.size(), "未收敛不得产生任何后续节点实例");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "组未收敛流程应仍在运行");
        // 其余两人待办不受影响
        assertEquals(NodeInstance.NODE_STATE_NORMAL, findByToken(all, "1.2").getNodeState());
        assertEquals(NodeInstance.NODE_STATE_NORMAL, findByToken(all, "1.3").getNodeState());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, findByToken(all, "1.1").getNodeState());
    }

    /**
     * S 会签第 2 人拒绝（reject=end）：立即整组否决——流程置 F，
     * 第 3 人待办立即消失（置 F 且无审批 tag）。
     */
    @Test
    void countersign_secondReject_closesRemainingSiblingsAndForcesFlow() {
        seedFlowDefine("S", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");
        submitApprover(instance.getFlowInstId(), "1.2", "u2", "reject");

        assertEquals(FlowInstance.FLOW_STATE_FORCE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "一票否决 + end 策略应终止流程");
        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        NodeInstance third = findByToken(all, "1.3");
        assertEquals(NodeInstance.NODE_STATE_FORCE, third.getNodeState(),
                "第 3 人待办应被强制关闭");
        assertNull(third.getNodeOptTag(), "被收敛实例自身无 tag——与同意完成天然可区分");
        assertNull(third.getNodeOptDesc());
    }

    /**
     * S 会签全员同意：组收敛通过——结论变量仅落全局层副本
     * _approveResult_&lt;nodeCode&gt;（M1 新口径：组令牌层裸名 _approveResult 不落库，
     * 防多组共享令牌层互相覆盖；出口线即时求值走 innerVariable，不受影响），
     * 出口走条件命中线（_approveResult == 'agree'）到达结束节点，流程完成。
     */
    @Test
    void countersign_allAgree_flowsThroughConditionalPassExit() {
        seedFlowDefine("S", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");
        submitApprover(instance.getFlowInstId(), "1.2", "u2", "agree");
        List<String> afterLast = submitApprover(instance.getFlowInstId(), "1.3", "u3", "agree");

        // 末人提交收敛通过：流转到 F 结束节点（返回 "0" 流程结束信号）
        assertEquals(Collections.singletonList("0"), afterLast, "组收敛通过应经通过线流转至结束节点");
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());

        // 结论变量（M1 新口径）：组令牌层裸名不落库，仅全局层 nodeCode 副本
        assertNull(flowVariableDao.getFlowVariableById(instance.getFlowInstId(), "1", "_approveResult"),
                "裸名 _approveResult 不得落库——多组共享组令牌层会互相覆盖（M1）");
        assertEquals("agree", flowVariableDao.getFlowVariableById(
                instance.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL, "_approveResult_APPROVE").getVarValue(),
                "全局层副本 _approveResult_<nodeCode> 应写入 agree");

        // nodeList 出参应带审批汇总（A2-6）
        List<NodeInstance> nodeList = flowRuntimeQueryService.listFlowInstNodes(instance.getFlowInstId());
        boolean summaryFound = false;
        for (NodeInstance ni : nodeList) {
            JSONObject optParams = ni.getOptParamsJson();
            if (optParams != null && optParams.getJSONObject("approveSummary") != null) {
                summaryFound = true;
                assertEquals(3, optParams.getJSONObject("approveSummary").getIntValue("agreeCount"));
                assertEquals(3, optParams.getJSONObject("approveSummary").getIntValue("total"));
            }
        }
        assertTrue(summaryFound, "审批节点 nodeList 出参应含 approveSummary");
    }

    /**
     * O 或签第 1 人同意：任一 agree 即通过——兄弟待办立即收敛（置 F 无 tag），
     * 流程经通过线结束。
     */
    @Test
    void orSign_firstAgree_passesAndClosesSiblings() {
        seedFlowDefine("O", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        List<String> afterFirst = submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");

        assertEquals(Collections.singletonList("0"), afterFirst, "或签首人同意即应收敛通过流转结束");
        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        NodeInstance second = findByToken(all, "1.2");
        NodeInstance third = findByToken(all, "1.3");
        assertEquals(NodeInstance.NODE_STATE_FORCE, second.getNodeState(), "或签通过后兄弟待办应关闭");
        assertNull(second.getNodeOptTag());
        assertEquals(NodeInstance.NODE_STATE_FORCE, third.getNodeState());
    }

    /**
     * S 会签拒绝策略 toPrev：否决后回上一环节——复用 resetFlowToThisNode
     * "复制旧实例 + 新建 NORMAL 实例"，上一环节出现新的待办实例。
     */
    @Test
    void countersign_rejectWithToPrev_rollsBackToPrevNode() {
        seedFlowDefine("S", null, "toPrev");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 2);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "reject");

        // 上一环节（P）被重开：出现新的 N 态 P 实例，原 P 实例保持已完成
        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        long activePrev = all.stream()
                .filter(ni -> NODE_P_ID.equals(ni.getNodeId())
                        && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState()))
                .count();
        assertEquals(1, activePrev, "toPrev 应为上一环节新建一个待办实例");
        NodeInstance sibling = findByToken(all, "1.2");
        assertEquals(NodeInstance.NODE_STATE_FORCE, sibling.getNodeState(), "组内兄弟待办应已关闭");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "toPrev 回退后流程应回到运行态");
    }

    /**
     * 减签兼容（R1，交叉检查 B1 修复）：管理员强制关闭的待办（F 无 tag）不计入
     * pending——S 会签 3 人减签 1 人，其余 2 人全同意即收敛通过。
     */
    @Test
    void countersign_adminClosedSibling_notCountedAsPending_converges() {
        seedFlowDefine("S", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        // 减签：管理员强制关闭 1.2 待办（F 无 tag，同 updateNodeState 效果）
        NodeInstance canceled = findByToken(listNodeInstances(instance.getFlowInstId()), "1.2");
        canceled.setNodeState(NodeInstance.NODE_STATE_FORCE);
        nodeInstanceDao.updateObject(canceled);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");
        List<String> afterLast = submitApprover(instance.getFlowInstId(), "1.3", "u3", "agree");

        assertEquals(Collections.singletonList("0"), afterLast,
                "减签后其余人全同意应收敛通过（被关闭实例不得阻塞判定）");
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    /**
     * 减签兼容（R1）：O 或签减签 1 人，其余全拒应判否决（被关闭实例不计 pending，
     * 不会永远悬在未定态）。
     */
    @Test
    void orSign_adminClosedSibling_allOthersReject_vetoes() {
        seedFlowDefine("O", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        NodeInstance canceled = findByToken(listNodeInstances(instance.getFlowInstId()), "1.2");
        canceled.setNodeState(NodeInstance.NODE_STATE_FORCE);
        nodeInstanceDao.updateObject(canceled);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "reject");
        submitApprover(instance.getFlowInstId(), "1.3", "u3", "reject");

        assertEquals(FlowInstance.FLOW_STATE_FORCE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "减签后其余人全拒应判否决（reject=end 流程终止）");
    }

    /**
     * 提交约束（R5，交叉检查 B5）：审批节点交互式提交必须携带审批结果枚举——
     * 空白提交被 667 拒绝且待办不被消费；approve.allowBlankSubmit=true 放行。
     */
    @Test
    void blankSubmit_onApproveNode_rejectedUnlessAllowed() {
        seedFlowDefine("S", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 2);

        NodeInstance target = findByToken(listNodeInstances(instance.getFlowInstId()), "1.1");
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(target.getNodeInstId());
        options.setUserCode("u1");
        options.setUnitCode(UNIT_CODE);
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> flowExecutionService.submitOpt(options, buildContext()));
        assertEquals(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                thrown.getExceptionCode());
        assertEquals(NodeInstance.NODE_STATE_NORMAL,
                nodeInstanceDao.getObjectById(target.getNodeInstId()).getNodeState(),
                "校验失败的提交不得消费审批待办");

        // allowBlankSubmit=true 放行无结论提交（自定义页面逃生门）
        setUp();
        JSONObject extra = new JSONObject();
        extra.put("allowBlankSubmit", true);
        seedFlowDefine("S", null, "end", extra);
        FlowInstance instance2 = createInstanceAndGet();
        seedGroupInstances(instance2.getFlowInstId(), seedPrevNode(instance2.getFlowInstId()), 2);
        NodeInstance target2 = findByToken(listNodeInstances(instance2.getFlowInstId()), "1.1");
        SubmitOptOptions options2 = SubmitOptOptions.create().nodeInst(target2.getNodeInstId());
        options2.setUserCode("u1");
        options2.setUnitCode(UNIT_CODE);
        flowExecutionService.submitOpt(options2, buildContext());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE,
                nodeInstanceDao.getObjectById(target2.getNodeInstId()).getNodeState(),
                "allowBlankSubmit=true 应放行无结论提交");
    }

    /**
     * 拒绝必填意见（E2/R5）：approve.opinionRequired=true 时 reject 无意见被 668
     * 拒绝；带意见可正常否决。
     */
    @Test
    void rejectWithoutOpinion_opinionRequired_rejected() {
        JSONObject extra = new JSONObject();
        extra.put("opinionRequired", true);
        seedFlowDefine("S", null, "end", extra);
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 2);

        NodeInstance target = findByToken(listNodeInstances(instance.getFlowInstId()), "1.1");
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(target.getNodeInstId());
        options.setUserCode("u1");
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag("reject");
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> flowExecutionService.submitOpt(options, buildContext()));
        assertEquals(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                thrown.getExceptionCode());
        assertEquals(NodeInstance.NODE_STATE_NORMAL,
                nodeInstanceDao.getObjectById(target.getNodeInstId()).getNodeState(),
                "缺意见的拒绝不得消费审批待办");

        // 带意见拒绝 → 正常否决（end 流程终止）
        options.setNodeOptDesc("材料不全，退回补充");
        flowExecutionService.submitOpt(options, buildContext());
        assertEquals(FlowInstance.FLOW_STATE_FORCE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    /**
     * 被收敛人通知（增强批 E-2）：noticeType=R 的 S 会签，第 2 人否决收敛后，
     * 第 3 人的待办被取消——应收到"无需审批"旁路通知（结果通知与取消通知同开关联动）。
     */
    @Test
    void cancelNotice_closedSiblingUserNotified() {
        seedFlowDefine("S", null, "end");
        NodeInfo nodeC = nodeInfoDao.getObjectById(NODE_C_ID);
        nodeC.setNoticeType(NodeInfo.NODE_NOTICE_TYPE_RESULT);
        nodeInfoDao.updateObject(nodeC);
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");
        submitApprover(instance.getFlowInstId(), "1.2", "u2", "reject");

        assertTrue(notifiedReceivers.contains("u3"),
                "被收敛的第 3 人应收到无需审批通知，实际通知人：" + notifiedReceivers);
    }

    /**
     * 出口线 nodeCode 口径（增强批 E-4）：通过线条件用 `_approveResult_APPROVE`
     * （与下游消费同一写法）也能命中——钩子内 innerVariable 同步注册了 nodeCode 形式。
     */
    @Test
    void countersign_passExitWithNodeCodeCondition_works() {
        seedFlowDefine("S", null, "end");
        FlowTransition passLine = flowTransitionDao.getObjectById("trans-appr-c-f-00002");
        passLine.setTransCondition("_approveResult_APPROVE == 'agree'");
        flowTransitionDao.updateObject(passLine);
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 2);

        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");
        List<String> afterLast = submitApprover(instance.getFlowInstId(), "1.2", "u2", "agree");

        assertEquals(Collections.singletonList("0"), afterLast,
                "nodeCode 形式条件应命中通过线流转至结束节点");
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    /**
     * 待办/已办审批信息增强（增强批 E-3）：待办行透出 approveMode 与组进度
     * （agree/pending 计数，"会签 1/3"徽标数据）；已办流程级行透出模式与合计。
     */
    @Test
    void taskList_approveModeAndProgressEnriched() {
        seedFlowDefine("S", null, "end");
        FlowInstance instance = createInstanceAndGet();
        String prevInstId = seedPrevNode(instance.getFlowInstId());
        seedGroupInstances(instance.getFlowInstId(), prevInstId, 3);
        // 待办查询要求静态锁人任务（task_assigned='S'）
        for (NodeInstance ni : listNodeInstances(instance.getFlowInstId())) {
            if (ni.getRunToken() != null && ni.getRunToken().startsWith("1.")) {
                ni.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
                nodeInstanceDao.updateObject(ni);
            }
        }
        submitApprover(instance.getFlowInstId(), "1.1", "u1", "agree");

        // 待办：u2 的静态待办应带审批模式与组进度（1 同意 / 2 未审）
        Map<String, Object> todoFilter = new HashMap<>();
        todoFilter.put("userCode", "u2");
        todoFilter.put("flowInstId", instance.getFlowInstId());
        todoFilter.put("topUnit", TOP_UNIT);
        List<UserTask> todos = userTaskListDao.listUserStaticTask(todoFilter,
                new com.centit.support.database.utils.PageDesc());
        assertEquals(1, todos.size(), "u2 应有一条静态待办");
        UserTask todo = todos.get(0);
        assertEquals("S", todo.getApproveMode(), "待办应透出审批模式");
        assertEquals(1, todo.getApproveAgreeCount(), "组进度：已同意 1");
        assertEquals(2, todo.getApprovePendingCount(), "组进度：未审 2");

        // 已办：u1 的已办（流程级行）应透出模式与流程合计
        Map<String, Object> completedFilter = new HashMap<>();
        completedFilter.put("userCode", "u1");
        completedFilter.put("topUnit", TOP_UNIT);
        List<UserTask> completed = userTaskListDao.listUserCompletedTask(completedFilter,
                new com.centit.support.database.utils.PageDesc());
        assertFalse(completed.isEmpty(), "u1 应有已办记录");
        UserTask done = completed.stream()
                .filter(task -> instance.getFlowInstId().equals(task.getFlowInstId()))
                .findFirst().orElseThrow();
        assertEquals("S", done.getApproveMode(), "已办流程级行应透出审批模式");
        assertEquals(1, done.getApproveAgreeCount(), "流程级合计：已同意 1");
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

    private FlowInstance createInstanceAndGet() {
        CreateFlowOptions options = CreateFlowOptions.create().flow(FLOW_CODE).version(FLOW_VERSION);
        options.setUserCode("creator");
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-审批收敛");
        options.setFlowOptId("biz-approve-001");
        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance);
        return instance;
    }

    /** 提交审批组中指定 token 的实例（审批人语义参数走 nodeTag 直写，Inside 链路无感知） */
    private List<String> submitApprover(String flowInstId, String token, String userCode, String result) {
        NodeInstance target = findByToken(listNodeInstances(flowInstId), token);
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(target.getNodeInstId());
        options.setUserCode(userCode);
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag(result);
        return flowExecutionService.submitOpt(options, buildContext());
    }

    /**
     * 播种 A(开始) → C(审批，approve 规则) → F(结束，通过线) / N2(业务，否决 else 线) 流程定义。
     */
    private void seedFlowDefine(String mode, String param, String reject) {
        seedFlowDefine(mode, param, reject, null);
    }

    private void seedFlowDefine(String mode, String param, String reject, JSONObject extraApproveProps) {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-审批收敛");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_A_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        seedNode(NODE_A_ID, "START", "开始", NodeInfo.NODE_TYPE_START, null);
        seedNode(NODE_F_ID, "END", "结束", NodeInfo.NODE_TYPE_END, null);
        seedNode(NODE_N2_ID, "N2", "否决后续", NodeInfo.NODE_TYPE_OPT, null);
        seedNode(NODE_P_ID, "PREV", "上一环节", NodeInfo.NODE_TYPE_OPT, null);

        // 审批节点 C：optParam 带 approve 键（页面绑定与审批规则同层）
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
        approve.put("mode", mode);
        if (param != null) {
            approve.put("param", param);
        }
        approve.put("reject", reject);
        if (extraApproveProps != null) {
            approve.putAll(extraApproveProps);
        }
        optParam.put("approve", approve);
        nodeC.setOptParam(optParam);
        nodeInfoDao.saveNewObject(nodeC);

        seedTransition("trans-appr-a-c-00001", "开始→审批", NODE_A_ID, NODE_C_ID, null);
        // 双出口：通过线条件 _approveResult == 'agree'，否决线 else 兜底
        seedTransition("trans-appr-c-f-00002", "审批通过", NODE_C_ID, NODE_F_ID,
                "_approveResult == 'agree'");
        seedTransition("trans-appr-c-n2-0003", "审批否决", NODE_C_ID, NODE_N2_ID, "else");
    }

    private void seedNode(String nodeId, String nodeCode, String nodeName, String nodeType, Object ignored) {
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
     * 播种"上一环节"实例（已完成态，toPrev 回退目标）。
     */
    private String seedPrevNode(String flowInstId) {
        NodeInstance prev = new NodeInstance();
        prev.setNodeInstId("inst-prev-000001");
        prev.setFlowInstId(flowInstId);
        prev.setNodeId(NODE_P_ID);
        prev.setRunToken("0");
        prev.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        prev.setUserCode("prevUser");
        prev.setUnitCode(UNIT_CODE);
        prev.setCreateTime(new Date(1000));
        prev.setLastUpdateTime(new Date(1000));
        nodeInstanceDao.saveNewObject(prev);
        return prev.getNodeInstId();
    }

    /**
     * 播种审批组实例（模拟 G 多实例展开产物：token 1.1/1.2/…，同组令牌 "1"）。
     */
    private void seedGroupInstances(String flowInstId, String prevNodeInstId, int count) {
        for (int i = 1; i <= count; i++) {
            NodeInstance ni = new NodeInstance();
            ni.setNodeInstId("inst-appr-1-" + i);
            ni.setFlowInstId(flowInstId);
            ni.setNodeId(NODE_C_ID);
            ni.setRunToken("1." + i);
            ni.setNodeState(NodeInstance.NODE_STATE_NORMAL);
            ni.setUserCode("u" + i);
            ni.setUnitCode(UNIT_CODE);
            ni.setPrevNodeInstId(prevNodeInstId);
            ni.setCreateTime(new Date(2000 + i));
            ni.setLastUpdateTime(new Date(2000 + i));
            nodeInstanceDao.saveNewObject(ni);
        }
    }

    private List<NodeInstance> listNodeInstances(String flowInstId) {
        return nodeInstanceDao.listObjectsByProperties(Collections.singletonMap("flowInstId", flowInstId));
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
