package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowStageDao;
import net.locode.platform.workflow.dao.FlowStageDefineDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowStage;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowNodeMaintenanceService;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import net.locode.platform.foundation.service.WorkCalendarManager;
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

    @Override
    public long resetNodeTimelimt(String nodeInstId, String timeLimit, UserInfo managerUser, String topUnit) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) return 0;
        NodeInfo node = flowNodeDao.getObjectById(nodeInst.getNodeId());
        if (node == null) return 0;
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) return 1;
        Date today = DatetimeOpt.currentUtilDate();
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(nodeInst, flowInstanceDao,
            flowInst, flowVariableDao, flowOrganizeService, flowTeamService, FlowOptParamOptions.create());
        nodeInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans, topUnit, today, timeLimit, workDayManager, false));
        nodeInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, topUnit, nodeInst.getDeadlineTime(),
            node.getWarningParam(), workDayManager, true));
        nodeInst.setLastUpdateTime(today);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInstanceDao.updateObject(nodeInst);
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
            nodeInst, "重置节点期限：" + new DateTimeSpan(timeLimit).getTimeSpanDesc(), null)
            .application(flowInst.getApplicationId()).module("workflow").method("updateNodeTimer");
        OperationLogCenter.log(managerAct);
        return 1;
    }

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
    public String forceDissociateRuning(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null || !"N".equals(nodeInst.getNodeState())) return null;
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(nodeInst.getFlowInstId());
        if (flowInst == null) return null;
        int otherRunNode = 0;
        for (NodeInstance tNode : flowInst.getFlowNodeInstances()) {
            if (!tNode.getNodeInstId().equals(nodeInstId) && "N".equals(tNode.getNodeState())) otherRunNode++;
        }
        if (otherRunNode == 0) return null;
        nodeInst.setRunToken(nodeInst.getRunToken() + "." + NodeInstance.RUN_TOKEN_ISOLATED);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInst.setLastUpdateTime(new Date(System.currentTimeMillis()));
        nodeInstanceDao.updateObject(nodeInst);
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(), managerUser.getUserCode(),
            nodeInst, "强制节点分支为游离分支:" + nodeInstId, null)
            .application(flowInst.getApplicationId()).module("workflow").method("updateNodeState");
        OperationLogCenter.log(managerAct);
        return nodeInstId;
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
}
