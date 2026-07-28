package net.locode.platform.workflow.service;

import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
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
