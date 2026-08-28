package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.ApproveVerdict;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowApproveService;
import net.locode.platform.workflow.service.utils.ApproveSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * 审批组收敛判定实现（A2，workflow-approve-mode-plan §4.3）。
 *
 * <p>纯判定层：依据流程实例内存中的节点实例集合做收敛判定、同人沿用检查与
 * 明细聚合（组聚合复用 {@link ApproveSupport}，与内置变量 _approvals 同一实现），
 * 不持有 DAO、不做持久化与流转执行（执行编排在
 * {@code FlowExecutionServiceImpl.submitOptInside} 审批钩子内）。</p>
 */
@Service
public class FlowApproveServiceImpl implements FlowApproveService {

    @Override
    public ApproveVerdict judgeApprove(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule) {
        if (rule == null || StringUtils.isBlank(rule.getMode())) {
            return null;
        }
        // L 逐层 / F 自由链为串行重开语义，A3 在本服务内扩展串行分支，A2 阶段不判定
        if (ApproveRule.MODE_LAYER.equals(rule.getMode())
                || ApproveRule.MODE_FREE_CHAIN.equals(rule.getMode())) {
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
