package net.locode.platform.workflow.service;

import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

import java.util.Collection;
import java.util.Date;

/**
 * 工作流执行服务：从 FlowEngineImpl 拆出的流程/节点生命周期与流转执行核心。
 * <p>本步先迁入节点/流程关闭逻辑（独立、无副作用外溢）：
 * {@code closeNodeInstanceInside} / {@code endFlowInstance}。
 * <p>提交流转核心（{@code submitOptInside} / {@code createInstanceInside} /
 * {@code submitToNextNode} 系列）将随后迁入——它们递归互调，属同一强连通分量，必须一并迁移。
 */
public interface FlowExecutionService {

    /**
     * 关闭一组节点实例：状态置为无效；等待子流程（W 态）的节点先结束其子流程。
     *
     * @param sameNodes  待关闭节点实例
     * @param currentTime 关闭时间
     * @param userCode   操作人
     */
    void closeNodeInstanceInside(Collection<NodeInstance> sameNodes, Date currentTime, String userCode);

    /**
     * 结束流程实例（置完成态）并创建结束节点实例。
     *
     * @param flowInst      流程实例
     * @param flowInfo      流程定义
     * @param endNode       结束节点定义
     * @param transPath     流转路径
     * @param trans         触发结束的流转（可为 null）
     * @param preNodeInstId 前置节点实例号
     * @param userCode      操作人
     * @param unitCode      操作机构
     * @param varTrans      流程变量翻译
     */
    void endFlowInstance(FlowInstance flowInst, FlowInfo flowInfo, NodeInfo endNode,
                         String transPath, FlowTransition trans,
                         String preNodeInstId, String userCode, String unitCode,
                         FlowVariableTranslate varTrans);
}
