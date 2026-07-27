package net.locode.platform.workflow.service;

import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;

/**
 * 工作流路由流转服务：从 FlowEngineImpl 拆出的纯流转计算（节点出口选择），无业务副作用。
 * <p>当前迁移 {@code selectNextNodeByNodeId} / {@code selectOptNodeTransition}。
 * {@code selectTransitions} 因依赖人员上下文（{@code createCalcUserUnitContext}），
 * 留待 AssigneeResolver 拆分时一并迁入。
 *
 * @see FlowOptParamOptions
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
}
