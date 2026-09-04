package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowStateTransitionPolicy;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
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

import java.util.*;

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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.654.flow_state_invalid", state));
        }
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("workflow.652.flow_inst_not_found", flowInstId));
        }
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        Date updateTime = DatetimeOpt.currentUtilDate();
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);

        String actionDesc = WorkflowStateTransitionPolicy.controlledFlowTransitionDesc(
            flowInst.getInstState(), state);

        flowInst.setInstState(state);
        cascadeLoadedNodes(flowInst.getFlowNodeInstances(), state,
            WorkflowStateTransitionPolicy.nodeCascadeSources(state), updateUser, updateTime);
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.node_state_invalid", newState));
        }
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("workflow.651.node_inst_not_found", nodeInstId));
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
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("workflow.652.flow_inst_not_found", flowInstId));
        }
        if (WorkflowStateTransitionPolicy.TERMINAL_FLOW_STATES.contains(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.terminated_flow_cant_stop"));
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInst.setFlowInstId(flowInstId);
        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        cascadeLoadedNodes(flowInst.getFlowNodeInstances(), NodeInstance.NODE_STATE_FORCE,
            WorkflowStateTransitionPolicy.nodeCascadeSources(FlowInstance.FLOW_STATE_FORCE),
            updateUser, updateTime);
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
    public int updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc) {
        if (!WorkflowStateTransitionPolicy.MANAGED_FLOW_STATES.contains(instState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.654.flow_state_invalid", instState));
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("workflow.652.flow_inst_not_found", flowInstId));
        }
        if (WorkflowStateTransitionPolicy.TERMINAL_FLOW_STATES.contains(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.terminated_flow_cant_change_state"));
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        flowInst.setInstState(instState);
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        // 节点联动与受控入口同规则（nodeCascadeSources），此处走 DAO 批量 SQL：
        // 强制入口不预加载节点集合，批量更新避免大流程逐节点往返
        int nodeUpdated = nodeInstanceDao.updateNodeStateById(flowInst,
            WorkflowStateTransitionPolicy.nodeCascadeSources(instState));

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, flowInstId, "强制修改流程状态为" + instState + ";联动节点" + nodeUpdated + "个;" + desc)
            .application(flowInst.getApplicationId())
            .module("workflow").method("updateFlowState");
        OperationLogCenter.log(managerAct);
        return 1;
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
    public long updateNodeState(String nodeInstId, String newState, UserInfo managerUser) {
        return updateNodeInstState(nodeInstId, newState, managerUser);
    }

    /**
     * 按统一联动规则批量更新已加载节点集合的状态：仅源状态在 {@code cascadeSources} 中的节点
     * 被置为目标状态。受控暂停/恢复（updateInstanceState）与终止（stopInstance）共用的级联实现；
     * 强制入口（updateFlowState）走 DAO 批量 SQL，规则同源于 {@code nodeCascadeSources}。
     *
     * @return 实际联动更新的节点数
     */
    private int cascadeLoadedNodes(Collection<NodeInstance> nodeInstances, String targetNodeState,
                                   Set<String> cascadeSources, String updateUser, Date updateTime) {
        int updated = 0;
        if (nodeInstances == null) {
            return 0;
        }
        for (NodeInstance nodeInst : nodeInstances) {
            if (cascadeSources.contains(nodeInst.getNodeState())) {
                nodeInst.setNodeState(targetNodeState);
                nodeInst.setLastUpdateTime(updateTime);
                nodeInst.setLastUpdator(updateUser);
                nodeInstanceDao.updateObject(nodeInst);
                updated++;
            }
        }
        return updated;
    }

    // ===== 实例维护（原 FlowInstanceMaintenanceServiceImpl） =====

    @Override
    public boolean deleteFlowInstById(String flowInstId, String userCode) {
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(userCode)) {
            logger.info("用户 {} 或者流程 {} 参数为空。", userCode, flowInstId);
            return false;
        }
        logger.info("用户 {} 删除流程： {} 。", userCode, flowInstId);
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            logger.info("流程不存在： {}", flowInstId);
            return false;
        }
        // R-B：运行中实例禁止删除（与归档守卫对齐）——误删在办流程不可恢复；
        // 强制清理运行中实例请先终止（stopInstance）
        if (flowInst.checkIsInRunning()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.running_flow_cant_delete", flowInstId));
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
            // R-B/L4：批量删除复用单条守卫——运行中实例禁止删除（防绕过）
            FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
            if (flowInst == null) {
                continue;
            }
            if (flowInst.checkIsInRunning()) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.611.running_flow_cant_delete", flowInstId));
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
