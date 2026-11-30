package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.nio.charset.StandardCharsets;
import java.util.*;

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
 * 合成的多实例审批节点分别锁定到各自办理人。</p>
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
    private FlowDefine flowDefine;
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
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired
    private UserInfoDao userInfoDao;
    @Autowired
    private net.locode.platform.framework.notification.NotificationCenter notificationCenter;

    /** 捕获通知发送（E-2 被收敛人"无需审批"通知验证） */
    private final List<String> notifiedReceivers = new ArrayList<>();

    @BeforeEach
    void setUp() {
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDefineDao.deleteObjectsByProperties(new HashMap<>());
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
        assertEquals("reject", flowVariableDao.getFlowVariableById(
                instance.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL, "_approveResult_APPROVE").getVarValue(),
                "The rejection conclusion must be persisted independently of the returned status");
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
        // 末人带意见提交（_approveOpinions_<nodeCode> 副本断言用）
        NodeInstance last = findByToken(listNodeInstances(instance.getFlowInstId()), "1.3");
        SubmitOptOptions lastOptions = SubmitOptOptions.create().nodeInst(last.getNodeInstId());
        lastOptions.setUserCode("u3");
        lastOptions.setUnitCode(UNIT_CODE);
        lastOptions.setNodeOptTag("agree");
        lastOptions.setNodeOptDesc("同意，材料齐全");
        List<String> afterLast = flowExecutionService.submitOpt(lastOptions, buildContext());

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
        // 复审整改（2026-08-31）：意见列表落 _approveOpinions_<nodeCode> 全局副本
        // （文书生成 DDE 消费；裸名 _approveOpinions 死变量已删）
        String opinions = flowVariableDao.getFlowVariableById(
                instance.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL, "_approveOpinions_APPROVE")
                .getVarValue();
        assertTrue(opinions.contains("\"userCode\":\"u3\""), "意见副本应含审批人明细：" + opinions);
        assertNull(flowVariableDao.getFlowVariableById(instance.getFlowInstId(), "1", "_approveOpinions"),
                "裸名 _approveOpinions 不得落库");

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

    @ParameterizedTest
    @ValueSource(strings = {"agree", "reject"})
    void sharedApprovalMacro_publishesGeneratedArtifactAndPersistsBothBranchOutcomes(String outcome) throws Exception {
        JSONObject fixture;
        try (var input = getClass().getResourceAsStream("/workflow/shared-approval-macro.json")) {
            assertNotNull(input, "Run the shared approval native fixture generator");
            fixture = JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8));
        }
        JSONObject document = fixture.getJSONObject("document");
        JSONObject request = fixture.getJSONObject("request");
        assertEquals("route", request.getString("reject"));
        seedStage();
        List<String> approvers = List.of("macro-u1", "macro-u2");
        for (String userCode : List.of("macro-creator", "macro-u1", "macro-u2")) {
            UserInfo user = new UserInfo();
            user.setUserCode(userCode);
            user.setLoginName(userCode);
            user.setUserName(userCode);
            user.setUserType("P");
            user.setUserStatus("T");
            userInfoDao.mergeObject(user);
        }
        FlowInfo draft = new FlowInfo();
        draft.setFlowCode(document.getString("id"));
        draft.setFlowName(document.getString("name"));
        draft.setTopUnit(TOP_UNIT);
        draft.setApplicationId(APPLICATION_ID);
        draft.setModuleId(document.getJSONObject("attrs").getString("moduleId"));
        draft.setFlowJsonDesc(fixture.getJSONObject("nativeFlow"));
        flowDefine.saveNewFlowDefine(draft);
        int version = flowDefine.publishFlowDef(draft.getFlowCode(), null);
        assertTrue(version > 0);
        FlowInfo published = flowInfoDao.getFlowDefineWithReferencesById(draft.getFlowCode(), version);
        NodeInfo approve = published.getNodeList().stream()
            .filter(node -> request.getString("nodeCode").equals(node.getNodeCode())).findFirst().orElseThrow();
        assertEquals("route", approve.getOptParam().getJSONObject("approve").getString("reject"));
        assertEquals(1, flowTransitionDao.listObjectsByProperties(Map.of("startNodeId", approve.getNodeId())).size());
        assertNotEquals(fixture.getJSONObject("fragment").getString("approveNodeId"), approve.getNodeId(),
            "The real publisher must allocate the runtime node identity");

        CreateFlowOptions create = CreateFlowOptions.create().flow(published.getFlowCode()).version(version);
        create.setUserCode("macro-creator");
        create.setUnitCode(UNIT_CODE);
        create.setFlowOptId("native-shared-macro-" + outcome);
        create.setFlowRoleUsers(Map.of(request.getJSONObject("expansionProperties").getString("roleCode"), approvers));
        FlowInstance instance = flowExecutionService.createInstance(create, buildContext("macro-creator"));
        // Publication resolves the start node to G. Actual create executes G(U), using the BJ group.
        List<NodeInstance> expanded = listNodeInstances(instance.getFlowInstId()).stream()
            .filter(node -> approve.getNodeId().equals(node.getNodeId())).toList();
        assertEquals(2, expanded.size(), "G(U) must actually create the two approval instances");
        assertEquals(Set.copyOf(approvers), Set.copyOf(expanded.stream().map(NodeInstance::getUserCode).toList()));
        String cursorVariable = "cu_" + request.getJSONObject("expansionProperties").getString("nodeCode");
        for (NodeInstance node : expanded) {
            assertEquals(NodeInstance.TASK_ASSIGN_TYPE_STATIC, node.getTaskAssigned());
            assertEquals(node.getUserCode(), flowVariableDao.getFlowVariableById(
                instance.getFlowInstId(), node.getRunToken(), cursorVariable).getVarValue());
        }
        NodeInstance first = expanded.stream().filter(node -> "macro-u1".equals(node.getUserCode())).findFirst().orElseThrow();
        SubmitOptOptions firstVote = SubmitOptOptions.create().nodeInst(first.getNodeInstId());
        firstVote.setUserCode(first.getUserCode());
        firstVote.setUnitCode(UNIT_CODE);
        firstVote.setNodeOptTag(outcome);
        List<String> finalResult = flowExecutionService.submitOpt(firstVote, buildContext(first.getUserCode()));
        NodeInstance second = expanded.stream().filter(node -> "macro-u2".equals(node.getUserCode())).findFirst().orElseThrow();
        if ("agree".equals(outcome)) {
            assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
            assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeInstanceDao.getObjectById(second.getNodeInstId()).getNodeState());
            SubmitOptOptions lastVote = SubmitOptOptions.create().nodeInst(second.getNodeInstId());
            lastVote.setUserCode(second.getUserCode());
            lastVote.setUnitCode(UNIT_CODE);
            lastVote.setNodeOptTag("agree");
            finalResult = flowExecutionService.submitOpt(lastVote, buildContext(second.getUserCode()));
        } else {
            assertEquals(NodeInstance.NODE_STATE_FORCE, nodeInstanceDao.getObjectById(second.getNodeInstId()).getNodeState());
            assertNull(nodeInstanceDao.getObjectById(second.getNodeInstId()).getNodeOptTag());
        }
        assertEquals(List.of("0"), finalResult);
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
            flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
            "Explicit reject:route also completes through its configured END, rather than forcing the flow");
        assertEquals(outcome, flowVariableDao.getFlowVariableById(instance.getFlowInstId(),
            NodeInstance.RUN_TOKEN_GLOBAL, fixture.getJSONObject("fragment").getString("resultVariable")).getVarValue());
        String terminalCode = fixture.getJSONObject("terminalCodes").getString(outcome);
        String otherCode = fixture.getJSONObject("terminalCodes").getString("agree".equals(outcome) ? "reject" : "agree");
        NodeInfo terminal = published.getNodeList().stream()
            .filter(node -> terminalCode.equals(node.getNodeCode())).findFirst().orElseThrow();
        NodeInfo otherTerminal = published.getNodeList().stream()
            .filter(node -> otherCode.equals(node.getNodeCode())).findFirst().orElseThrow();
        List<NodeInstance> actualNodes = listNodeInstances(instance.getFlowInstId());
        assertTrue(actualNodes.stream().anyMatch(node -> terminal.getNodeId().equals(node.getNodeId())
            && NodeInstance.NODE_STATE_COMPLETE.equals(node.getNodeState())), "The configured result branch must select the actual terminal");
        assertTrue(actualNodes.stream().noneMatch(node -> otherTerminal.getNodeId().equals(node.getNodeId())));
        assertTrue(actualNodes.stream().noneMatch(NodeInstance::checkIsInRunning));
    }

    // ===================== 辅助方法 =====================

    private WorkflowExecutionContext buildContext() {
        return buildContext("approver");
    }

    private WorkflowExecutionContext buildContext(String userCode) {
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(userCode);
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginIp("127.0.0.1");
        UserInfo operator = new UserInfo();
        operator.setUserCode(userCode);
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
        seedStage();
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

    private void seedStage() {
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(MODULE_ID);
        stage.setStageCode("S1");
        stage.setStageName("审批阶段");
        flowStageDefineDao.saveNewObject(stage);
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
            ni.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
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
