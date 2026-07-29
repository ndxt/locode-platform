package net.locode.platform.workflow.service;

import com.centit.support.compiler.VariableTranslate;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

import java.util.Collection;
import java.util.Date;
import java.util.List;

/**
 * 工作流执行服务：从 FlowEngineImpl 拆出的流程/节点生命周期与流转执行核心。
 * <p>本服务汇聚了提交流转的强连通分量——{@code submitOptInside} / {@code createInstanceInside} /
 * {@code submitToNextNode} / {@code submitToNextRouterNode} / {@code submitToNextOptNode}
 * 递归互调，与节点/流程关闭（{@code closeNodeInstanceInside} / {@code endFlowInstance}）一并迁入。
 * 路由出口选择委托 {@link FlowRoutingService}，人员/机构解析委托 {@link FlowAssigneeResolver}。
 * {@code FlowEngine} 接口作 Facade，{@code submitOpt} / {@code createInstance} 委派本服务。
 */
public interface FlowExecutionService {

    /**
     * 创建流程实例（公开入口）：校验 options/context、从可信上下文派生归属、加载流程定义并校验租户、
     * 判断重复实例，然后委派 {@link #createInstanceInside}。对应原 FlowEngine.createInstance。
     */
    FlowInstance createInstance(CreateFlowOptions options, WorkflowExecutionContext context);

    /**
     * 提交节点（公开入口）：校验 options/context、从可信上下文派生归属，然后委派 {@link #submitOptInside}。
     * 对应原 FlowEngine.submitOpt。
     */
    List<String> submitOpt(SubmitOptOptions options, WorkflowExecutionContext context);

    /**
     * 关闭一组节点实例：状态置为 {@code targetState}（通常 {@link NodeInstance#NODE_STATE_FORCE} 强制结束 /
     * {@link NodeInstance#NODE_STATE_ROLLBACK} 回退）；等待子流程（W 态）的节点先结束其子流程。
     *
     * @param sameNodes   待关闭的节点实例
     * @param currentTime 关闭时间，写入 lastUpdateTime
     * @param userCode    操作人，写入 lastUpdator 及子流程结束人
     * @param targetState 目标节点状态（NODE_STATE_FORCE / NODE_STATE_ROLLBACK）
     */
    void closeNodeInstanceInside(Collection<NodeInstance> sameNodes, Date currentTime, String userCode, String targetState);

    /**
     * 结束流程实例（置完成态）并创建结束节点实例。
     */
    void endFlowInstance(FlowInstance flowInst, FlowInfo flowInfo, NodeInfo endNode,
                         String transPath, FlowTransition trans,
                         String preNodeInstId, String userCode, String unitCode,
                         FlowVariableTranslate varTrans);

    /**
     * 创建流程实例（或子流程实例）并提交首节点。对应 FlowEngine.createInstance。
     */
    FlowInstance createInstanceInside(CreateFlowOptions options, VariableTranslate varTrans);

    /**
     * 提交节点（入口重载）：按 nodeInstId 装载节点/流程实例后委派核心重载。
     */
    List<String> submitOptInside(SubmitOptOptions options, VariableTranslate varTrans,
                                 boolean saveOptions, boolean saveLog, boolean isSkipNode);

    /**
     * 提交节点（核心重载）：校验状态/人员 → 完成本节点 → 选出口流转 → 创建下一节点。
     */
    List<String> submitOptInside(SubmitOptOptions options, NodeInstance nodeInst, FlowInstance flowInst,
                                 VariableTranslate varTrans, boolean saveOptions, boolean saveLog, boolean isSkipNode);

    /**
     * 提交到下一节点：按下一节点类型分发到路由节点 / 结束节点 / 业务节点。
     */
    List<String> submitToNextNode(NodeInfo nextNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
                                  NodeInstance preNodeInst, String transPath, FlowTransition nodeTran,
                                  FlowOptParamOptions options, FlowVariableTranslate varTrans);

    /**
     * 提交到下一路由节点：处理分支/并行/汇聚/多实例/游离的路由分发。
     */
    List<String> submitToNextRouterNode(NodeInfo nextRouterNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
                                        NodeInstance preNodeInst, String transPath, FlowTransition trans,
                                        FlowOptParamOptions options, FlowVariableTranslate flowVarTrans);

    /**
     * 提交到下一业务节点：创建节点实例、分配人员/机构、阶段计时、通知、自动执行。
     */
    List<String> submitToNextOptNode(NodeInfo nextOptNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
                                     NodeInstance preNodeInst, String transPath, FlowTransition trans, FlowOptParamOptions options,
                                     FlowVariableTranslate varTrans);
}
