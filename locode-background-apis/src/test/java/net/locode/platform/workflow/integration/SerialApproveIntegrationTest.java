package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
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
 * L 逐层 / F 自由链串行审批与拒绝策略 route/toStart 端到端集成测试
 * （A3-4/A3-6，workflow-approve-mode-plan §4.4/§4.4a）。
 *
 * <p>拓扑：P(首环节，GW 动态) → C(审批，approve 规则) → F(结束，通过线
 * {@code _approveResult == 'agree'}) / N2(业务，否决 else 线)。链路全真实：
 * createInstance 建 P（token T，approverList 变量挂 T 层）→ 发起人提交 P 流转到
 * C —— C 到达时首审批人由规则解析锁定（L=列表首项 / F=param 字面）→ 逐轮提交。</p>
 *
 * <p>覆盖：L 三人逐层全员通过（每轮意见保留、_approvals 聚合全轮次、条件出口）；
 * L 中途拒绝 end（前轮意见保留、无后续轮次）；F 加签重开与链终止；
 * F maxChainLength 超限抛 665；拒绝策略 route（走否决线流程继续）与
 * toStart（驳回发起人环节重开）。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class SerialApproveIntegrationTest extends WorkflowStationFixture {

    private static final String TOP_UNIT = "test-tenant-serial-001";
    private static final String APPLICATION_ID = "test-app-serial-001";
    private static final String MODULE_ID = "test-module-serial-001";
    private static final String FLOW_CODE = "TEST_FLOW_SERIAL_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String UNIT_CODE = "test-unit-serial-001";

    private static final String NODE_P_ID = "node-serial-p-first-00001";
    private static final String NODE_C_ID = "node-serial-c-approve-002";
    private static final String NODE_F_ID = "node-serial-f-end-000003";
    private static final String NODE_N2_ID = "node-serial-n2-alt-000004";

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
    private net.locode.platform.system.dao.UserInfoDao userInfoDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;

    @BeforeEach
    void setUp() {
        seedStation(TOP_UNIT, UNIT_CODE, "TEST_ROLE", "creator");
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDefineDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
        // 增强批 E-1：审批人存在性校验要求用户库里有 u1/u2/u3
        userInfoDao.deleteObjectsByProperties(new HashMap<>());
        seedUsers("u1", "u2", "u3", "creator");
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(MODULE_ID);
        stage.setStageCode("S1");
        stage.setStageName("Serial approval stage");
        flowStageDefineDao.saveNewObject(stage);
    }

    private void seedUsers(String... userCodes) {
        for (String code : userCodes) {
            UserInfo user = new UserInfo();
            user.setUserCode(code);
            user.setUserName("测试用户" + code);
            user.setLoginName(code);
            user.setUserType("P");
            user.setUserStatus("T");
            userInfoDao.saveNewObject(user);
        }
    }

    /**
     * L 逐层三人全过：C 首实例锁定 u1 → u1/u2 逐轮重开（token T.2/T.3）→
     * 末人同意收敛通过走条件线到结束节点；每轮意见留在各轮实例上，
     * 结论变量写全局层 _approveResult_APPROVE。
     */
    @Test
    void layer_threeApprovers_allAgree_flowsThroughPassExit() {
        seedFlowDefine("L", "approverList", "end", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1,u2,u3"));

        // 发起人提交首环节 P → 流转到 C，首审批人锁定为列表第 1 人 u1
        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", cFirst.getUserCode(), "L 首人应为列表第 1 项");
        assertEquals("T", cFirst.getRunToken());

        // u1 同意 → 重开 T.2 给 u2；意见留在 T 实例上
        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "第一轮同意", null);
        NodeInstance cSecond = findByToken(instance.getFlowInstId(), "T.2");
        assertEquals("u2", cSecond.getUserCode());
        assertEquals(NodeInstance.NODE_STATE_NORMAL, cSecond.getNodeState());
        assertEquals("第一轮同意", nodeInstanceDao.getObjectById(cFirst.getNodeInstId()).getNodeOptDesc(),
                "上轮意见应保留在该轮实例上");

        // u2 同意 → 重开 T.3 给 u3
        submitApprover(cSecond.getNodeInstId(), "u2", "agree", null, null);
        NodeInstance cThird = findByToken(instance.getFlowInstId(), "T.3");
        assertEquals("u3", cThird.getUserCode());

        // u3 同意（末人）→ 链终止收敛通过 → 条件线到 F，流程完成
        List<String> afterLast = submitApprover(cThird.getNodeInstId(), "u3", "agree", "末人同意", null);
        assertEquals(Collections.singletonList("0"), afterLast, "末人同意应经通过线流转至结束节点");
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        assertEquals("agree", flowVariableDao.getFlowVariableById(
                instance.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL, "_approveResult_APPROVE").getVarValue());

        // _approvals 聚合全轮次（approveSummary total=3）
        List<NodeInstance> nodeList = flowRuntimeQueryService.listFlowInstNodes(instance.getFlowInstId());
        boolean summaryFound = false;
        for (NodeInstance ni : nodeList) {
            JSONObject optParams = ni.getOptParamsJson();
            if (optParams != null && optParams.getJSONObject("approveSummary") != null) {
                summaryFound = true;
                assertEquals(3, optParams.getJSONObject("approveSummary").getIntValue("total"),
                        "串行全轮次（含首实例）应聚合");
                assertEquals(3, optParams.getJSONObject("approveSummary").getIntValue("agreeCount"));
            }
        }
        assertTrue(summaryFound, "审批节点 nodeList 出参应含 approveSummary");
    }

    /**
     * L 逐层第 2 人拒绝（end）：立即整链否决——流程置 F，无第 3 轮实例，
     * 前两轮意见保留。
     */
    @Test
    void layer_midRoundReject_endsWithPriorOpinionsKept() {
        seedFlowDefine("L", "approverList", "end", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1,u2,u3"));

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "第一轮同意", null);
        NodeInstance cSecond = findByToken(instance.getFlowInstId(), "T.2");
        submitApprover(cSecond.getNodeInstId(), "u2", "reject", "材料不全", null);

        assertEquals(FlowInstance.FLOW_STATE_FORCE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "拒绝 + end 应终止流程");
        assertNull(findByTokenOrNull(instance.getFlowInstId(), "T.3"), "第 3 人不应有新待办");
        assertEquals("材料不全", nodeInstanceDao.getObjectById(cSecond.getNodeInstId()).getNodeOptDesc());
        assertEquals("第一轮同意", nodeInstanceDao.getObjectById(cFirst.getNodeInstId()).getNodeOptDesc());
    }

    /**
     * F 自由链：首人 u1 同意并转审 u2（提交参数 nextApprover）→ 节点重开给 u2；
     * u2 同意不带 nextApprover → 链终止收敛通过到结束节点。
     */
    @Test
    void freeChain_agreeWithNextReopens_thenAgreeWithoutNextPasses() {
        seedFlowDefine("F", "u1", "end", null);
        FlowInstance instance = createInstance(null);

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", cFirst.getUserCode(), "F 首人应为 param 字面配置");

        // u1 同意并转审 u2：重开 T.2 给 u2
        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "同意并转审", "u2");
        NodeInstance cSecond = findByToken(instance.getFlowInstId(), "T.2");
        assertEquals("u2", cSecond.getUserCode());
        assertEquals(NodeInstance.NODE_STATE_NORMAL, cSecond.getNodeState());
        assertEquals("同意并转审", nodeInstanceDao.getObjectById(cFirst.getNodeInstId()).getNodeOptDesc());

        // u2 同意不再加签：链终止收敛通过
        List<String> afterEnd = submitApprover(cSecond.getNodeInstId(), "u2", "agree", null, null);
        assertEquals(Collections.singletonList("0"), afterEnd, "链终止应经通过线流转至结束节点");
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    /**
     * F 自由链 maxChainLength=2：第 2 轮再指定下一人时轮次 3 超限，
     * 提交抛 ApproveChainExceed（防误操作循环加签）。
     */
    @Test
    void freeChain_maxChainLengthExceedThrows() {
        seedFlowDefine("F", "u1", "end", 2);
        FlowInstance instance = createInstance(null);

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        // 第 2 轮（T.2）在链长上限内
        submitApprover(cFirst.getNodeInstId(), "u1", "agree", null, "u2");
        NodeInstance cSecond = findByToken(instance.getFlowInstId(), "T.2");

        // u2 再指定 u3 → 第 3 轮超过 maxChainLength=2
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> submitApprover(cSecond.getNodeInstId(), "u2", "agree", null, "u3"));
        assertEquals(665, thrown.getExceptionCode());
        assertNull(findByTokenOrNull(instance.getFlowInstId(), "T.3"), "超限不得产生新轮次实例");
    }

    /**
     * 审批人存在性校验（增强批 E-1）：F 加签到不存在的用户代码 → 提交被 669 拒绝，
     * 不产生重开实例（防链重开到幽灵用户而永久卡死）。
     */
    @Test
    void freeChain_nextApproverNotExists_rejected() {
        seedFlowDefine("F", "u1", "end", null);
        FlowInstance instance = createInstance(null);

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> submitApprover(cFirst.getNodeInstId(), "u1", "agree", null, "ghost-user"));
        assertEquals(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                thrown.getExceptionCode(), "不存在的加签人应被 669 拒绝");
        assertNull(findByTokenOrNull(instance.getFlowInstId(), "T.2"), "校验失败不得产生重开实例");
        assertEquals(NodeInstance.NODE_STATE_NORMAL,
                nodeInstanceDao.getObjectById(cFirst.getNodeInstId()).getNodeState(),
                "校验失败不得消费当前待办");
    }

    /**
     * F 自由链宽松语义（R5）：不带审批结论但指定 nextApprover = "同意并转审"——
     * 校验层自动置 agree 并推进加签链；不带结论也不带 nextApprover 则校验拒绝（667）。
     */
    @Test
    void freeChain_blankTagWithNextApprover_treatedAsAgreeAndReopens() {
        seedFlowDefine("F", "u1", "end", null);
        FlowInstance instance = createInstance(null);

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        // 不带结论但指定 nextApprover → 视为同意并转审，重开 T.2 给 u2
        submitApprover(cFirst.getNodeInstId(), "u1", null, null, "u2");
        NodeInstance cSecond = findByToken(instance.getFlowInstId(), "T.2");
        assertEquals("u2", cSecond.getUserCode());
        assertEquals("agree", nodeInstanceDao.getObjectById(cFirst.getNodeInstId()).getNodeOptTag(),
                "宽松语义应落 agree（同意并转审）");

        // u2 不带结论也不带 nextApprover → 校验拒绝（667），待办不被消费
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> submitApprover(cSecond.getNodeInstId(), "u2", null, null, null));
        assertEquals(com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                thrown.getExceptionCode());
        assertEquals(NodeInstance.NODE_STATE_NORMAL,
                nodeInstanceDao.getObjectById(cSecond.getNodeInstId()).getNodeState(),
                "校验失败的提交不得消费审批待办");
    }

    /**
     * 拒绝策略 route（L 单人列表）：否决走否决出口线（else 线）到 N2，
     * 流程继续运行不终止。
     */
    @Test
    void rejectRoute_flowsToRejectBranchFlowKeepsRunning() {
        seedFlowDefine("L", "approverList", "route", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        List<String> afterReject = submitApprover(cFirst.getNodeInstId(), "u1", "reject", "否决走路由", null);

        // 否决线（else）指向 N2：产生 N2 实例而非结束流程
        assertEquals(1, afterReject.size());
        NodeInstance n2 = nodeInstanceDao.getObjectById(afterReject.get(0));
        assertEquals(NODE_N2_ID, n2.getNodeId(), "route 应流向否决线（else）目标 N2");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "route 否决后流程应继续运行");
        assertEquals("reject", flowVariableDao.getFlowVariableById(
                instance.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL, "_approveResult_APPROVE").getVarValue());
    }

    /**
     * 拒绝策略 toStart（L 单人列表）：否决驳回发起人环节——首环节 P 被重开
     * （复制旧实例 + 新建 NORMAL 实例），办理人回到发起人。
     */
    @Test
    void rejectToStart_rollsBackToInitiatorNode() {
        seedFlowDefine("L", "approverList", "toStart", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        String pInstId = firstNodeInstId(instance.getFlowInstId());
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        submitApprover(cFirst.getNodeInstId(), "u1", "reject", "驳回发起人", null);

        // 首环节 P 重开：新的 N 态 P 实例，办理人为发起人
        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        long activeP = all.stream()
                .filter(ni -> NODE_P_ID.equals(ni.getNodeId())
                        && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState()))
                .count();
        assertEquals(1, activeP, "toStart 应为首环节新建一个待办实例");
        NodeInstance reopenedP = all.stream()
                .filter(ni -> NODE_P_ID.equals(ni.getNodeId())
                        && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState()))
                .findFirst().orElseThrow();
        assertEquals("creator", reopenedP.getUserCode(), "驳回后待办应回到发起人");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        assertNotEquals(pInstId, reopenedP.getNodeInstId(), "重开应是新实例（复制旧实例+新建）");
    }

    /**
     * A4-1 驳回动作 rejectAction=toStart（提交入口显式动作）：节点配置
     * reject=end（终审结束），办理人提交时显式传 rejectAction=toStart
     * 覆盖配置——驳回首环节重开，流程不终止。
     */
    @Test
    void rejectActionToStart_overridesNodeConfig_rollsBackToInitiator() {
        seedFlowDefine("L", "approverList", "end", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(cFirst.getNodeInstId());
        options.setUserCode("u1");
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag("reject");
        options.setNodeOptDesc("显式驳回到发起人");
        options.setRejectAction("toStart");
        flowExecutionService.submitOpt(options, buildContext());

        // end 配置被覆盖：首环节 P 新建待办（办理人=发起人），流程仍运行
        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        NodeInstance reopenedP = all.stream()
                .filter(ni -> NODE_P_ID.equals(ni.getNodeId())
                        && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState()))
                .findFirst().orElseThrow();
        assertEquals("creator", reopenedP.getUserCode(), "显式驳回后待办应回到发起人");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "rejectAction=toStart 覆盖 end 配置，流程不应终止");
    }

    /**
     * 显式退回发起人优先于 route 配置；补正后 L 从名单首人重新办理。
     */
    @Test
    void rejectActionToStart_overridesRouteAndRestartsLayerFromFirstApprover() {
        seedFlowDefine("L", "approverList", "route", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1,u2,u1"));
        String originalFirstId = firstNodeInstId(instance.getFlowInstId());
        submitNode(originalFirstId, "creator", null, null, null);
        NodeInstance firstApproval = approveNodeInst(instance.getFlowInstId());
        submitApprover(firstApproval.getNodeInstId(), "u1", "agree", "首轮同意", null);
        NodeInstance secondApproval = approveNodeInst(instance.getFlowInstId());

        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(secondApproval.getNodeInstId());
        options.setUserCode("u2");
        options.setUnitCode(UNIT_CODE);
        options.setApprovalResult("reject");
        options.setApprovalOpinion("退回发起人补正");
        options.setRejectAction("toStart");
        flowExecutionService.submitOpt(options, buildContext());

        List<NodeInstance> all = listNodeInstances(instance.getFlowInstId());
        NodeInstance reopenedFirst = all.stream()
                .filter(ni -> NODE_P_ID.equals(ni.getNodeId())
                        && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState()))
                .findFirst().orElseThrow();
        assertEquals("creator", reopenedFirst.getUserCode());
        assertNotEquals(originalFirstId, reopenedFirst.getNodeInstId());
        assertTrue(all.stream().noneMatch(ni -> NODE_N2_ID.equals(ni.getNodeId())),
                "显式退回发起人不得创建 route 否决出口待办");
        assertTrue(all.stream().noneMatch(ni -> NODE_C_ID.equals(ni.getNodeId())
                && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState())),
                "第二人退回后不得生成名单第三人待办");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        NodeInstance rejected = nodeInstanceDao.getObjectById(secondApproval.getNodeInstId());
        assertEquals("reject", rejected.getNodeOptTag());
        assertEquals("退回发起人补正", rejected.getNodeOptDesc());

        submitNode(reopenedFirst.getNodeInstId(), "creator", null, null, null);
        NodeInstance restartedFirst = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", restartedFirst.getUserCode());
        assertEquals(reopenedFirst.getNodeInstId(), restartedFirst.getPrevNodeInstId());
        submitApprover(restartedFirst.getNodeInstId(), "u1", "agree", null, null);
        NodeInstance restartedSecond = approveNodeInst(instance.getFlowInstId());
        assertEquals("u2", restartedSecond.getUserCode());
        submitApprover(restartedSecond.getNodeInstId(), "u2", "agree", null, null);
        NodeInstance restartedThird = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", restartedThird.getUserCode());
        submitApprover(restartedThird.getNodeInstId(), "u1", "agree", null, null);
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    /**
     * A4-1 权限边界：非办理人提交驳回动作被拒（656 无权限），
     * 审批待办不被他人动过、流程不动。
     */
    @Test
    void rejectAction_byNonHandler_denied() {
        seedFlowDefine("L", "approverList", "toStart", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(cFirst.getNodeInstId());
        options.setUserCode("intruder");
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag("reject");
        options.setRejectAction("toStart");
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> flowExecutionService.submitOpt(options, buildContext()));
        assertEquals(WorkflowException.WithoutPermission, thrown.getExceptionCode());

        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        assertEquals(NodeInstance.NODE_STATE_NORMAL,
                nodeInstanceDao.getObjectById(cFirst.getNodeInstId()).getNodeState(),
                "非办理人的提交不得消费审批待办");
    }

    /**
     * 回退世代隔离（R2，交叉检查 B2 修复）：L 链第 2 人拒绝走 toPrev 回退首环节，
     * 重新提交再次到达审批节点时链位置必须从头推进——新 epoch 第 1 人同意后
     * 重开给 u2，不得被旧轮次（C 态有 tag，留作审计）抬高指针跳层直接通过。
     */
    @Test
    void layer_rejectToPrevThenRerun_doesNotSkipRounds() {
        seedFlowDefine("L", "approverList", "toPrev", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1,u2,u3"));

        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", cFirst.getUserCode());

        // u1 同意 → 重开 T.2 给 u2；u2 拒绝 → toPrev 回退首环节
        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "第一轮同意", null);
        NodeInstance cSecond = findByToken(instance.getFlowInstId(), "T.2");
        submitApprover(cSecond.getNodeInstId(), "u2", "reject", "不同意", null);

        // 首环节被重开（出现新的活动 P 实例）：重新提交 → 再次到达审批节点
        NodeInstance pReopened = null;
        for (NodeInstance ni : listNodeInstances(instance.getFlowInstId())) {
            if (NODE_P_ID.equals(ni.getNodeId())
                    && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState())) {
                pReopened = ni;
            }
        }
        assertNotNull(pReopened, "toPrev 回退后首环节应有新待办");
        submitNode(pReopened.getNodeInstId(), "creator", null, null, null);

        // 新 epoch 首轮：仍锁定列表第 1 人 u1
        NodeInstance cNewFirst = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", cNewFirst.getUserCode(), "回退重到后应重新从列表第 1 人开始");

        // 新 epoch 第 1 人同意 → 必须重开给 u2（旧轮次不得抬高指针跳层通过）
        submitApprover(cNewFirst.getNodeInstId(), "u1", "agree", null, null);
        NodeInstance cNewSecond = approveNodeInst(instance.getFlowInstId());
        assertEquals("u2", cNewSecond.getUserCode(),
                "新 epoch 第 1 人同意后应重开给 u2（R2：跳层直接通过即回归）");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());

        // 新 epoch 走完全链：u2 同意 → 重开 u3；u3 同意 → 收敛通过
        submitApprover(cNewSecond.getNodeInstId(), "u2", "agree", null, null);
        NodeInstance cNewThird = approveNodeInst(instance.getFlowInstId());
        assertEquals("u3", cNewThird.getUserCode());
        List<String> afterLast = submitApprover(cNewThird.getNodeInstId(), "u3", "agree", null, null);
        assertEquals(Collections.singletonList("0"), afterLast, "新 epoch 全员同意应收敛通过");
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    @Test
    void layerPriorAgreementOnAnotherNodeDoesNotSkipConfiguredReview() {
        seedFlowDefine("L", "approverList", "end", null);
        configureFirstNodeAsApproval("u1");
        FlowInstance instance = createInstance(Map.of("approverList", "u1,u2"));
        String priorId = firstNodeInstId(instance.getFlowInstId());
        submitApprover(priorId, "u1", "agree", "earlier node agreement", null);

        NodeInstance current = approveNodeInst(instance.getFlowInstId());
        assertEquals("u1", current.getUserCode(), "L must retain every configured round even after another node's agreement");
        assertNull(current.getNodeOptTag());
        submitApprover(current.getNodeInstId(), "u1", "reject", "separate review rejects", null);
        assertEquals("reject", nodeInstanceDao.getObjectById(current.getNodeInstId()).getNodeOptTag());
        assertEquals("separate review rejects", nodeInstanceDao.getObjectById(current.getNodeInstId()).getNodeOptDesc());
        assertEquals("earlier node agreement", nodeInstanceDao.getObjectById(priorId).getNodeOptDesc());
        assertEquals(FlowInstance.FLOW_STATE_FORCE,
            flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    @Test
    void freeChainPriorAgreementOnAnotherNodeAutomaticallyCompletesOnArrival() {
        seedFlowDefine("F", "u1", "end", null);
        configureFirstNodeAsApproval("u1");
        FlowInstance instance = createInstance(null);
        String priorId = firstNodeInstId(instance.getFlowInstId());
        submitApprover(priorId, "u1", "agree", "earlier node agreement", null);

        NodeInstance automatic = listNodeInstances(instance.getFlowInstId()).stream()
            .filter(n -> NODE_C_ID.equals(n.getNodeId())).findFirst().orElseThrow();
        assertEquals("u1", automatic.getUserCode());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, automatic.getNodeState());
        assertEquals("agree", automatic.getNodeOptTag());
        assertNotNull(automatic.getNodeOptDesc());
        assertTrue(automatic.getNodeOptDesc().contains(priorId));
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
            flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        assertTrue(listNodeInstances(instance.getFlowInstId()).stream().noneMatch(NodeInstance::checkIsInRunning));
    }

    @Test
    void freeChainApplicantAutomaticallyCompletesWithoutAnotherRound() {
        seedFlowDefine("F", "creator", "end", null);
        FlowInstance instance = createInstance(null);
        submitNode(firstNodeInstId(instance.getFlowInstId()), "creator", null, null, null);

        List<NodeInstance> rounds = listNodeInstances(instance.getFlowInstId()).stream()
            .filter(n -> NODE_C_ID.equals(n.getNodeId())).toList();
        assertEquals(1, rounds.size());
        assertEquals("creator", rounds.get(0).getUserCode());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, rounds.get(0).getNodeState());
        assertEquals("agree", rounds.get(0).getNodeOptTag());
        assertNotNull(rounds.get(0).getNodeOptDesc());
        assertFalse(rounds.get(0).getNodeOptDesc().isBlank());
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
            flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    private void configureFirstNodeAsApproval(String approver) {
        NodeInfo first = nodeInfoDao.getObjectById(NODE_P_ID);
        first.setOptParam(JSONObject.of("approve", JSONObject.of("mode", "F", "param", approver, "reject", "end")));
        nodeInfoDao.updateObject(first);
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
        options.setFlowOptName("集成测试-串行审批");
        options.setFlowOptId("biz-serial-001");
        if (variables != null) {
            options.setVariables(new HashMap<>(variables));
        }
        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance);
        return instance;
    }

    /** 提交节点（首环节 P 或普通环节，无审批语义） */
    private void submitNode(String nodeInstId, String userCode, String tag, String desc, String nextApprover) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(userCode);
        options.setUnitCode(UNIT_CODE);
        if (tag != null) {
            options.setNodeOptTag(tag);
        }
        if (desc != null) {
            options.setNodeOptDesc(desc);
        }
        if (nextApprover != null) {
            options.setNextApprover(nextApprover);
        }
        flowExecutionService.submitOpt(options, buildContext());
    }

    private List<String> submitApprover(String nodeInstId, String userCode, String result,
                                        String desc, String nextApprover) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(userCode);
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag(result);
        options.setNodeOptDesc(desc);
        options.setNextApprover(nextApprover);
        return flowExecutionService.submitOpt(options, buildContext());
    }

    /**
     * 播种 P(首环节，GW 动态) → C(审批，approve 规则) → F(结束，通过线) / N2(业务，else 线)。
     */
    private void seedFlowDefine(String mode, String param, String reject, Integer maxChainLength) {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-串行审批");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_P_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        seedNode(NODE_P_ID, "FIRST", "首环节", NodeInfo.NODE_TYPE_OPT, true);
        seedNode(NODE_F_ID, "END", "结束", NodeInfo.NODE_TYPE_END, false);
        // N2 动态节点：route 场景真实流转到达，动态分配不解析人员
        seedNode(NODE_N2_ID, "N2", "否决后续", NodeInfo.NODE_TYPE_OPT, true);

        // 审批节点 C：roleType 留空——提交校验走 checkTaskGrantor（锁定人），
        // 首人由 approve 规则解析锁定（到达侧），不依赖角色解析
        NodeInfo nodeC = new NodeInfo();
        nodeC.setNodeId(NODE_C_ID);
        nodeC.setFlowCode(FLOW_CODE);
        nodeC.setFlowVersion(FLOW_VERSION);
        nodeC.setNodeCode("APPROVE");
        nodeC.setNodeName("串行审批");
        nodeC.setNodeType(NodeInfo.NODE_TYPE_OPT);
        nodeC.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        nodeC.setStageCode("S1");
        nodeC.setApplicationId(APPLICATION_ID);
        nodeC.setModuleId(MODULE_ID);
        JSONObject optParam = new JSONObject();
        JSONObject approve = new JSONObject();
        approve.put("mode", mode);
        approve.put("param", param);
        approve.put("reject", reject);
        if (maxChainLength != null) {
            approve.put("maxChainLength", maxChainLength);
        }
        optParam.put("approve", approve);
        nodeC.setOptParam(optParam);
        nodeInfoDao.saveNewObject(nodeC);

        seedTransition("trans-serial-p-c-0001", "首环节→审批", NODE_P_ID, NODE_C_ID, null);
        // 双出口：通过线条件 _approveResult == 'agree'，否决线 else 兜底
        seedTransition("trans-serial-c-f-0002", "审批通过", NODE_C_ID, NODE_F_ID,
                "_approveResult == 'agree'");
        seedTransition("trans-serial-c-n2-003", "审批否决", NODE_C_ID, NODE_N2_ID, "else");
    }

    private void seedNode(String nodeId, String nodeCode, String nodeName, String nodeType, boolean gwDynamic) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId);
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeCode(nodeCode);
        node.setNodeName(nodeName);
        node.setNodeType(nodeType);
        if (gwDynamic) {
            // 首环节由测试目录里的 TEST_ROLE 岗位成员提交。
            node.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
            node.setRoleType("GW");
            node.setRoleCode("TEST_ROLE");
        }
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

    private List<NodeInstance> listNodeInstances(String flowInstId) {
        return nodeInstanceDao.listObjectsByProperties(Collections.singletonMap("flowInstId", flowInstId));
    }

    /** 首环节 P 实例（createInstance 创建，prevNodeInstId 为空） */
    private String firstNodeInstId(String flowInstId) {
        for (NodeInstance ni : listNodeInstances(flowInstId)) {
            if (NODE_P_ID.equals(ni.getNodeId())) {
                return ni.getNodeInstId();
            }
        }
        throw new AssertionError("未找到首环节实例");
    }

    /** 当前审批节点实例（C 节点的唯一活动实例） */
    private NodeInstance approveNodeInst(String flowInstId) {
        NodeInstance found = null;
        for (NodeInstance ni : listNodeInstances(flowInstId)) {
            if (NODE_C_ID.equals(ni.getNodeId()) && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState())) {
                assertNull(found, "串行审批同节点同时只能有一个活动实例");
                found = ni;
            }
        }
        assertNotNull(found, "审批节点应有活动实例");
        return found;
    }

    private NodeInstance findByToken(String flowInstId, String token) {
        NodeInstance ni = findByTokenOrNull(flowInstId, token);
        assertNotNull(ni, "未找到 token=" + token + " 的节点实例");
        return ni;
    }

    private NodeInstance findByTokenOrNull(String flowInstId, String token) {
        for (NodeInstance ni : listNodeInstances(flowInstId)) {
            if (token.equals(ni.getRunToken())) {
                return ni;
            }
        }
        return null;
    }
}
