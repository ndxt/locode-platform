package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowStateService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.Set;

@Service
@Transactional
public class FlowStateServiceImpl implements FlowStateService {

    private static final Set<String> MANAGED_FLOW_STATES = Set.of(
        FlowInstance.FLOW_STATE_NORMAL,
        FlowInstance.FLOW_STATE_PAUSE,
        FlowInstance.FLOW_STATE_COMPLETE,
        FlowInstance.FLOW_STATE_FORCE);
    private static final Set<String> MANAGED_NODE_STATES = Set.of(
        NodeInstance.NODE_STATE_NORMAL,
        NodeInstance.NODE_STATE_PAUSE,
        NodeInstance.NODE_STATE_COMPLETE,
        NodeInstance.NODE_STATE_FORCE);

    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    private int updateInstanceState(String flowInstId, String state, UserInfo managerUser,
                                    String adminDesc) {
        if (!MANAGED_FLOW_STATES.contains(state)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程状态不正确: " + state);
        }
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程实例不存在: " + flowInstId);
        }
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        Date updateTime = DatetimeOpt.currentUtilDate();
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);

        String actionDesc = "U";
        if (FlowInstance.FLOW_STATE_PAUSE.equals(state)
            && FlowInstance.FLOW_STATE_NORMAL.equals(flowInst.getInstState())) {
            actionDesc = "挂起流程；";
        } else if (FlowInstance.FLOW_STATE_FORCE.equals(state)
            && !FlowInstance.FLOW_STATE_COMPLETE.equals(flowInst.getInstState())
            && !FlowInstance.FLOW_STATE_FORCE.equals(flowInst.getInstState())) {
            actionDesc = "强制结束流程；";
        } else if (FlowInstance.FLOW_STATE_NORMAL.equals(state)
            && FlowInstance.FLOW_STATE_PAUSE.equals(flowInst.getInstState())) {
            actionDesc = "唤醒流程；";
        }
        if ("U".equals(actionDesc)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "不允许从状态 " + flowInst.getInstState() + " 转换为 " + state);
        }

        flowInst.setInstState(state);
        if (FlowInstance.FLOW_STATE_NORMAL.equals(state)) {
            for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
                if (NodeInstance.NODE_STATE_PAUSE.equals(nodeInst.getNodeState())) {
                    nodeInst.setNodeState(state);
                    nodeInst.setLastUpdateTime(updateTime);
                    nodeInst.setLastUpdator(updateUser);
                    nodeInstanceDao.updateObject(nodeInst);
                }
            }
        } else if (FlowInstance.FLOW_STATE_PAUSE.equals(state)) {
            for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
                if (NodeInstance.NODE_STATE_NORMAL.equals(nodeInst.getNodeState())) {
                    nodeInst.setNodeState(state);
                    nodeInst.setLastUpdateTime(updateTime);
                    nodeInst.setLastUpdator(updateUser);
                    nodeInstanceDao.updateObject(nodeInst);
                }
            }
        }
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, flowInstId, "更改流程状态为" + state + ";" + adminDesc);
        managerAct.newObject(actionDesc + adminDesc)
            .unit(flowInst.getUnitCode()).application(flowInst.getApplicationId())
            .module("workflow").method("updateFlowState");
        OperationLogCenter.log(managerAct);
        return 1;
    }

    private long updateNodeInstState(String nodeInstId, String newState, UserInfo managerUser) {
        if (!MANAGED_NODE_STATES.contains(newState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "节点状态不正确: " + newState);
        }
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "节点实例不存在: " + nodeInstId);
        }
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        nodeInst.setLastUpdator(updateUser);
        nodeInst.setLastUpdateTime(new Date(System.currentTimeMillis()));

        String actionDesc = "U";
        if (NodeInstance.NODE_STATE_PAUSE.equals(newState)
            && NodeInstance.NODE_STATE_NORMAL.equals(nodeInst.getNodeState())) {
            actionDesc = "挂起节点。";
        } else if (NodeInstance.NODE_STATE_FORCE.equals(newState)
            && !NodeInstance.NODE_STATE_COMPLETE.equals(nodeInst.getNodeState())
            && !NodeInstance.NODE_STATE_FORCE.equals(nodeInst.getNodeState())) {
            actionDesc = "强制结束节点。";
        } else if (NodeInstance.NODE_STATE_NORMAL.equals(newState)
            && (NodeInstance.NODE_STATE_SUSPEND.equals(nodeInst.getNodeState())
            || NodeInstance.NODE_STATE_PAUSE.equals(nodeInst.getNodeState()))) {
            actionDesc = "唤醒节点；";
        }
        if ("U".equals(actionDesc)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "不允许从节点状态 " + nodeInst.getNodeState() + " 转换为 " + newState);
        }
        nodeInst.setNodeState(newState);
        nodeInstanceDao.updateObject(nodeInst);

        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            return 1;
        }
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, nodeInst, "唤醒流程节点；" + actionDesc, null)
            .application(flowInst.getApplicationId())
            .module("workflow").method("updateNodeState");
        OperationLogCenter.log(managerAct);
        return 1;
    }

    @Override
    public int stopInstance(String flowInstId, UserInfo managerUser, String adminDesc) {
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInst == null) {
            return 0;
        }
        if (FlowInstance.FLOW_STATE_COMPLETE.equals(flowInst.getInstState())
            || FlowInstance.FLOW_STATE_FORCE.equals(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "已结束流程不能再次终止");
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInst.setFlowInstId(flowInstId);
        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            if (NodeInstance.NODE_STATE_NORMAL.equals(nodeInst.getNodeState())
                || NodeInstance.NODE_STATE_PAUSE.equals(nodeInst.getNodeState())
                || NodeInstance.NODE_STATE_SUSPEND.equals(nodeInst.getNodeState())) {
                nodeInst.setNodeState(NodeInstance.NODE_STATE_FORCE);
                nodeInst.setLastUpdateTime(updateTime);
                nodeInst.setLastUpdator(updateUser);
                nodeInstanceDao.updateObject(nodeInst);
            }
        }
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                updateUser, flowInstId, "强制结束流程;" + adminDesc)
            .unit(flowInst.getUnitCode()).application(flowInst.getApplicationId())
            .module("workflow").method("updateFlowState");
        OperationLogCenter.log(managerAct);
        return 1;
    }

    @Override
    public int suspendInstance(String flowInstId, UserInfo managerUser, String adminDesc) {
        return updateInstanceState(flowInstId, FlowInstance.FLOW_STATE_PAUSE, managerUser, adminDesc);
    }

    @Override
    public int activateInstance(String flowInstId, UserInfo managerUser, String adminDesc) {
        return updateInstanceState(flowInstId, FlowInstance.FLOW_STATE_NORMAL, managerUser, adminDesc);
    }

    @Override
    public void updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc) {
        if (!MANAGED_FLOW_STATES.contains(instState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程状态不正确: " + instState);
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return;
        }
        if (FlowInstance.FLOW_STATE_COMPLETE.equals(flowInst.getInstState())
            || FlowInstance.FLOW_STATE_FORCE.equals(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "已结束流程不能修改状态");
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        flowInst.setInstState(instState);
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        nodeInstanceDao.updateNodeStateById(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, flowInstId, "强制修改流程状态为" + instState + ";" + desc)
            .application(flowInst.getApplicationId())
            .module("workflow").method("updateFlowState");
        OperationLogCenter.log(managerAct);
    }

    @Override
    public long suspendNodeInstance(String nodeInstId, UserInfo managerUser) {
        return updateNodeInstState(nodeInstId, NodeInstance.NODE_STATE_PAUSE, managerUser);
    }

    @Override
    public long activizeNodeInstance(String nodeInstId, UserInfo managerUser) {
        return updateNodeInstState(nodeInstId, NodeInstance.NODE_STATE_NORMAL, managerUser);
    }

    @Override
    public void updateNodeState(String nodeInstId, String newState, UserInfo managerUser) {
        updateNodeInstState(nodeInstId, newState, managerUser);
    }
}
