package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowWarning;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowTimerControlService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/**
 * 工作流计时服务实现：方法体从 FlowInstManagerImpl 原样迁移。
 */
@Service
@Transactional
public class FlowTimerControlServiceImpl implements FlowTimerControlService {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Autowired
    private WorkCalendarManager workDayManager;

    /**
     * isTimer T 计时、 F 不计时 H仅环节计时 、暂停P
     */
    @Override
    public int suspendNodeInstTimer(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return -1;
        Date today = DatetimeOpt.currentUtilDate();
        nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_SUSPEND);
        nodeInst.setPauseTime(today);
        nodeInst.setLastUpdateTime(today);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return 1;
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "暂停节点计时:"
                + nodeInstId, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    /**
     * isTimer 不计时F 、计时T(有期限)、暂停P H 仅环节计时 唤醒时要根据 wf_node 的计时类别进行修改 T 计时、有期限 F
     * 不计时 H仅环节计时
     */
    @Override
    public int activizeNodeInstTimer(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return 0;
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return 0;

        Date today = DatetimeOpt.currentUtilDate();
        nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);

        DateTimeSpan deadLine = DateTimeSpan.calcDateTimeSpan(nodeInst.getPauseTime(), today);
        nodeInst.setDeadlineTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), nodeInst.getDeadlineTime(), deadLine));
        nodeInst.setWarningTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), nodeInst.getWarningTime(), deadLine));

        nodeInst.setLastUpdateTime(today);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInstanceDao.updateObject(nodeInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "恢复节点计时:" + nodeInstId, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    /**
     * isTimer 不计时 F、计时T(有期限)、暂停P 忽略(无期限) F
     */
    @Override
    public int suspendFlowInstTimer(String flowInstId, UserInfo managerUser) {

        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if(flowInst == null) return 0;
        Date today = DatetimeOpt.currentUtilDate();
        flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_SUSPEND);
        flowInst.setPauseTime(today);
        flowInst.setLastUpdator(managerUser.getUserCode());
        flowInst.setLastUpdateTime(today);
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId, "暂停流程计时: " + flowInstId)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    /**
     * isTimer 不计时N、计时T(有期限)、暂停P 忽略(无期限) F
     */
    @Override
    public int activizeFlowInstTimer(String flowInstId, UserInfo managerUser) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null)
            return 0;
        Date today = DatetimeOpt.currentUtilDate();
        flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);

        DateTimeSpan deadLine = DateTimeSpan.calcDateTimeSpan(flowInst.getPauseTime(), today);
        flowInst.setDeadlineTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), flowInst.getDeadlineTime(), deadLine));
        flowInst.setWarningTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), flowInst.getWarningTime(), deadLine));
        flowInst.setLastUpdateTime(today);
        flowInst.setLastUpdator(managerUser.getUserCode());
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId, "恢复流程计时: " + flowInstId)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    @Override
    public List<NodeInstance> listPauseTimerNodeInst(String userCode, PageDesc pageDesc) {
        List<NodeInstance> tempList = nodeInstanceDao.listNodeInstByTimerStatus(
            userCode, FlowWarning.TIMER_STATUS_SUSPEND, pageDesc);
        return new ArrayList<>(tempList);
    }

    @Override
    public List<FlowInstance> listPauseTimerFlowInst(String userCode, PageDesc pageDesc) {
        List<FlowInstance> tempList = flowInstanceDao.listFlowInstByTimerStatus(
            userCode, FlowWarning.TIMER_STATUS_SUSPEND, pageDesc);
        return new ArrayList<>(tempList);
    }
}
