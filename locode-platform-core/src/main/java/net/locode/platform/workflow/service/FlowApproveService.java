package net.locode.platform.workflow.service;

import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.ApproveVerdict;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;

import java.util.List;
import java.util.Map;

/**
 * 审批组收敛判定服务（A2，workflow-approve-mode-plan §4.3）。
 *
 * <p>纯判定层：只依据流程实例内存数据做收敛判定与明细聚合，不做任何持久化
 * 与流转执行（执行编排在 {@code FlowExecutionServiceImpl} 提交钩子内），
 * 判定矩阵可独立单测。数据源为 {@code flowInst.getFlowNodeInstances()}
 * （执行链路经 getObjectWithReferences 加载）。</p>
 *
 * <p>审批组界定：同一节点定义（nodeId 相同）且运行令牌同组——组令牌为当前实例
 * runToken 的上层令牌（G 多实例展开的兄弟实例 token 形如 {@code 1.1/1.2/1.3}，
 * 组令牌为 {@code 1}）；单实例节点（token 无层级）以 nodeId 聚合全轮次。</p>
 */
public interface FlowApproveService {

    /**
     * 审批组收敛判定（§4.3 判定矩阵）。当前提交实例应已置完成态并携带 nodeOptTag，
     * 判定将其计入组结果：
     * <ul>
     *   <li>S 会签：组内全部已提交且无 reject → PASS；任一 reject → REJECT；否则 PENDING；</li>
     *   <li>O 或签：agree ≥ 1 → PASS；全部已提交且无 agree → REJECT；否则 PENDING；</li>
     *   <li>W 票决：agree ≥ 阈值 → PASS；剩余未提交数 + 已同意数 &lt; 阈值（不可能达标）→ REJECT；否则 PENDING；</li>
     *   <li>L/F：A3 实现串行重开分支，A2 阶段按非审批处理（返回 null）。</li>
     * </ul>
     * 同意计数包含 agree 与 agree2；已提交 = 节点态 C。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 刚提交的节点实例（nodeOptTag 已写入）
     * @param rule     审批规则（node 定义 optParam.approve 解析结果）
     * @return 收敛判定三分；L/F 模式（A2 阶段）返回 null
     */
    ApproveVerdict judgeApprove(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule);

    /**
     * 同人自动沿用前置检查（A2-7，§4.3 前置规则，审批人去重缺省生效零配置）：
     * 当前办理人在本流程已审过（全轮次已提交记录）或办理人 == 流程发起人时，
     * 自动改写提交参数为 agree + "自动通过(去重)"，沿用首次实际结果，不产生新意见。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 待提交节点实例
     * @param options  提交参数（命中时就地改写 nodeOptTag/nodeOptDesc）
     * @return true 表示已自动沿用（改写了 options）
     */
    boolean applyAutoApprove(FlowInstance flowInst, NodeInstance nodeInst, SubmitOptOptions options);

    /**
     * 聚合审批明细（内置变量 _approvals 的数据源，组内实时结果集）：
     * 组内全部实例（含未提交，result 为 null）按提交时间排序，每项
     * {@code {userCode, result, opinion, time}}。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 当前节点实例（界定审批组）
     * @return 审批明细列表
     */
    List<Map<String, Object>> collectApprovals(FlowInstance flowInst, NodeInstance nodeInst);

    /**
     * 组结果汇总计数（_approvals 聚合字段与 viewFlow approveSummary 共用）：
     * {@code {agreeCount, rejectCount, pendingCount, total}}——同意含 agree/agree2，
     * 未决为组内非完成态实例数。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 当前节点实例（界定审批组）
     * @return 汇总计数
     */
    Map<String, Object> summarizeApprovals(FlowInstance flowInst, NodeInstance nodeInst);
}
