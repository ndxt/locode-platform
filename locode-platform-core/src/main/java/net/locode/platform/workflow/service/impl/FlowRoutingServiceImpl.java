package net.locode.platform.workflow.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.FlowTransitionDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.FlowRoutingService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;

/**
 * 工作流路由流转服务实现：节点出口选择，无业务副作用。
 */
@Service
public class FlowRoutingServiceImpl implements FlowRoutingService {

    @Autowired
    private FlowTransitionDao flowTransitionDao;

    @Autowired
    private NodeInfoDao nodeInfoDao;

    @Autowired
    private MessageSource messageSource;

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

    private String getI18nMessage(String code, Locale currLocale, Object... args) {
        return this.messageSource.getMessage(code, args, "Message:" + code, currLocale);
    }
}
