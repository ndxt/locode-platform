package net.locode.platform.workflow.service;

import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

import java.util.Set;

/**
 * 工作流路由流转服务：从 FlowEngineImpl 拆出的纯流转计算（节点出口选择），无业务副作用。
 * <p>迁移 {@code selectNextNodeByNodeId} / {@code selectOptNodeTransition} / {@code selectTransitions}。
 * 其中 {@code selectTransitions} 的分支/并行条件计算依赖人员上下文，通过注入
 * {@link FlowAssigneeResolver#createCalcUserUnitContext} 获取。
 */
public interface FlowRoutingService {

    /**
     * 按节点编号取它的首个下游节点定义（仅用于无分支的单出口场景）。
     *
     * @param nodeId 当前节点编号
     * @return 下游节点定义；节点无出口时返回 null
     */
    NodeInfo selectNextNodeByNodeId(String nodeId);

    /**
     * 选择普通业务节点的唯一出口流转。节点配置了多条出口时视为流转配置冲突，抛 653。
     *
     * @param currNode 当前节点定义
     * @param options  提交参数（locale 用于错误信息本地化）
     * @return 唯一出口流转；节点无出口时返回 null
     */
    FlowTransition selectOptNodeTransition(NodeInfo currNode, FlowOptParamOptions options);

    /**
     * 选择节点出口流转集合。分支节点按条件取首个命中（支持 else 兜底）；并行节点取全部命中；普通节点取首个。
     * <p>分支/并行条件计算引用的人员变量（L/P/C/F/N）由 {@code assigneeResolver} 构建的上下文提供。
     *
     * @param flowInst    流程实例
     * @param preNodeInst 当前节点实例
     * @param nodeToken   运行令牌
     * @param currNode    当前节点定义
     * @param options     提交参数
     * @param varTrans    流程变量翻译
     * @return 命中的出口流转集合（空集合表示无出口）
     */
    Set<FlowTransition> selectTransitions(FlowInstance flowInst, NodeInstance preNodeInst, String nodeToken,
                                          NodeInfo currNode, FlowOptParamOptions options, FlowVariableTranslate varTrans);

    /**
     * 选择审批节点的收敛出口流转（A2，workflow-approve-mode-plan §4.3 出口选择机制）。
     * <p>审批节点（C 节点带 optParam.approve 规则）组收敛后的出口选择从"单线直取"
     * 切换为与 D 分支同款的条件选线：对多条出口流转线逐线求值 transCondition
     * （VariableFormula，如通过线 {@code _approveResult == 'agree'}），取首条命中；
     * 全部不命中时取 else 兜底线。仅一条出口线时直接返回（无需条件），兼容手工单线。
     * <p>与 {@link #selectTransitions} 共用求值内核（M5）：人员扩展函数
     * （L/P/C/F/N 人员变量）同样可用（通过线条件如 {@code _approvals.agreeCount >= 2}）。
     *
     * @param flowInst    流程实例（人员扩展函数上下文）
     * @param preNodeInst 刚提交的审批节点实例（人员上下文与运行令牌来源）
     * @param currNode    审批节点定义
     * @param options     提交参数（locale 用于错误信息本地化）
     * @param varTrans    流程变量翻译（求值出口条件，_approveResult 等审批变量可引用）
     * @return 命中的出口流转；无出口抛 658（NextNodeNotFound），多线条件下
     *         存在空条件或全不命中且无 else 线时抛 653（FlowDefineError）
     */
    FlowTransition selectApproveExitTransition(FlowInstance flowInst, NodeInstance preNodeInst,
                                               NodeInfo currNode, FlowOptParamOptions options,
                                               FlowVariableTranslate varTrans);

    /**
     * 预判提交后的下一步节点集合（路由节点递归展开）。
     *
     * @param options 节点提交选项（含当前 nodeInstId 与可选变量）
     * @return 下一步节点定义集合；节点/流程不存在时返回 null
     */
    Set<NodeInfo> viewNextNode(SubmitOptOptions options);

    /**
     * 预判指定下一节点的可操作人员集合（子流程节点返回空集）。
     *
     * @param nextNodeId 目标节点定义编号
     * @param options    节点提交选项（含当前 nodeInstId 与可选 user/unit）
     * @return 可操作用户代码集合
     */
    Set<String> viewNextNodeOperator(String nextNodeId, SubmitOptOptions options);
}
