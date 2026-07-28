package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.commons.WorkflowStateTransitionPolicy;
import net.locode.platform.workflow.dao.FlowEventDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowOrganizeDao;
import net.locode.platform.workflow.dao.FlowStageDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.FlowWarningDao;
import net.locode.platform.workflow.dao.FlowWorkTeamDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowInstanceLifecycleService;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 流程实例生命周期服务实现：合并原 FlowStateServiceImpl（状态流转 + 节点联动）
 * 与 FlowInstanceMaintenanceServiceImpl（删除级联编排 + 实例字段维护）。
 *
 * <p>状态流转方法沿用 {@link WorkflowStateTransitionPolicy} 的合法状态校验与节点联动规则，
 * 并在服务层记录审计日志。删除级联（依赖先于主表）在本类 {@code cleanupFlowInstance} 内联完成；
 * 删除/字段更新的对外审计仍由 Controller 层 FlowOptAuthUtil.assertAndLogFlowInstance 负责，与原实现行为一致。</p>
 */
@Service
@Transactional
public class FlowInstanceLifecycleServiceImpl implements FlowInstanceLifecycleService {

    private static final Logger logger = LoggerFactory.getLogger(FlowInstanceLifecycleServiceImpl.class);

    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private WorkCalendarManager workDayManager;
    @Autowired
    private FlowOrganizeService flowOrganizeService;
    @Autowired
    private FlowTeamService flowTeamService;
    @Autowired
    private FlowEventDao flowEventDao;
    @Autowired
    private FlowWarningDao flowWarningDao;
    @Autowired
    private FlowOrganizeDao flowOrganizeDao;
    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;
    @Autowired
    private FlowStageDao flowStageDao;

    // ===== 状态流转（原 FlowStateServiceImpl） =====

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

    // ===== 实例维护（原 FlowInstanceMaintenanceServiceImpl） =====

    @Override
    public boolean deleteFlowInstById(String flowInstId, String userCode) {
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(userCode)) {
            logger.info("用户 {} 或者流程 {} 参数为空。", userCode, flowInstId);
            return false;
        }
        logger.info("用户 {} 删除流程： {} 。", userCode, flowInstId);
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstId", flowInstId);
        if (flowInstanceDao.getObjectByProperties(filterMap) == null) {
            logger.info("流程不存在： {}", flowInstId);
            return false;
        }
        cleanupFlowInstance(flowInstId);
        return true;
    }

    @Override
    public void deleteFlowInstByIds(List<String> flowInstIds) {
        if (flowInstIds == null) {
            return;
        }
        for (String flowInstId : flowInstIds) {
            if (StringUtils.isBlank(flowInstId)) {
                continue;
            }
            cleanupFlowInstance(flowInstId);
        }
    }

    /**
     * 级联删除流程实例的依赖数据，再删主表（依赖先于主表，避免孤儿/外键问题）。
     */
    private void cleanupFlowInstance(String flowInstId) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("flowInstId", flowInstId);
        flowEventDao.deleteObjectsByProperties(filterMap);
        flowWarningDao.deleteObjectsByProperties(filterMap);
        flowVariableDao.deleteObjectsByProperties(filterMap);
        flowOrganizeDao.deleteObjectsByProperties(filterMap);
        flowWorkTeamDao.deleteObjectsByProperties(filterMap);
        flowStageDao.deleteObjectsByProperties(filterMap);
        nodeInstanceDao.deleteObjectsByProperties(filterMap);
        flowInstanceDao.deleteObjectById(flowInstId);
    }

    @Override
    public void updateFlowInstModuleInfoAndUser(String flowInstId, String flowOptName, String flowOptTag,
                                                String userCode, String unitCode) {
        flowInstanceDao.updateFlowInstModuleInfoAndUser(flowInstId, flowOptName, flowOptTag, userCode, unitCode);
    }

    @Override
    public void updateFlowInstUnit(String flowInstId, String unitCode, UserInfo managerUser) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) return;
        flowInst.setUnitCode(unitCode);
        flowInstanceDao.updateObject(flowInst);
        OperationLog log = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
            flowInstId, "修改流程机构代码：" + unitCode)
            .unit(unitCode).application(flowInst.getApplicationId()).module("workflow").method("updateFlowInfo");
        OperationLogCenter.log(log);
    }

    @Override
    public void updateFlow(FlowInstance flowInstance) {
        flowInstanceDao.updateObject(flowInstance);
    }

    @Override
    public long resetFlowTimeLimit(String flowInstId, String timeLimit, UserInfo managerUser, String adminDesc) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) return 0;
        var flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(null, flowInstanceDao, flowInst,
            flowVariableDao, flowOrganizeService, flowTeamService, FlowOptParamOptions.create());
        java.util.Date today = DatetimeOpt.currentUtilDate();
        flowInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(), today,
            timeLimit, workDayManager, false));
        flowInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(),
            flowInst.getDeadlineTime(), flowInfo.getWarningParam(), workDayManager, true));
        flowInst.setLastUpdateTime(today);
        flowInst.setLastUpdator(managerUser.getUserCode());
        flowInstanceDao.updateObject(flowInst);
        OperationLog log = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(), flowInstId,
            "更改流程期限：" + new DateTimeSpan(timeLimit).getTimeSpanDesc() + ";" + adminDesc)
            .unit(flowInst.getUnitCode()).application(flowInst.getApplicationId()).module("workflow").method("updateFlowTimer");
        OperationLogCenter.log(log);
        return 1;
    }

    @Override
    public void updateFlowInstModuleInfo(String flowInstId, String flowOptName, String flowOptTag) {
        flowInstanceDao.updateFlowInstModuleInfo(flowInstId, flowOptName, flowOptTag);
    }

    @Override
    public void updateFlowInstParentNode(String flowInstId, String parentFlowInstId, String parentNodeInstId) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) return;
        flowInst.setPreInstId(parentFlowInstId);
        flowInst.setPreNodeInstId(parentNodeInstId);
        flowInstanceDao.updateObject(flowInst);
    }
}
