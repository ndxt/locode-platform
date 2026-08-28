package net.locode.platform.workflow.service.utils;

import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 审批组内存聚合工具（A2，workflow-approve-mode-plan §4.3/§4.3a）：
 * 组界定、明细聚合与结果计数。供 {@code FlowApproveServiceImpl}（收敛判定）与
 * {@code FlowVariableTranslate}（内置变量 _approvals 求值）共用同一实现，
 * 纯内存计算无持久化依赖。
 */
public final class ApproveSupport {

    private ApproveSupport() {
    }

    /**
     * 同意类结果判定：agree / agree2 均计入同意（§4.2，有条件同意视为同意类）。
     */
    public static boolean isAgreeTag(String tag) {
        return SubmitOptOptions.APPROVAL_RESULT_AGREE.equals(tag)
                || SubmitOptOptions.APPROVAL_RESULT_AGREE2.equals(tag);
    }

    /**
     * 审批组界定（§4.3 收敛执行点第 1 步）：同 nodeId + 同组令牌（当前实例
     * runToken 的上层令牌）。G 多实例展开的组内兄弟 token 形如 1.1/1.2/1.3，
     * 组令牌同为 "1"，与并行其他审批组（组令牌不同）天然隔离。
     * L/F 串行轮次实例 token 形如 X.2/X.3（首实例 X，A3-4 重开递增），
     * 组令牌取 {@link #serialGroupToken}——token 本身等于组令牌的实例
     * （首实例）同组聚合，实现 _approvals 全轮次聚合（§4.4 第 6 条）。
     */
    public static List<NodeInstance> collectGroup(FlowInstance flowInst, NodeInstance nodeInst) {
        List<NodeInstance> group = new ArrayList<>();
        if (flowInst == null || flowInst.getFlowNodeInstances() == null) {
            group.add(nodeInst);
            return group;
        }
        String groupToken = serialGroupToken(nodeInst);
        for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
            if (ni.getNodeId() != null && ni.getNodeId().equals(nodeInst.getNodeId())
                    && (NodeInstance.calcSuperToken(ni.getRunToken()).equals(groupToken)
                    || ni.getRunToken().equals(groupToken))) {
                group.add(ni);
            }
        }
        return group;
    }

    /**
     * 审批组令牌：runToken 有层级取上层令牌（G 组 / 串行轮次实例），
     * 无层级（串行首实例、单实例节点）取自身——保证 L/F 全轮次与首实例同组。
     */
    public static String serialGroupToken(NodeInstance nodeInst) {
        if (nodeInst == null || nodeInst.getRunToken() == null) {
            return "";
        }
        String superToken = NodeInstance.calcSuperToken(nodeInst.getRunToken());
        return superToken.isEmpty() ? nodeInst.getRunToken() : superToken;
    }

    /**
     * 组审批明细（内置变量 _approvals 的 list 项）：组内全部实例（含未提交，
     * result/opinion/time 为 null）按提交时间排序，每项
     * {@code {userCode, result, opinion, time}}。
     */
    public static List<Map<String, Object>> collectDetails(List<NodeInstance> group) {
        List<NodeInstance> sorted = new ArrayList<>(group);
        sorted.sort(Comparator.comparing(NodeInstance::getCreateTime,
                Comparator.nullsLast(Comparator.naturalOrder())));
        List<Map<String, Object>> approvals = new ArrayList<>(sorted.size());
        for (NodeInstance ni : sorted) {
            boolean submitted = NodeInstance.NODE_STATE_COMPLETE.equals(ni.getNodeState());
            Map<String, Object> item = new HashMap<>(8);
            item.put("userCode", ni.getUserCode());
            item.put("result", submitted ? ni.getNodeOptTag() : null);
            item.put("opinion", submitted ? ni.getNodeOptDesc() : null);
            item.put("time", submitted ? ni.getLastUpdateTime() : null);
            approvals.add(item);
        }
        return approvals;
    }

    /**
     * 组结果计数（_approvals 聚合字段与 viewFlow approveSummary 共用）：
     * {@code {agreeCount, rejectCount, pendingCount, total}}——同意含 agree/agree2，
     * 未决为组内非完成态实例数。
     */
    public static Map<String, Object> summarize(List<NodeInstance> group) {
        int agree = 0;
        int reject = 0;
        int pending = 0;
        for (NodeInstance ni : group) {
            if (NodeInstance.NODE_STATE_COMPLETE.equals(ni.getNodeState())) {
                String tag = ni.getNodeOptTag();
                if (SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(tag)) {
                    reject++;
                } else if (isAgreeTag(tag)) {
                    agree++;
                }
            } else {
                pending++;
            }
        }
        Map<String, Object> summary = new HashMap<>(8);
        summary.put("agreeCount", agree);
        summary.put("rejectCount", reject);
        summary.put("pendingCount", pending);
        summary.put("total", group.size());
        return summary;
    }
}
