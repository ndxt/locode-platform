package net.locode.platform.workflow.service.utils;

import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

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
     * 串行轮次号（1 基）：token 等于组令牌为首轮（1），组令牌.数字 为该数字轮次。
     * 仅用于令牌唯一性分配（重开实例 token = 组令牌.轮次号），不作链位置语义——
     * 链位置见 {@link #countEpochRounds}（回退重到后旧轮次同组但不同 epoch）。
     */
    public static int serialRoundOf(NodeInstance nodeInst) {
        if (nodeInst == null || nodeInst.getRunToken() == null) {
            return 1;
        }
        String groupToken = serialGroupToken(nodeInst);
        String token = nodeInst.getRunToken();
        if (token.equals(groupToken)) {
            return 1;
        }
        String suffix = token.substring(groupToken.length() + 1);
        try {
            return Integer.parseInt(suffix);
        } catch (NumberFormatException e) {
            return 1;
        }
    }

    /**
     * 组内最大串行轮次号（重开实例令牌分配用，保证 token 全组唯一——
     * 回退重到后旧轮次实例仍在组内，不能从 1 重新编号）。
     */
    public static int maxSerialRound(List<NodeInstance> group) {
        int max = 0;
        for (NodeInstance ni : group) {
            max = Math.max(max, serialRoundOf(ni));
        }
        return max;
    }

    /**
     * 当前 epoch（审批链世代）的轮次数（R2，交叉检查 B2 修复）：组内与当前实例
     * 同 prevNodeInstId 的实例数。toPrev/toStart 回退会新建上一环节实例，再次到达
     * 时新首轮的 prevNodeInstId 与旧轮次不同——旧轮次（C 态有 tag，留作审计与
     * _approvals 全轮次展示）不计入当前链位置，L 逐层指针按当前 epoch 推进，
     * 杜绝"回退后旧轮次抬高指针、链条跳层直接通过"。
     */
    public static int countEpochRounds(List<NodeInstance> group, NodeInstance nodeInst) {
        int count = 0;
        for (NodeInstance ni : group) {
            if (Objects.equals(ni.getPrevNodeInstId(), nodeInst.getPrevNodeInstId())) {
                count++;
            }
        }
        return count;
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
     * {@code {agreeCount, rejectCount, pendingCount, canceledCount, total}}——
     * 同意含 agree/agree2；pending 只计活跃待办（N/W/T/S/P，即 checkIsNotCompleted）；
     * 被关闭实例（F 强制关闭 / B 回退，减签与收敛关闭即此形态）计 canceledCount，
     * <b>不参与收敛判定</b>（§5.7-6 减签口径，交叉检查 B1 修复）。
     */
    public static Map<String, Object> summarize(List<NodeInstance> group) {
        int agree = 0;
        int reject = 0;
        int pending = 0;
        int canceled = 0;
        for (NodeInstance ni : group) {
            if (NodeInstance.NODE_STATE_COMPLETE.equals(ni.getNodeState())) {
                String tag = ni.getNodeOptTag();
                if (SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(tag)) {
                    reject++;
                } else if (isAgreeTag(tag)) {
                    agree++;
                }
            } else if (ni.checkIsNotCompleted()) {
                pending++;
            } else {
                canceled++;
            }
        }
        Map<String, Object> summary = new HashMap<>(8);
        summary.put("agreeCount", agree);
        summary.put("rejectCount", reject);
        summary.put("pendingCount", pending);
        summary.put("canceledCount", canceled);
        summary.put("total", group.size());
        return summary;
    }
}
