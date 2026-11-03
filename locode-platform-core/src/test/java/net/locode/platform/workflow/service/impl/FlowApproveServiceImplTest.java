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

    // ===================== L/F 串行判定（A3-4，§4.4/§4.4a） =====================

    @Test
    void judgeSerialApprove_L_agreeWithNextApproverPending() {
        // L 逐层：列表 [u1,u2,u3]，首实例（token 1）u1 agree → 下一人 u2 → PENDING（重开）
        NodeInstance first = completed("n1", "1", "u1", "agree");
        FlowInstance flowInst = flowInst(first);
        FlowVariableTranslate varTrans = new FlowVariableTranslate(first, flowInst);
        varTrans.setInnerVariable("approverList", first.getRunToken(),
                java.util.Arrays.asList("u1", "u2", "u3"));
        assertEquals(ApproveVerdict.PENDING, service.judgeSerialApprove(flowInst, first,
                rule("L", "approverList"), submitOptions("u1"), varTrans));
        assertEquals("u2", service.resolveNextApprover(flowInst, first,
                rule("L", "approverList"), submitOptions("u1"), varTrans));
    }

    @Test
    void judgeSerialApprove_L_midRoundAdvancesByRounds() {
        // 第 2 轮（token 1.2）提交后：组内 2 实例 → 指针推进到列表第 3 项 u3
        NodeInstance first = completed("n1", "1", "u1", "agree");
        NodeInstance second = completed("n1", "1.2", "u2", "agree");
        FlowInstance flowInst = flowInst(first, second);
        FlowVariableTranslate varTrans = new FlowVariableTranslate(second, flowInst);
        varTrans.setInnerVariable("approverList", "1", java.util.Arrays.asList("u1", "u2", "u3"));
        assertEquals("u3", service.resolveNextApprover(flowInst, second,
                rule("L", "approverList"), submitOptions("u2"), varTrans));
        assertEquals(ApproveVerdict.PENDING, service.judgeSerialApprove(flowInst, second,
                rule("L", "approverList"), submitOptions("u2"), varTrans));
    }

    @Test
    void judgeSerialApprove_L_lastRoundAgreePasses() {
        // 列表 2 人：第 2 轮（末人）agree → 无下一人 → PASS（链终止收敛）
        NodeInstance first = completed("n1", "1", "u1", "agree");
        NodeInstance second = completed("n1", "1.2", "u2", "agree");
        FlowInstance flowInst = flowInst(first, second);
        FlowVariableTranslate varTrans = new FlowVariableTranslate(second, flowInst);
        varTrans.setInnerVariable("approverList", "1", java.util.Arrays.asList("u1", "u2"));
        assertEquals(ApproveVerdict.PASS, service.judgeSerialApprove(flowInst, second,
                rule("L", "approverList"), submitOptions("u2"), varTrans));
        assertNull(service.resolveNextApprover(flowInst, second,
                rule("L", "approverList"), submitOptions("u2"), varTrans));
    }

    @Test
    void judgeSerialApprove_serialAggregatesAllRounds() {
        // 串行组聚合：首实例（token 1）与轮次实例（1.2/1.3）同组——_approvals 聚合全轮次
        NodeInstance first = completed("n1", "1", "u1", "agree");
        NodeInstance second = completed("n1", "1.2", "u2", "agree");
        NodeInstance third = active("n1", "1.3", "u3");
        FlowInstance flowInst = flowInst(first, second, third);
        Map<String, Object> summary = service.summarizeApprovals(flowInst, third);
        assertEquals(2, summary.get("agreeCount"));
        assertEquals(1, summary.get("pendingCount"));
        assertEquals(3, summary.get("total"), "串行全轮次（含首实例）应聚合为同组");
    }

    @Test
    void judgeSerialApprove_F_nextApproverPending() {
        // F 自由链：agree + 提交参数 nextApprover → PENDING（重开给被加签人）
        NodeInstance first = completed("n1", "1", "u1", "agree");
        FlowInstance flowInst = flowInst(first);
        SubmitOptOptions options = submitOptions("u1");
        options.setNextApprover("u2");
        assertEquals(ApproveVerdict.PENDING, service.judgeSerialApprove(flowInst, first,
                rule("F", "u1"), options, new FlowVariableTranslate(first, flowInst)));
        assertEquals("u2", service.resolveNextApprover(flowInst, first,
                rule("F", "u1"), options, new FlowVariableTranslate(first, flowInst)));
    }

    @Test
    void judgeSerialApprove_F_agreeWithoutNextPasses() {
        // F：agree 不带 nextApprover → 链终止收敛通过
        NodeInstance first = completed("n1", "1", "u1", "agree");
        FlowInstance flowInst = flowInst(first);
        assertEquals(ApproveVerdict.PASS, service.judgeSerialApprove(flowInst, first,
                rule("F", "u1"), submitOptions("u1"), new FlowVariableTranslate(first, flowInst)));
    }

    @Test
    void judgeSerialApprove_rejectRejectsAndIgnoresNextApprover() {
        // L/F：reject 即整链否决；F 的 nextApprover 与 reject 同时出现时忽略（§4.4a）
        NodeInstance rejected = completed("n1", "1", "u1", "reject");
        FlowInstance flowInst = flowInst(rejected);
        assertEquals(ApproveVerdict.REJECT, service.judgeSerialApprove(flowInst, rejected,
                rule("L", "approverList"), submitOptions("u1"), new FlowVariableTranslate(rejected, flowInst)));
        SubmitOptOptions withNext = submitOptions("u1");
        withNext.setNextApprover("u2");
        assertEquals(ApproveVerdict.REJECT, service.judgeSerialApprove(flowInst, rejected,
                rule("F", "u1"), withNext, new FlowVariableTranslate(rejected, flowInst)));
    }

    @Test
    void judgeSerialApprove_nonSerialReturnsNull() {
        FlowInstance flowInst = flowInst(active("n1", "1.1", "u1"));
        assertNull(service.judgeSerialApprove(flowInst, flowInst.getFlowNodeInstances().get(0),
                rule("S", null), submitOptions("u1"), new FlowVariableTranslate(
                        flowInst.getFlowNodeInstances().get(0), flowInst)));
        assertNull(service.judgeSerialApprove(flowInst, flowInst.getFlowNodeInstances().get(0),
                null, submitOptions("u1"), null));
    }

    @Test
    void resolveNextApprover_L_literalListFallback() {
        // E-6：param 为字面有序列表（面板"指定人员"形态，逗号分隔 userCode），
        // 变量查不到时兜底按字面列表推进
        NodeInstance first = completed("n1", "1", "u1", "agree");
        FlowInstance flowInst = flowInst(first);
        FlowVariableTranslate varTrans = new FlowVariableTranslate(first, flowInst);
        assertEquals("u2", service.resolveNextApprover(flowInst, first,
                rule("L", "u1,u2,u3"), submitOptions("u1"), varTrans));
    }

    @Test
    void resolveFirstApprover_L_takesFirstListItem() throws Exception {
        // L 首人 = param 列表第 1 项（节点到达时锁定）
        FlowInstance flowInst = flowInst(active("n0", "1", "creator"));
        FlowVariableTranslate varTrans = new FlowVariableTranslate(
                flowInst.getFlowNodeInstances().get(0), flowInst);
        varTrans.setInnerVariable("approverList", "1", java.util.Arrays.asList("u1", "u2"));

        net.locode.platform.workflow.po.NodeInfo node = new net.locode.platform.workflow.po.NodeInfo();
        node.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject(
                "{\"approve\":{\"mode\":\"L\",\"param\":\"approverList\"}}"));
        assertEquals("u1", service.resolveFirstApprover(flowInst, null, node, varTrans));
    }

    @Test
    void resolveFirstApprover_F_literalUserAndVariable() throws Exception {
        FlowInstance flowInst = flowInst(active("n0", "1", "creator"));
        NodeInstance anchor = flowInst.getFlowNodeInstances().get(0);

        // F 首人 = 字面 userCode（非变量非公式）
        net.locode.platform.workflow.po.NodeInfo literalNode = new net.locode.platform.workflow.po.NodeInfo();
        literalNode.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject(
                "{\"approve\":{\"mode\":\"F\",\"param\":\"u9\"}}"));
        assertEquals("u9", service.resolveFirstApprover(flowInst, null, literalNode,
                new FlowVariableTranslate(anchor, flowInst)));

        // F 首人 = 流程变量（多值取首项）
        FlowVariableTranslate varTrans = new FlowVariableTranslate(anchor, flowInst);
        varTrans.setInnerVariable("chainHead", "1", java.util.Arrays.asList("u7", "u8"));
        net.locode.platform.workflow.po.NodeInfo varNode = new net.locode.platform.workflow.po.NodeInfo();
        varNode.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject(
                "{\"approve\":{\"mode\":\"F\",\"param\":\"chainHead\"}}"));
        assertEquals("u7", service.resolveFirstApprover(flowInst, null, varNode, varTrans));
    }

    @Test
    void resolveFirstApprover_nonSerialOrMissingListNull() {
        FlowInstance flowInst = flowInst(active("n0", "1", "creator"));
        NodeInstance anchor = flowInst.getFlowNodeInstances().get(0);
        FlowVariableTranslate varTrans = new FlowVariableTranslate(anchor, flowInst);

        // 非 L/F 节点（无 approve 键 / S 模式）→ null（走常规人员分配）
        net.locode.platform.workflow.po.NodeInfo plainNode = new net.locode.platform.workflow.po.NodeInfo();
        assertNull(service.resolveFirstApprover(flowInst, null, plainNode, varTrans));
        net.locode.platform.workflow.po.NodeInfo sNode = new net.locode.platform.workflow.po.NodeInfo();
        sNode.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject("{\"approve\":{\"mode\":\"S\"}}"));
        assertNull(service.resolveFirstApprover(flowInst, null, sNode, varTrans));

        // L 但列表变量不存在 → E-6 起字面兜底（"missingVar" 当作字面条目）；
        // 此类笔误由 E-1 审批人存在性校验在到达/重开侧拦截（非法用户即报错）
        net.locode.platform.workflow.po.NodeInfo lNode = new net.locode.platform.workflow.po.NodeInfo();
        lNode.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject(
                "{\"approve\":{\"mode\":\"L\",\"param\":\"missingVar\"}}"));
        assertEquals("missingVar", service.resolveFirstApprover(flowInst, null, lNode, varTrans));
    }

    @Test
    void resolveFirstApprover_formulaParamDelegatesToAssigneeResolver() throws Exception {
        // A3-5 人员公式（initiator./preApprover. 前缀）经 FlowAssigneeResolver 解析；
        // 纯 new 构造时 resolver 为 null（公式通道跳过），此处反射注入 mock 验证接线
        FlowInstance flowInst = flowInst(active("n0", "1", "creator"));
        NodeInstance anchor = flowInst.getFlowNodeInstances().get(0);
        FlowVariableTranslate varTrans = new FlowVariableTranslate(anchor, flowInst);

        net.locode.platform.workflow.service.FlowAssigneeResolver resolver =
                org.mockito.Mockito.mock(net.locode.platform.workflow.service.FlowAssigneeResolver.class);
        org.mockito.Mockito.when(resolver.calcFormulaApprover(flowInst, null, "initiator.leader"))
                .thenReturn(new java.util.LinkedHashSet<>(List.of("boss")));
        java.lang.reflect.Field field = FlowApproveServiceImpl.class.getDeclaredField("flowAssigneeResolver");
        field.setAccessible(true);
        field.set(service, resolver);

        try {
            // F 首人 = 公式解析结果（单人）
            net.locode.platform.workflow.po.NodeInfo fNode = new net.locode.platform.workflow.po.NodeInfo();
            fNode.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject(
                    "{\"approve\":{\"mode\":\"F\",\"param\":\"initiator.leader\"}}"));
            assertEquals("boss", service.resolveFirstApprover(flowInst, null, fNode, varTrans));

            // L 首人 = 公式解析列表首项（公式无对应变量时按解析顺序作为逐层列表）
            org.mockito.Mockito.when(resolver.calcFormulaApprover(flowInst, null, "preApprover.leader"))
                    .thenReturn(new java.util.LinkedHashSet<>(List.of("l1", "l2")));
            net.locode.platform.workflow.po.NodeInfo lNode = new net.locode.platform.workflow.po.NodeInfo();
            lNode.setOptParam(com.alibaba.fastjson2.JSONObject.parseObject(
                    "{\"approve\":{\"mode\":\"L\",\"param\":\"preApprover.leader\"}}"));
            assertEquals("l1", service.resolveFirstApprover(flowInst, null, lNode, varTrans));
        } finally {
            field.set(service, null);
        }
    }

    // ===================== 同人自动沿用（A2-7） =====================

    @Test
    void findAutoApproval_matchesTargetAssigneeAndReturnsAuditSource() {
        NodeInstance prior = completed("n0", "1", "u1", "agree");
        NodeInstance next = active("n1", "1.1", "u1");
        FlowInstance flowInst = flowInst(prior, next);
        var automatic = service.findAutoApproval(flowInst, next, rule("F", "u1"), java.util.Set.of("n0", "n1"));
        assertNotNull(automatic);
        assertEquals(prior.getNodeInstId(), automatic.sourceNodeInstId());
        assertNull(next.getNodeOptTag(), "判定不得改写节点状态或人工意见");
        assertNull(service.findAutoApproval(flowInst, active("n1", "1.1", "u2"),
                rule("F", "u1"), java.util.Set.of("n0", "n1")));
    }

    @Test
    void findAutoApproval_creatorCanBeCompletedAutomatically() {
        // 发起人 u9 自审：办理人 == 流程创建人 → 自动 agree
        FlowInstance flowInst = flowInst(active("n1", "1.1", "u9"));
        flowInst.setUserCode("u9");
        var automatic = service.findAutoApproval(flowInst, flowInst.getFlowNodeInstances().get(0),
                rule("S", null), java.util.Set.of("n1"));
        assertNotNull(automatic);
        assertNull(automatic.sourceNodeInstId());
    }

    @Test
    void findAutoApproval_disabledRuleRequiresActualApproval() {
        FlowInstance flowInst = flowInst(
                completed("n0", "1", "u1", "agree"),
                active("n1", "1.1", "u1"));
        ApproveRule rule = rule("F", "u1");
        rule.setDedup(false);
        assertNull(service.findAutoApproval(flowInst, flowInst.getFlowNodeInstances().get(1),
                rule, java.util.Set.of("n0", "n1")));
    }

    @Test
    void findAutoApproval_freshUserRequiresActualApproval() {
        FlowInstance flowInst = flowInst(completed("n0", "1", "u1", "agree"));
        flowInst.setUserCode("u9");
        assertNull(service.findAutoApproval(flowInst, active("n1", "1.1", "u2"),
                rule("S", null), java.util.Set.of("n0", "n1")));
    }

    @Test
    void findAutoApproval_rejectHistoryDoesNotCarryOver() {
        // M2 修复：曾 reject 的用户不算"已审过"——非 end 拒绝策略下流程继续运行，
        // 该用户再到达后续审批节点时须正常提交真实意见，不得被自动沿用翻转为 agree
        FlowInstance flowInst = flowInst(
                completed("n0", "1", "u1", "reject"),
                active("n1", "1.1", "u1"));
        flowInst.setUserCode("u9");
        assertNull(service.findAutoApproval(flowInst, flowInst.getFlowNodeInstances().get(1),
                rule("F", "u1"), java.util.Set.of("n0", "n1")));
    }

    @Test
    void findAutoApproval_nonApproveNodeTagDoesNotPollute() {
        // R4（交叉检查 B4）：非审批节点（不在 approveNodeIds 集合中）的自由 tag
        // "agree" 不得计入已审集合——否则业务节点写过 "agree" 的用户到后续审批
        // 节点会被误判已审自动通过
        FlowInstance flowInst = flowInst(
                completed("biz1", "1", "u1", "agree"),
                active("n1", "1.1", "u1"));
        flowInst.setUserCode("u9");
        assertNull(service.findAutoApproval(flowInst, flowInst.getFlowNodeInstances().get(1),
                rule("O", null), java.util.Set.of("n1")),
                "非审批节点的 agree tag 不得触发自动沿用");
    }

    @Test
    void layerAlwaysRequiresActualApprovalIncludingCreatorAndEarlierNodes() {
        NodeInstance prior = completed("n0", "1", "u1", "agree");
        NodeInstance next = active("n1", "2", "u1");
        FlowInstance flowInst = flowInst(prior, next);
        flowInst.setUserCode("u1");
        assertNull(service.findAutoApproval(flowInst, next, rule("L", "u1,u2,u1"),
                java.util.Set.of("n0", "n1")));
    }

    @Test
    void layerCollapsesAdjacentUsersButKeepsNonAdjacentRepeat() {
        NodeInstance first = completed("n1", "1", "u1", "agree");
        NodeInstance second = completed("n1", "1.2", "u2", "agree");
        FlowInstance flowInst = flowInst(first, second);
        FlowVariableTranslate variables = new FlowVariableTranslate(second, flowInst);
        assertEquals("u1", service.resolveNextApprover(flowInst, second,
                rule("L", "u1,u2,u1"), submitOptions("u2"), variables));
        assertEquals("u1", service.resolveNextApprover(flowInst, second,
                rule("L", "u1,u1,u2,u2,u1"), submitOptions("u2"), variables));
        variables.setInnerVariable("orderedList", "1", List.of(" u1 ", "u1", "u2", " u2 ", "u1"));
        assertEquals("u1", service.resolveNextApprover(flowInst, second,
                rule("L", "orderedList"), submitOptions("u2"), variables));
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
    void deferredArrivalContextKeepsItsOwnUserCursor() {
        NodeInstance first = active("n1", "1.1", "u1");
        NodeInstance second = active("n1", "1.2", "u2");
        FlowVariableTranslate variables = new FlowVariableTranslate(first, flowInst(first, second));
        variables.setInnerVariable("cursor", "1", "u1");
        FlowVariableTranslate firstArrival = variables.snapshot();
        variables.setNodeInst(second);
        variables.setInnerVariable("cursor", "1", "u2");
        assertEquals("u1", firstArrival.getVarValue("cursor"));
        assertEquals("u2", variables.getVarValue("cursor"));
    }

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
