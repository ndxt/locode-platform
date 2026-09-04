package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowNodeMaintenanceService;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.PageBindingSupport;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;

/** 节点/阶段维护的具体实现，保留原 FlowInstManager 的事务和日志语义。 */
@Service
@Transactional
public class FlowNodeMaintenanceServiceImpl implements FlowNodeMaintenanceService {

    @Autowired private FlowInstanceDao flowInstanceDao;
    @Autowired private NodeInstanceDao nodeInstanceDao;
    @Autowired private NodeInfoDao flowNodeDao;
    @Autowired private FlowStageDao flowStageDao;
    @Autowired private FlowVariableDao flowVariableDao;
    @Autowired private FlowStageDefineDao flowStageDefineDao;
    @Autowired private WorkCalendarManager workDayManager;
    @Autowired private FlowOrganizeService flowOrganizeService;
    @Autowired private FlowTeamService flowTeamService;
    @Autowired private NotificationCenter notificationCenter;
    @Autowired private FlowWarningDao flowWarningDao;
    @Autowired private org.springframework.context.MessageSource messageSource;

    @Override
    public void updateNodeInstUnit(String nodeInstId, String unitCode, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) return;
        nodeInst.setUnitCode(unitCode);
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) return;
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
            nodeInst, "修改节点：" + nodeInstId + "机构代码：" + unitCode, null)
            .application(flowInst.getApplicationId()).module("workflow").method("updateNodeInfo");
        OperationLogCenter.log(managerAct);
    }

    @Override
    public void updateNodeRoleInfo(String nodeInstId, String roleType, String roleCode, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) return;
        nodeInst.setRoleType(roleType);
        nodeInst.setRoleCode(roleCode);
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) return;
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
            nodeInst, "修改节点：" + nodeInstId + "角色代码为：" + roleType + ":" + roleCode + "。", null)
            .application(flowInst.getApplicationId()).module("workflow").method("updateNodeInfo");
        OperationLogCenter.log(managerAct);
    }

    @Override
    public long resetStageTimeLimit(String flowInstId, String stageId, String timeLimit,
                                    UserInfo managerUser, String adminDesc) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) return 0;
        FlowStage stageInst = flowStageDao.getFlowStageById(flowInstId, stageId);
        if (stageInst == null) return 0;
        FlowStageDefine flowStage = flowStageDefineDao.getObjectById(stageInst.getModuleId());
        if (flowStage == null) return 0;
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(null, flowInstanceDao,
            flowInst, flowVariableDao, flowOrganizeService, flowTeamService, FlowOptParamOptions.create());
        Date today = DatetimeOpt.currentUtilDate();
        stageInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(), today,
            timeLimit, workDayManager, false));
        stageInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(),
            stageInst.getDeadlineTime(), flowStage.getWarningParam(), workDayManager, true));
        stageInst.setLastUpdateTime(today);
        flowInstanceDao.updateObject(flowInst);
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
            flowInstId, "更改阶段" + stageId + "期限：" + new DateTimeSpan(timeLimit).getTimeSpanDesc() + ";" + adminDesc)
            .application(flowInst.getApplicationId()).module("workflow").method("updateStageTimer");
        OperationLogCenter.log(managerAct);
        return 1;
    }

    @Override
    public int assignNodeTask(String nodeInstId, String userCode, UserInfo managerUser, String authDesc) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) return -1;
        nodeInst.setTaskAssigned("S");
        nodeInst.setUserCode(userCode);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInst.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) return -1;
        OperationLog log = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(), nodeInst,
            "指定操作用户" + userCode + ":" + authDesc, null)
            .application(flowInst.getApplicationId()).module("workflow").method("updateNodeTask");
        OperationLogCenter.log(log);
        return 0;
    }

    @Override
    public void updateNodeInstanceParam(String nodeInstId, String nodeParam) {
        nodeInstanceDao.updateNodeInstParam(nodeInstId, nodeParam);
    }

    @Override
    public void lockNodeTask(String nodeInstId, String userCode) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null || NodeInstance.TASK_ASSIGN_TYPE_STATIC.equals(nodeInst.getTaskAssigned())) return;
        NodeInfo node = flowNodeDao.getObjectById(nodeInst.getNodeId());
        if (node != null && NodeInfo.OPT_RUN_TYPE_DYNAMIC.equals(node.getOptType())) {
            nodeInst.setUserCode(userCode);
            nodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
            nodeInstanceDao.updateObject(nodeInst);
        }
    }

    @Override
    public int resetNodeTimerStatus(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return 0;
        }
        nodeInstanceDao.updateNodeTimerStatus(nodeInstId, FlowWarning.TIMER_STATUS_RUN);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst != null) {
            OperationLog log = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
                nodeInst, "死信人工重触发：计时状态置回 T", null)
                .application(flowInst.getApplicationId()).module("workflow").method("resetNodeTimer");
            OperationLogCenter.log(log);
        }
        return 1;
    }

    /**
     * 催办节点待办（A5-2，§4.7）：活动待办发 NotificationCenter 提醒 + 操作日志
     * 记催办人与时间。催办与超时预警同一概念（落表均 "W"），approve.urge.dailyLimit
     * 配置时按当日 W 记录数限次（与超时预警合计）。
     */
    @Override
    public void urgeNodeTask(String nodeInstId, UserInfo urgeUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(WorkflowException.NodeInstNotFound,
                    I18nSupport.getMessage("workflow.651.node_inst_not_found", nodeInstId));
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            throw new ObjectException(WorkflowException.FlowInstNotFound,
                    I18nSupport.getMessage("workflow.652.flow_inst_not_found", nodeInst.getFlowInstId()));
        }
        if (!nodeInst.checkIsNotCompleted()) {
            throw new ObjectException(WorkflowException.IncorrectNodeState,
                    I18nSupport.getMessage("workflow.654.urge_node_not_active", nodeInstId));
        }
        // A5-2 限次：approve.urge.dailyLimit 配置时按当日提醒记录计数（§5.7-3）。
        // 催办与超时预警是同一概念（warningType 均为 W），配额共享——该待办每日
        // 最多提醒 N 次；数据源用 FlowWarning 同步落库记录，不用操作日志
        // ——后者异步批量写有 3 秒窗口，连点会绕过限次
        Integer dailyLimit = null;
        NodeInfo nodeDef = flowNodeDao.getObjectById(nodeInst.getNodeId());
        ApproveRule approveRule = PageBindingSupport.parseApproveRule(
                nodeDef == null ? null : nodeDef.getOptParam());
        if (approveRule != null) {
            dailyLimit = approveRule.getUrgeDailyLimit();
        }
        if (dailyLimit != null
                && flowWarningDao.countTodayWarnings(nodeInstId, "W") >= dailyLimit) {
            throw new ObjectException(WorkflowException.UrgeDailyLimitExceed,
                    FlowOptUtils.getI18nMessage(messageSource, "workflow.666.urge_daily_limit_exceed",
                            null, dailyLimit, flowInst.getFlowInstId(), nodeInstId));
        }
        // 动态分配节点待办未落到具体人（taskAssigned=DYNAMIC，userCode 空），
        // 无人可催——直接拒绝而非静默跳过
        if (StringUtils.isBlank(nodeInst.getUserCode())) {
            throw new ObjectException(WorkflowException.IncorrectNodeState,
                    I18nSupport.getMessage("workflow.654.urge_node_no_assignee", nodeInstId));
        }
        // 与超时预警（FlowTimedTaskImpl.doNodeAlertWarning）通道与方法保持一致：
        // 逐人 sendMessage + NoticeMessage（module=workflow/method=warning/tag）+ 落 FlowWarning
        String message = "业务" + flowInst.getFlowOptName() + "(" + flowInst.getFlowInstId() + ") 的" +
                "待办节点(" + nodeInstId + ") 被催办，请尽快处理。催办人：" + urgeUser.getUserCode() + "。";
        NoticeMessage noticeMessage = NoticeMessage.create().topUnit(flowInst.getTopUnit())
                .subject("催办提醒")
                .content(message)
                .module("workflow").method("warning").tag(nodeInstId);
        notificationCenter.sendMessage("system", nodeInst.getUserCode(), noticeMessage);
        FlowWarning flowWarning = FlowWarning.of("W", "N", flowInst.getFlowInstId(),
                nodeInstId, nodeInst.getUserCode(), message);
        flowWarningDao.saveNewObject(flowWarning);
        OperationLog urgeLog = FlowOptUtils.createActionLog(flowInst.getTopUnit(), urgeUser.getUserCode(),
                nodeInst, "催办节点待办，时间：" + DatetimeOpt.convertDateToString(
                        DatetimeOpt.currentUtilDate(), "yyyy-MM-dd HH:mm:ss"), null)
                .application(flowInst.getApplicationId()).module("workflow").method("urge");
        OperationLogCenter.log(urgeLog);
    }
}
