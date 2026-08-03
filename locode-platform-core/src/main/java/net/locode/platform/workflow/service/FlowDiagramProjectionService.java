package net.locode.platform.workflow.service;

import java.util.Map;

/**
 * 工作流流程图投影服务：从 FlowInstManagerImpl 拆出的无状态只读计算。
 * <p>计算流程实例的流程图状态：每个节点的状态（ready/waiting/suspend/complete）
 * 与每条流转线的状态（1 已走过 / -1 未走过），供前端绘制流程图与高亮当前环节。
 */
public interface FlowDiagramProjectionService {

    /**
     * 投影流程实例的流程图状态。
     *
     * @param flowInstId 流程实例编号
     * @return Map 含 nodes（节点状态列表：id/inststate/instcount）与 steps（流转线状态列表：id/inststate）
     */
    Map<String, Object> viewFlowInstance(String flowInstId);
}
