package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.ApproveVerdict;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowApproveService;
import net.locode.platform.workflow.service.FlowAssigneeResolver;
import net.locode.platform.workflow.service.utils.ApproveSupport;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import net.locode.platform.workflow.service.utils.PageBindingSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 审批组收敛判定实现（A2，workflow-approve-mode-plan §4.3；A3-4 扩展 L/F 串行分支）。
 *
 * <p>纯判定层：依据流程实例内存中的节点实例集合做收敛判定、同人沿用检查与
 * 明细聚合（组聚合复用 {@link ApproveSupport}，与内置变量 _approvals 同一实现），
 * 不持有 DAO、不做持久化与流转执行（执行编排在
 * {@code FlowExecutionServiceImpl.submitOptInside} 审批钩子内）。</p>
 *
 * <p>A3-4 串行分支（L 逐层 / F 自由链共享同一内核，§4.4/§4.4a）：判定与下一人
 * 解析只差来源——L 取 approve.param 列表下一项（轮次推进），F 取提交参数
 * nextApprover；人员公式（initiator./preApprover. 前缀）经
 * {@link FlowAssigneeResolver} 解析（纯构造无 Spring 环境时跳过公式通道）。</p>
 */
@Service
public class FlowApproveServiceImpl implements FlowApproveService {

    /** 人员公式保留前缀（与 FlowAssigneeResolver.calcFormulaApprover 对齐） */
    private static final String FORMULA_INITIATOR = "initiator.";
    private static final String FORMULA_PRE_APPROVER = "preApprover.";

    @Autowired(required = false)
    private FlowAssigneeResolver flowAssigneeResolver;

    @Override
    public boolean isSerialMode(ApproveRule rule) {
        return rule != null && (ApproveRule.MODE_LAYER.equals(rule.getMode())
                || ApproveRule.MODE_FREE_CHAIN.equals(rule.getMode()));
    }

    @Override
    public ApproveVerdict judgeApprove(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule) {
        if (rule == null || StringUtils.isBlank(rule.getMode())) {
            return null;
        }
        // L 逐层 / F 自由链为串行重开语义，走 judgeSerialApprove
        if (isSerialMode(rule)) {
            return null;
        }

        List<NodeInstance> group = ApproveSupport.collectGroup(flowInst, nodeInst);
        Map<String, Object> summary = ApproveSupport.summarize(group);
        int agree = (int) summary.get("agreeCount");
        int reject = (int) summary.get("rejectCount");
        int pending = (int) summary.get("pendingCount");

        if (ApproveRule.MODE_COUNTERSIGN.equals(rule.getMode())) {
            // S 会签：任一 reject 立即否决；全部已提交且无 reject 通过
            if (reject > 0) {
                return ApproveVerdict.REJECT;
            }
            return pending == 0 ? ApproveVerdict.PASS : ApproveVerdict.PENDING;
        }
        if (ApproveRule.MODE_OR_SIGN.equals(rule.getMode())) {
            // O 或签：任一 agree 即通过；全部已提交且无 agree 否决
            if (agree >= 1) {
                return ApproveVerdict.PASS;
            }
            return pending == 0 ? ApproveVerdict.REJECT : ApproveVerdict.PENDING;
        }
        // W 票决：agree 达阈值通过；剩余全投同意也不可能达标则否决
        int threshold = parseVoteThreshold(rule.getParam(), group.size());
        if (threshold <= 0) {
            // 非法阈值（发布校验拦截过）按会签缺省处理
            return reject > 0 ? ApproveVerdict.REJECT
                    : (pending == 0 ? ApproveVerdict.PASS : ApproveVerdict.PENDING);
        }
        if (agree >= threshold) {
            return ApproveVerdict.PASS;
        }
        if (agree + pending < threshold) {
            return ApproveVerdict.REJECT;
        }
        return ApproveVerdict.PENDING;
    }

