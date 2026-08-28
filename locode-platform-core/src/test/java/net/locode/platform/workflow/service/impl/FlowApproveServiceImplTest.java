package net.locode.platform.workflow.service.impl;

import com.centit.support.compiler.VariableFormula;
import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.ApproveVerdict;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * FlowApproveServiceImpl 收敛判定矩阵单测（A2-2/A2-7，workflow-approve-mode-plan §4.3）：
 * 纯内存 PO 构造，覆盖 S/O/W 三模式 × 通过/否决/未定三分、组令牌隔离、
 * 同人自动沿用与审批内置变量的表达式求值。
 */
class FlowApproveServiceImplTest {

    private final FlowApproveServiceImpl service = new FlowApproveServiceImpl();

    // ===================== 判定矩阵：S 会签 =====================

    @Test
    void judgeApprove_S_midwayAgreeIsPending() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                active("n1", "1.2", "u2"),
                active("n1", "1.3", "u3"));
        assertEquals(ApproveVerdict.PENDING,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(0), rule("S", null)));
    }

    @Test
    void judgeApprove_S_anyRejectImmediatelyRejects() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                completed("n1", "1.2", "u2", "reject"),
                active("n1", "1.3", "u3"));
        assertEquals(ApproveVerdict.REJECT,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(1), rule("S", null)));
    }

    @Test
    void judgeApprove_S_allAgreePasses() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                completed("n1", "1.2", "u2", "agree2"),
                completed("n1", "1.3", "u3", "agree"));
        assertEquals(ApproveVerdict.PASS,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(2), rule("S", null)));
    }

    // ===================== 判定矩阵：O 或签 =====================

    @Test
    void judgeApprove_O_firstRejectStillPending() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "reject"),
                active("n1", "1.2", "u2"),
                active("n1", "1.3", "u3"));
        // 或签首人拒绝：仍需等待其他人——全部提交且无 agree 才否决
        assertEquals(ApproveVerdict.PENDING,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(0), rule("O", null)));
    }

    @Test
    void judgeApprove_O_anyAgreePasses() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                active("n1", "1.2", "u2"));
        assertEquals(ApproveVerdict.PASS,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(0), rule("O", null)));
    }

    @Test
    void judgeApprove_O_allSubmittedWithoutAgreeRejects() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "reject"),
                completed("n1", "1.2", "u2", "reject"));
        assertEquals(ApproveVerdict.REJECT,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(1), rule("O", null)));
    }

    // ===================== 判定矩阵：W 票决 =====================

    @Test
    void judgeApprove_W_integerThresholdMetPasses() {
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                completed("n1", "1.2", "u2", "agree"),
                active("n1", "1.3", "u3"));
        assertEquals(ApproveVerdict.PASS,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(1), rule("W", "2")));
    }

    @Test
    void judgeApprove_W_ratioThresholdCeils() {
        // 0.5 比率 × 3 人 = ceil(1.5) = 2 票：1 票未达标未定
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                active("n1", "1.2", "u2"),
                active("n1", "1.3", "u3"));
        assertEquals(ApproveVerdict.PENDING,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(0), rule("W", "0.5")));
    }

    @Test
    void judgeApprove_W_impossibleToReachRejects() {
        // 阈值 3：1 同意 + 1 拒绝 + 1 未提交，剩余最多 2 票 < 3 → 不可能达标否决
        FlowInstance flowInst = flowInst(
                completed("n1", "1.1", "u1", "agree"),
                completed("n1", "1.2", "u2", "reject"),
                active("n1", "1.3", "u3"));
        assertEquals(ApproveVerdict.REJECT,
                service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(1), rule("W", "3")));
    }

    // ===================== 组令牌隔离 / L·F 预留 =====================

    @Test
    void judgeApprove_countsOnlySameTokenGroupInstances() {
        // 组 1（本审批组）：1 agree 1 pending；组 2（并行其他审批组）：1 reject——不得串扰
        NodeInstance mine = completed("n1", "1.1", "u1", "agree");
        NodeInstance waiting = active("n1", "1.2", "u2");
        NodeInstance otherGroup = completed("n1", "2.1", "u3", "reject");
        FlowInstance flowInst = flowInst(mine, waiting, otherGroup);
        assertEquals(ApproveVerdict.PENDING, service.judgeApprove(flowInst, mine, rule("S", null)));
        Map<String, Object> summary = service.summarizeApprovals(flowInst, mine);
        assertEquals(1, summary.get("agreeCount"));
        assertEquals(0, summary.get("rejectCount"));
        assertEquals(1, summary.get("pendingCount"));
        assertEquals(2, summary.get("total"));
    }

    @Test
    void judgeApprove_layerAndFreeChainNotJudgedInA2() {
        FlowInstance flowInst = flowInst(active("n1", "1.1", "u1"));
        assertNull(service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(0), rule("L", "approvers")));
        assertNull(service.judgeApprove(flowInst, flowInst.getFlowNodeInstances().get(0), rule("F", "u1")));
    }

    // ===================== 同人自动沿用（A2-7） =====================

    @Test
    void applyAutoApprove_userApprovedBeforeAutoAgrees() {
        FlowInstance flowInst = flowInst(
                completed("n0", "1", "u1", "agree"),
                active("n1", "1.1", "u2"));
        SubmitOptOptions options = submitOptions("u1");
        assertTrue(service.applyAutoApprove(flowInst, flowInst.getFlowNodeInstances().get(1), options));
        assertEquals("agree", options.getNodeOptTag());
        assertEquals("自动通过(去重)", options.getNodeOptDesc());
    }

    @Test
    void applyAutoApprove_creatorAutoAgrees() {
        // 发起人 u9 自审：办理人 == 流程创建人 → 自动 agree
        FlowInstance flowInst = flowInst(active("n1", "1.1", "u9"));
        flowInst.setUserCode("u9");
        SubmitOptOptions options = submitOptions("u9");
        assertTrue(service.applyAutoApprove(flowInst, flowInst.getFlowNodeInstances().get(0), options));
        assertEquals("agree", options.getNodeOptTag());
    }

    @Test
    void applyAutoApprove_explicitRejectNotOverwritten() {
        FlowInstance flowInst = flowInst(
                completed("n0", "1", "u1", "agree"),
                active("n1", "1.1", "u1"));
        SubmitOptOptions options = submitOptions("u1");
        options.setNodeOptTag("reject");
        assertFalse(service.applyAutoApprove(flowInst, flowInst.getFlowNodeInstances().get(1), options));
        assertEquals("reject", options.getNodeOptTag());
    }

    @Test
    void applyAutoApprove_freshUserUntouched() {
        FlowInstance flowInst = flowInst(completed("n0", "1", "u1", "agree"));
        flowInst.setUserCode("u9");
        SubmitOptOptions options = submitOptions("u2");
        options.setNodeOptTag("agree");
        assertFalse(service.applyAutoApprove(flowInst, active("n1", "1.1", "u2"), options));
        assertEquals("agree", options.getNodeOptTag());
        assertNull(options.getNodeOptDesc());
    }

    // ===================== 明细聚合（_approvals 数据源） =====================

    @Test
    void collectApprovals_returnsSubmittedAndPendingDetailsSortedByTime() {
        NodeInstance first = completed("n1", "1.1", "u1", "agree");
        first.setCreateTime(new Date(1000));
        first.setNodeOptDesc("同意首次");
        NodeInstance second = completed("n1", "1.2", "u2", "reject");
        second.setCreateTime(new Date(2000));
        second.setNodeOptDesc("材料不全");
        NodeInstance third = active("n1", "1.3", "u3");
        third.setCreateTime(new Date(3000));
        FlowInstance flowInst = flowInst(first, second, third);

        List<Map<String, Object>> approvals = service.collectApprovals(flowInst, first);
        assertEquals(3, approvals.size());
        assertEquals("u1", approvals.get(0).get("userCode"));
        assertEquals("agree", approvals.get(0).get("result"));
        assertEquals("同意首次", approvals.get(0).get("opinion"));
        assertNull(approvals.get(2).get("result"), "未提交实例 result 应为 null");
        assertNull(approvals.get(2).get("opinion"));
    }

    // ===================== 审批变量表达式求值（A2-4 出口条件语法基准） =====================

    @Test
    void approvalVariables_evaluateInVariableFormula() {
        NodeInstance submitted = completed("n1", "1.1", "u1", "agree");
        NodeInstance waiting = active("n1", "1.2", "u2");
        // 并行其他审批组（组令牌 2）的实例不得计入本组 _approvals
        NodeInstance otherGroup = completed("n1", "2.1", "u3", "reject");
        FlowInstance flowInst = flowInst(submitted, waiting, otherGroup);
        flowInst.setUserCode("u9");

        FlowVariableTranslate translate = new FlowVariableTranslate(waiting, flowInst);
        // 收敛钩子注入的结论变量（本组令牌层 innerVariable）
        translate.setInnerVariable("_approveResult", "1", "agree");

        VariableFormula formula = new VariableFormula();
        formula.setTrans(translate);

        Object pass = formula.calcFormula("_approveResult == 'agree'");
        assertEquals(Boolean.TRUE, pass, "通过线条件 _approveResult == 'agree' 应可求值");

        Object agreeCount = formula.calcFormula("_approvals.agreeCount >= 1");
        assertEquals(Boolean.TRUE, agreeCount, "_approvals 聚合字段应可按点访问求值");

        Object rejectCount = formula.calcFormula("_approvals.rejectCount == 0");
        assertEquals(Boolean.TRUE, rejectCount, "_approvals.rejectCount 求值（组 2 的 reject 不得串扰）");

        Object total = formula.calcFormula("_approvals.total == 2");
        assertEquals(Boolean.TRUE, total, "_approvals.total 只统计本组实例");
    }

    // ===================== 辅助构造 =====================

    private static ApproveRule rule(String mode, String param) {
        ApproveRule rule = new ApproveRule();
        rule.setMode(mode);
        rule.setParam(param);
        return rule;
    }

    private static SubmitOptOptions submitOptions(String userCode) {
        SubmitOptOptions options = SubmitOptOptions.create();
        options.setUserCode(userCode);
        return options;
    }

    private static FlowInstance flowInst(NodeInstance... nodeInstances) {
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("fi-1");
        flowInst.setUserCode("creator");
        List<NodeInstance> list = new ArrayList<>();
        for (NodeInstance ni : nodeInstances) {
            ni.setFlowInstId("fi-1");
            list.add(ni);
        }
        flowInst.setFlowNodeInstances(list);
        return flowInst;
    }

    private static NodeInstance completed(String nodeId, String token, String userCode, String tag) {
        NodeInstance ni = active(nodeId, token, userCode);
        ni.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        ni.setNodeOptTag(tag);
        return ni;
    }

    private static NodeInstance active(String nodeId, String token, String userCode) {
        NodeInstance ni = new NodeInstance();
        ni.setNodeInstId("inst-" + token + "-" + nodeId);
        ni.setNodeInstId(ni.getNodeInstId() + "-" + userCode);
        ni.setNodeId(nodeId);
        ni.setRunToken(token);
        ni.setUserCode(userCode);
        ni.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        // FlowInstance.getFlowNodeInstances 的 getter 按 createTime 排序，null 会 NPE
        ni.setCreateTime(new Date(Math.abs(token.hashCode()) % 1000));
        return ni;
    }
}
