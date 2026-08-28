package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.compiler.VariableTranslate;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowAssigneeResolver;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowRoutingService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 工作流路由流转服务实现：节点出口选择，无业务副作用。
 * 分支/并行条件计算引用的人员变量由 {@link FlowAssigneeResolver} 提供。
 */
@Service
public class FlowRoutingServiceImpl implements FlowRoutingService {

    private static final Logger logger = LoggerFactory.getLogger(FlowRoutingServiceImpl.class);

    @Autowired
    private FlowTransitionDao flowTransitionDao;

    @Autowired
    private NodeInfoDao nodeInfoDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private FlowOrganizeService flowOrganizeService;
    @Autowired
    private FlowTeamService flowTeamService;

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private FlowAssigneeResolver flowAssigneeResolver;

    @Override
    public NodeInfo selectNextNodeByNodeId(String nodeId) {
        List<FlowTransition> transList = flowTransitionDao.getNodeTrans(nodeId);
        if (transList == null || transList.isEmpty()) {
            return null;
        }
        /*if(transList.size()>1){
            return null;
        }*/
        return nodeInfoDao.getObjectById(transList.get(0).getEndNodeId());
    }

    @Override
    public FlowTransition selectOptNodeTransition(NodeInfo currNode, FlowOptParamOptions options) {
        List<FlowTransition> transList = flowTransitionDao.getNodeTrans(currNode.getNodeId());
        if (transList == null || transList.isEmpty()) {
            return null;
        }
        if (transList.size() > 1) {
            throw new ObjectException(WorkflowException.FlowDefineError,
                    getI18nMessage("workflow.653.note_trans_conflict", options.getClientLocale(),
                            currNode.getFlowCode() + ":" + currNode.getFlowVersion(),
                            currNode.getNodeName()));
        }
        return transList.get(0);
    }

    @Override
    public Set<FlowTransition> selectTransitions(FlowInstance flowInst, NodeInstance preNodeInst, String nodeToken,
                                                  NodeInfo currNode, FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        List<FlowTransition> transList = flowTransitionDao.getNodeTrans(currNode.getNodeId());
        Set<FlowTransition> selTrans = new HashSet<>();
        if (transList == null || transList.isEmpty()) {
            return selTrans;
        }
        String routerType = currNode.getOptType();
        if (NodeInfo.ROUTER_TYPE_BRANCH.equals(routerType)
                || NodeInfo.ROUTER_TYPE_PARALLEL.equals(routerType)) {
            VariableFormula formula = createTransFormula(flowInst, preNodeInst, nodeToken,
                    currNode, options, varTrans);
            for (FlowTransition trans : transList) {
                if (StringUtils.isBlank(trans.getTransCondition())) {
                    throw new ObjectException(WorkflowException.FlowDefineError,
                            getI18nMessage("workflow.653.miss_trans_condition", options.getClientLocale(),
                                    currNode.getFlowCode() + ":" + currNode.getFlowVersion(),
                                    currNode.getNodeName(), trans.getTransName()));
                }
                if (BooleanBaseOpt.castObjectToBoolean(formula.calcFormula(trans.getTransCondition()), false)) {
                    //保存目标节点实例
                    selTrans.add(trans);
                    // D:分支节点 只能有一个出口
                    if (NodeInfo.ROUTER_TYPE_BRANCH.equals(routerType)) {
                        break;
                    }
                }
            }
            //如果没有后续分支检测是否有else分支
            if (selTrans.isEmpty()) {
                FlowTransition elseTran = findElseTransition(transList);
                if (elseTran != null) {
                    selTrans.add(elseTran);
                }
            }
        } else {
            selTrans.add(transList.get(0));
        }
        return selTrans;
    }