    /**
     * W 票决阈值解析：param &gt; 1 为整数票数；0-1 之间（含 1）为比率，
     * 按 ceil(比率 × 总数) 折算票数（3 人 0.5 比率需 2 票）。
     */
    private int parseVoteThreshold(String param, int total) {
        if (StringUtils.isBlank(param) || total <= 0) {
            return 0;
        }
        try {
            double value = Double.parseDouble(param.trim());
            if (value <= 0) {
                return 0;
            }
            if (value <= 1) {
                return (int) Math.ceil(value * total);
            }
            return (int) value;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    @Override
    public ApproveVerdict judgeSerialApprove(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule,
                                             SubmitOptOptions options, FlowVariableTranslate varTrans) {
        if (!isSerialMode(rule)) {
            return null;
        }
        // 拒绝即整链否决（§4.4a：nextApprover 与 reject 同时出现时忽略，无处加签）
        if (SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(nodeInst.getNodeOptTag())) {
            return ApproveVerdict.REJECT;
        }
        // agree 且有下一人 → PENDING（执行层重开给下一人）；无下一人 → PASS（链终止收敛）
        return StringUtils.isNotBlank(resolveNextApprover(flowInst, nodeInst, rule, options, varTrans))
                ? ApproveVerdict.PENDING
                : ApproveVerdict.PASS;
    }

    @Override
    public String resolveNextApprover(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule,
                                      SubmitOptOptions options, FlowVariableTranslate varTrans) {
        if (rule == null || options == null) {
            return null;
        }
        if (ApproveRule.MODE_FREE_CHAIN.equals(rule.getMode())) {
            // F 自由链：下一人由当前审批人在提交参数中指定，不带即链终止
            return StringUtils.trimToNull(options.getNextApprover());
        }
        // L 逐层：param 人员列表按轮次推进——已完成轮次数（组内实例数，含本次）为 0 基指针
        List<String> approverList = resolveUserList(flowInst, nodeInst, rule.getParam(), varTrans);
        if (approverList == null || approverList.isEmpty()) {
            return null;
        }
        int rounds = ApproveSupport.collectGroup(flowInst, nodeInst).size();
        return rounds < approverList.size() ? StringUtils.trimToNull(approverList.get(rounds)) : null;
    }

    @Override
    public String resolveFirstApprover(FlowInstance flowInst, NodeInstance preNodeInst,
                                       NodeInfo node, FlowVariableTranslate varTrans) {
        if (node == null) {
            return null;
        }
        ApproveRule rule = PageBindingSupport.parseApproveRule(node.getOptParam());
        if (!isSerialMode(rule)) {
            return null;
        }
        if (ApproveRule.MODE_LAYER.equals(rule.getMode())) {
            // L 首人 = 列表第 1 项
            List<String> approverList = resolveUserList(flowInst, preNodeInst, rule.getParam(), varTrans);
            return approverList == null || approverList.isEmpty() ? null : approverList.get(0);
        }
        // F 首人 = param 三态解析：流程变量 → 人员公式 → 字面 userCode
        return resolveSingleUser(flowInst, preNodeInst, rule.getParam(), varTrans);
    }

    /**
     * param 解析为有序人员列表（L 逐层）：优先流程变量（值为数组或逗号分隔），
     * 其次人员公式（公式通常解析为单人/一组主管，按解析顺序作为列表）。
     */
    private List<String> resolveUserList(FlowInstance flowInst, NodeInstance preNodeInst,
                                         String param, FlowVariableTranslate varTrans) {
        if (StringUtils.isBlank(param) || varTrans == null) {
            return null;
        }
        Object value = varTrans.getVarValue(param);
        if (value != null) {
            List<String> list = StringBaseOpt.objectToStringList(value);
            return list.isEmpty() ? null : list;
        }
        if (flowAssigneeResolver != null && isFormulaParam(param)) {
            Set<String> users = flowAssigneeResolver.calcFormulaApprover(flowInst, preNodeInst,
                    param, varTrans);
            return users == null || users.isEmpty() ? null : List.copyOf(users);
        }
        return null;
    }

    /**
     * param 解析为单个人员（F 首审人）：流程变量（多值取首项）→ 人员公式 → 字面 userCode。
     */
    private String resolveSingleUser(FlowInstance flowInst, NodeInstance preNodeInst,
                                     String param, FlowVariableTranslate varTrans) {
        if (StringUtils.isBlank(param)) {
            return null;
        }
        if (varTrans != null) {
            Object value = varTrans.getVarValue(param);
            if (value != null) {
                List<String> list = StringBaseOpt.objectToStringList(value);
                if (!list.isEmpty()) {
                    return list.get(0);
                }
            }
        }
        if (flowAssigneeResolver != null && isFormulaParam(param)) {
            Set<String> users = flowAssigneeResolver.calcFormulaApprover(flowInst, preNodeInst,
                    param, varTrans);
            return users == null || users.isEmpty() ? null : users.iterator().next();
        }
        // 字面 userCode（链头直接配置具体人员）
        return StringUtils.trimToNull(param);
    }

    private boolean isFormulaParam(String param) {
        return param.startsWith(FORMULA_INITIATOR) || param.startsWith(FORMULA_PRE_APPROVER);
    }

    @Override
    public boolean applyAutoApprove(FlowInstance flowInst, NodeInstance nodeInst, SubmitOptOptions options) {
        if (options == null || StringUtils.isBlank(options.getUserCode())) {
            return false;
        }
        // 明示拒绝不覆盖：拒绝即整组否决，是有效业务意图
        if (SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(options.getNodeOptTag())) {
            return false;
        }
        String userCode = options.getUserCode();
        boolean isCreator = userCode.equals(flowInst.getUserCode());
        boolean approvedBefore = false;
        if (flowInst.getFlowNodeInstances() != null) {
            for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
                if (!ni.getNodeInstId().equals(nodeInst.getNodeInstId())
                        && NodeInstance.NODE_STATE_COMPLETE.equals(ni.getNodeState())
                        && userCode.equals(ni.getUserCode())
                        && StringUtils.isNotBlank(ni.getNodeOptTag())) {
                    approvedBefore = true;
                    break;
                }
            }
        }
        if (!isCreator && !approvedBefore) {
            return false;
        }
        // 沿用首次实际结果：首次为 reject 时流程早已否决，走不到后续环节，统一置 agree
        options.setNodeOptTag(SubmitOptOptions.APPROVAL_RESULT_AGREE);
        options.setNodeOptDesc("自动通过(去重)");
        return true;
    }

    @Override
    public List<Map<String, Object>> collectApprovals(FlowInstance flowInst, NodeInstance nodeInst) {
        return ApproveSupport.collectDetails(ApproveSupport.collectGroup(flowInst, nodeInst));
    }

    @Override
    public Map<String, Object> summarizeApprovals(FlowInstance flowInst, NodeInstance nodeInst) {
        return ApproveSupport.summarize(ApproveSupport.collectGroup(flowInst, nodeInst));
    }
}
