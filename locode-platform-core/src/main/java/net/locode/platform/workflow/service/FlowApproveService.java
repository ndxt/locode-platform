package net.locode.platform.workflow.service;

import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.ApproveVerdict;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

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
 *
 * <p>A3-4 串行模式（L 逐层 / F 自由链）：同一串行内核——当前实例提交后判定
 * （§4.4/§4.4a），reject 整链否决；agree 且能解析出下一审批人 → PENDING
 * （由执行层重开节点给下一人）；agree 且无下一人 → PASS（链终止收敛）。</p>
 */
public interface FlowApproveService {

    /**
     * 判定是否串行审批模式（L 逐层 / F 自由链）。
     *
     * @param rule 审批规则（可为 null）
     * @return true 表示 L/F 串行模式
     */
    boolean isSerialMode(ApproveRule rule);

    /**
     * 审批组收敛判定（§4.3 判定矩阵，S/O/W 并行模式）。当前提交实例应已置完成态
     * 并携带 nodeOptTag，判定将其计入组结果：
     * <ul>
     *   <li>S 会签：组内全部已提交且无 reject → PASS；任一 reject → REJECT；否则 PENDING；</li>
     *   <li>O 或签：agree ≥ 1 → PASS；全部已提交且无 agree → REJECT；否则 PENDING；</li>
     *   <li>W 票决：agree ≥ 阈值 → PASS；剩余未提交数 + 已同意数 &lt; 阈值（不可能达标）→ REJECT；否则 PENDING。</li>
     * </ul>
     * 同意计数包含 agree 与 agree2；已提交 = 节点态 C。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 刚提交的节点实例（nodeOptTag 已写入）
     * @param rule     审批规则（node 定义 optParam.approve 解析结果）
     * @return 收敛判定三分；L/F 串行模式返回 null（走 {@link #judgeSerialApprove}）
     */
    ApproveVerdict judgeApprove(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule);

    /**
     * L/F 串行模式判定（A3-4，§4.4/§4.4a）：当前实例 reject → REJECT（整链否决，
     * 提交参数 nextApprover 忽略）；agree 且能解析出下一审批人 → PENDING（执行层
     * 重开节点给下一人）；agree 且无下一人（L 列表耗尽 / F 不带 nextApprover）→ PASS。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 刚提交的节点实例（nodeOptTag 已写入）
     * @param rule     审批规则（L/F 模式）
     * @param options  提交参数（F 模式取 nextApprover）
     * @param varTrans 流程变量翻译（L 模式取 param 人员列表变量）
     * @return 收敛判定三分；非串行模式返回 null
     */
    ApproveVerdict judgeSerialApprove(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule,
                                      SubmitOptOptions options, FlowVariableTranslate varTrans);

    /**
     * 解析串行审批的下一审批人（A3-4）：L = approve.param 人员列表变量按轮次
     * 推进的下一项（已完成轮次数为指针，列表耗尽返回 null）；F = 本次提交参数
     * nextApprover（reject 时忽略——整链否决无处加签）。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 刚提交的节点实例
     * @param rule     审批规则（L/F 模式）
     * @param options  提交参数（F 模式取 nextApprover）
     * @param varTrans 流程变量翻译（L 模式取 param 人员列表变量）
     * @return 下一审批人 userCode；链终止（无下一人）返回 null
     */
    String resolveNextApprover(FlowInstance flowInst, NodeInstance nodeInst, ApproveRule rule,
                               SubmitOptOptions options, FlowVariableTranslate varTrans);

    /**
     * 解析串行审批节点的首审批人（A3-4，节点到达时锁定办理人）：
     * L = param 人员列表变量第 1 项；F = param 三态解析（流程变量 → 人员公式
     * {@code initiator.} / {@code preApprover.} 前缀表达式 → 字面 userCode）。
     * 解析失败返回 null，由执行层回退到常规人员分配。
     *
     * @param flowInst    流程实例
     * @param preNodeInst 上一节点实例（人员公式的 preApprover 来源，可为 null）
     * @param node        审批节点定义（optParam.approve 规则来源）
     * @param varTrans    流程变量翻译
     * @return 首审批人 userCode；非串行审批节点或解析失败返回 null
     */
    String resolveFirstApprover(FlowInstance flowInst, NodeInstance preNodeInst,
                                NodeInfo node, FlowVariableTranslate varTrans);

    /**
     * 同人自动沿用前置检查（A2-7，§4.3 前置规则，审批人去重缺省生效零配置）：
     * 当前办理人在本流程<b>曾同意</b>过（全轮次 agree/agree2 记录——曾 reject 不算，
     * M2 修复：非 end 拒绝策略下流程继续运行，曾拒者须正常提交真实意见）或
     * 办理人 == 流程发起人时，自动改写提交参数为 agree + "自动通过(去重)"，
     * 沿用首次同意，不产生新意见。
     *
     * @param flowInst 流程实例（需已加载节点实例集合）
     * @param nodeInst 待提交节点实例
     * @param options  提交参数（命中时就地改写 nodeOptTag/nodeOptDesc）
     * @param approveNodeIds 带 approve 规则的节点定义 ID 集合——已审集合只统计
     *                       审批节点的历史（R4，交叉检查 B4 修复：非审批节点的
     *                       nodeOptTag 是自由用法，"agree" 字样不得污染去重判定）；
     *                       传 null 不过滤（兼容旧行为）
     * @return true 表示已自动沿用（改写了 options）
     */
    boolean applyAutoApprove(FlowInstance flowInst, NodeInstance nodeInst, SubmitOptOptions options,
                             java.util.Set<String> approveNodeIds);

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