    @Override
    public FlowTransition selectApproveExitTransition(FlowInstance flowInst, NodeInstance preNodeInst,
                                                       NodeInfo currNode, FlowOptParamOptions options,
                                                       FlowVariableTranslate varTrans) {
        List<FlowTransition> transList = flowTransitionDao.getNodeTrans(currNode.getNodeId());
        if (transList == null || transList.isEmpty()) {
            throw new ObjectException(WorkflowException.NextNodeNotFound,
                    getI18nMessage("workflow.658.next_node_not_found", options.getClientLocale(),
                            currNode.getFlowCode(), currNode.getNodeId(), currNode.getNodeName()));
        }
        // 单线直取：手工配置的单出口审批节点无需条件
        if (transList.size() == 1) {
            return transList.get(0);
        }
        // 多线条件选线：与 D 分支共用求值内核（M5），通过线/否决线由线上条件数据决定
        VariableFormula formula = createTransFormula(flowInst, preNodeInst, preNodeInst.getRunToken(),
                currNode, options, varTrans);
        for (FlowTransition trans : transList) {
            if (StringUtils.isBlank(trans.getTransCondition())) {
                throw new ObjectException(WorkflowException.FlowDefineError,
                        getI18nMessage("workflow.653.miss_trans_condition", options.getClientLocale(),
                                currNode.getFlowCode() + ":" + currNode.getFlowVersion(),
                                currNode.getNodeName(), trans.getTransName()));
            }
            if (BooleanBaseOpt.castObjectToBoolean(formula.calcFormula(trans.getTransCondition()), false)) {
                return trans;
            }
        }
        // 全部条件不命中：取 else 兜底线
        FlowTransition elseTran = findElseTransition(transList);
        if (elseTran != null) {
            return elseTran;
        }
        throw new ObjectException(WorkflowException.FlowDefineError,
                getI18nMessage("workflow.653.note_trans_conflict", options.getClientLocale(),
                        currNode.getFlowCode() + ":" + currNode.getFlowVersion(),
                        currNode.getNodeName()));
    }

    /**
     * 条件选线求值内核（M5 收敛）：D/H 分支与审批出口共用——VariableFormula 挂载
     * 流程变量翻译与人员扩展函数上下文（L/P/C/F/N 人员变量在出口条件中同样可用）。
     */
    private VariableFormula createTransFormula(FlowInstance flowInst, NodeInstance preNodeInst, String nodeToken,
                                                NodeInfo currNode, FlowOptParamOptions options,
                                                FlowVariableTranslate varTrans) {
        VariableFormula formula = new VariableFormula();
        formula.setTrans(varTrans);
        formula.setExtendFuncMap(
                FlowOptUtils.createExtendFuncMap(() -> flowAssigneeResolver.createCalcUserUnitContext(flowInst,
                        preNodeInst, nodeToken, currNode, options, varTrans)));
        return formula;
    }

    /**
     * 查找 else 兜底流转线（条件选线全不命中时使用；大小写不敏感，与既有 D 分支口径一致）。
     */
    private FlowTransition findElseTransition(List<FlowTransition> transList) {
        for (FlowTransition trans : transList) {
            if ("else".equalsIgnoreCase(trans.getTransCondition())) {
                return trans;
            }
        }
        return null;
    }

    private String getI18nMessage(String code, Locale currLocale, Object... args) {
        return FlowOptUtils.getI18nMessage(messageSource, code, currLocale, args);
    }

    // ===== 流转预览（原 FlowEngine.viewNextNode/viewNextNodeOperator） =====

