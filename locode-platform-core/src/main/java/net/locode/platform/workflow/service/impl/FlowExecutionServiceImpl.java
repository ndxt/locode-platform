package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.Date;

/**
 * 工作流执行服务实现：流程/节点生命周期与流转执行核心。
 */
@Service
public class FlowExecutionServiceImpl implements FlowExecutionService {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Autowired
    private WorkCalendarManager workCalendarManager;

    @Override
    public void closeNodeInstanceInside(Collection<NodeInstance> sameNodes, Date currentTime, String userCode) {
        for (NodeInstance ni : sameNodes) {
            if (NodeInstance.NODE_STATE_WAITE_SUBPROCESS.equals(ni.getNodeState())) { //  "W" 结束子流程
                FlowInstance subFlowInst = flowInstanceDao.getObjectById(ni.getSubFlowInstId());
                if (subFlowInst != null) {
                    FlowOptUtils.endInstance(subFlowInst, "F", userCode, flowInstanceDao);
                    flowInstanceDao.updateObject(subFlowInst);
                }
            }
            ni.setNodeState(NodeInstance.NODE_STATE_FORCE);// 节点设置为无效
            ni.setLastUpdateTime(currentTime);
            ni.setLastUpdator(userCode);
            nodeInstanceDao.updateObject(ni);
        }
    }

    @Override
    public void endFlowInstance(FlowInstance flowInst, FlowInfo flowInfo, NodeInfo endNode,
                                 String transPath, FlowTransition trans,
                                 String preNodeInstId, String userCode, String unitCode,
                                 FlowVariableTranslate varTrans) {
        FlowOptUtils.endInstance(flowInst, FlowInstance.FLOW_STATE_COMPLETE, userCode, flowInstanceDao);
        NodeInstance endNodeInst =
                FlowOptUtils.createNodeInst(unitCode, userCode, flowInst,
                        null, flowInfo, endNode, trans, varTrans, workCalendarManager);
        endNodeInst.setNodeInstId(UuidOpt.getUuidAsString32());
        endNodeInst.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        Date updateTime = DatetimeOpt.currentUtilDate();
        endNodeInst.setUserCode(userCode);
        endNodeInst.setLastUpdateTime(updateTime);
        endNodeInst.setLastUpdator(userCode);
        endNodeInst.setPrevNodeInstId(preNodeInstId);
        if (trans != null) {
            if (StringUtils.isBlank(transPath)) {
                endNodeInst.setTransPath(trans.getTransId());
            } else {
                endNodeInst.setTransPath(transPath + "," + trans.getTransId());
            }
        } else {
            endNodeInst.setTransPath(transPath);
        }
        nodeInstanceDao.saveNewObject(endNodeInst);
    }
}
