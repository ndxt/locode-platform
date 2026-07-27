package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.FlowTransitionDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowAssigneeResolver;
import net.locode.platform.workflow.service.FlowRoutingService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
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

    @Autowired
    private FlowTransitionDao flowTransitionDao;

    @Autowired
    private NodeInfoDao nodeInfoDao;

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
            VariableFormula formula = new VariableFormula();
            formula.setTrans(varTrans);
            formula.setExtendFuncMap(
                    FlowOptUtils.createExtendFuncMap(() -> flowAssigneeResolver.createCalcUserUnitContext(flowInst,
                            preNodeInst, nodeToken, currNode, options, varTrans)));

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
                for (FlowTransition trans : transList) {
                    if ("else".equalsIgnoreCase(trans.getTransCondition())) {
                        selTrans.add(trans);
                        break;
                    }
                }
            }
        } else {
            selTrans.add(transList.get(0));
        }
        return selTrans;
    }

    private String getI18nMessage(String code, Locale currLocale, Object... args) {
        return this.messageSource.getMessage(code, args, "Message:" + code, currLocale);
    }
}