    private FlowInstance getFlowInstanceWithNodeInfo(String flowInstId) {
        FlowInstance flowInstance = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInstance != null) {
            if (flowInstance.getFlowNodeInstances() != null) {
                for (NodeInstance nodeInstance : flowInstance.getFlowNodeInstances()) {
                    NodeInfo node = nodeInfoDao.getObjectById(nodeInstance.getNodeId());
                    if (node != null) {
                        nodeInstance.setNodeName(node.getNodeName());
                    }
                    nodeInstance.setFlowOptName(flowInstance.getFlowOptName());
                    nodeInstance.setFlowOptId(flowInstance.getFlowOptId());
                }
            }
        }
        return flowInstance;
    }

    private Set<NodeInfo> viewRouterNextNodeInside(
            FlowInstance flowInst,
            NodeInstance preNodeInst,
            NodeInfo currNode, FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        Set<NodeInfo> nextNodes = new HashSet<>();
        Set<FlowTransition> trans = selectTransitions(flowInst,
                preNodeInst, preNodeInst.getRunToken(), currNode, options, varTrans);

        for (FlowTransition tran : trans) {
            NodeInfo tempNode = nodeInfoDao.getObjectById(tran.getEndNodeId());
            if(tempNode == null) continue;
            if (NodeInfo.NODE_TYPE_OPT.equals(tempNode.getNodeType())) {
                nextNodes.add(tempNode);
            } else if (NodeInfo.NODE_TYPE_ROUTE.equals(tempNode.getNodeType())) {
                nextNodes.addAll(
                        viewRouterNextNodeInside(flowInst,
                                preNodeInst, tempNode, options, varTrans));
            }
        }
        return nextNodes;
    }

    @Override
    public Set<NodeInfo> viewNextNode(SubmitOptOptions options) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(options.getNodeInstId());
        if (nodeInst == null) {
            logger.error("找不到节点实例：{}", options.getNodeInstId());
            return null;
        }
        FlowInstance flowInst = getFlowInstanceWithNodeInfo(nodeInst.getFlowInstId());
        if (flowInst == null) {
            logger.error("找不到流程实例：{}", nodeInst.getFlowInstId());
            return null;
        }

        NodeInfo currNode = nodeInfoDao.getObjectById(nodeInst.getNodeId());
        Set<NodeInfo> nextNodes = new HashSet<>();
        NodeInfo nextNode = selectNextNodeByNodeId(currNode.getNodeId());
        if (nextNode != null) {
            if (NodeInfo.NODE_TYPE_OPT.equals(nextNode.getNodeType())) {
                nextNodes.add(nextNode);
            } else if (NodeInfo.NODE_TYPE_ROUTE.equals(nextNode.getNodeType())) {
                FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                        nodeInst, flowInstanceDao, flowInst, flowVariableDao,
                        flowOrganizeService, flowTeamService, null);
                // 分支节点的条件
                VariableTranslate varTrans = new ObjectTranslate(
                        CollectionsOpt.unionTwoMap(options.getVariables(), options.getGlobalVariables()));
                flowVarTrans.setFlowVarTrans(varTrans);
                nextNodes = viewRouterNextNodeInside(flowInst, nodeInst, nextNode, options, flowVarTrans);
            }
        }
        return nextNodes;
    }

    @Override
    public Set<String> viewNextNodeOperator(String nextNodeId, SubmitOptOptions options) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(options.getNodeInstId());
        if (nodeInst == null) {
            logger.error("找不到节点实例：" + options.getNodeInstId());
            return null;
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            logger.error("找不到流程实例：" + nodeInst.getFlowInstId());
            return null;
        }

        //判断是否为 结束节点 A:开始 B:首节点 C:一般 D:分支 E:汇聚 F结束
        NodeInfo nextNode = nodeInfoDao.getObjectById(nextNodeId);
        //判断是否为子流程 A:一般 B:抢先机制 C:多人操作 S:子流程
        if (!NodeInfo.NODE_TYPE_SUBFLOW.equals(nextNode.getNodeType())) {
            FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                    nodeInst, flowInstanceDao, flowInst, flowVariableDao,
                    flowOrganizeService, flowTeamService, null);
            VariableTranslate varTrans = new ObjectTranslate(
                    CollectionsOpt.unionTwoMap(options.getVariables(), options.getGlobalVariables()));
            flowVarTrans.setFlowVarTrans(varTrans);

            LeftRightPair<Set<String>, Set<String>> unitAndUser =
                    flowAssigneeResolver.calcNodeUnitAndOperator(flowInst, nodeInst, nodeInst.getRunToken(),
                            nextNode, SubmitOptOptions.create().user(options.getUserCode()).unit(options.getUnitCode()),
                            flowVarTrans);

            return unitAndUser.getRight();
        }

        return new HashSet<>();
    }
}
