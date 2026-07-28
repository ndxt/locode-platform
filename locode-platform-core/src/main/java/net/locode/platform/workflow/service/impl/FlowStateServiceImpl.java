package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowStateTransitionPolicy;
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

/**
 * 流程/节点状态服务：受控暂停、恢复、终止及节点状态联动。
 *
 * <p>合法状态、终态拒绝与节点联动规则统一由 {@link WorkflowStateTransitionPolicy} 提供，
 * 使受控入口（stop/suspend/activate）与强制入口（updateFlowState）共享同一套节点联动规则。</p>
 */
@Service
@Transactional
public class FlowStateServiceImpl implements FlowStateService {

    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    private int updateInstanceState(String flowInstId, String state, UserInfo managerUser,
                                    String adminDesc) {
        if (!WorkflowStateTransitionPolicy.MANAGED_FLOW_STATES.contains(state)) {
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

        String actionDesc = WorkflowStateTransitionPolicy.controlledFlowTransitionDesc(
            flowInst.getInstState(), state);

        flowInst.setInstState(state);
        Set<String> cascadeSources = WorkflowStateTransitionPolicy.nodeCascadeSources(state);
        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            if (cascadeSources.contains(nodeInst.getNodeState())) {
                nodeInst.setNodeState(state);
                nodeInst.setLastUpdateTime(updateTime);
                nodeInst.setLastUpdator(updateUser);
                nodeInstanceDao.updateObject(nodeInst);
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
        if (!WorkflowStateTransitionPolicy.MANAGED_NODE_STATES.contains(newState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "节点状态不正确: " + newState);
        }
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "节点实例不存在: " + nodeInstId);
        }
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        String actionDesc = WorkflowStateTransitionPolicy.controlledNodeTransitionDesc(
            nodeInst.getNodeState(), newState);
        nodeInst.setNodeState(newState);
        nodeInst.setLastUpdator(updateUser);
        nodeInst.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        nodeInstanceDao.updateObject(nodeInst);

        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            return 1;
        }
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, nodeInst, actionDesc, null)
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
        if (WorkflowStateTransitionPolicy.TERMINAL_FLOW_STATES.contains(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "已结束流程不能再次终止");
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInst.setFlowInstId(flowInstId);
        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        Set<String> cascadeSources = WorkflowStateTransitionPolicy.nodeCascadeSources(FlowInstance.FLOW_STATE_FORCE);
        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            if (cascadeSources.contains(nodeInst.getNodeState())) {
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
        if (!WorkflowStateTransitionPolicy.MANAGED_FLOW_STATES.contains(instState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程状态不正确: " + instState);
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return;
        }
        if (WorkflowStateTransitionPolicy.TERMINAL_FLOW_STATES.contains(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "已结束流程不能修改状态");
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        flowInst.setInstState(instState);
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        int nodeUpdated = nodeInstanceDao.updateNodeStateById(flowInst,
            WorkflowStateTransitionPolicy.nodeCascadeSources(instState));

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, flowInstId, "强制修改流程状态为" + instState + ";联动节点" + nodeUpdated + "个;" + desc)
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
