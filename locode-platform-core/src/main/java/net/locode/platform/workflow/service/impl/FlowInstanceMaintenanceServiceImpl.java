package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowInstanceCleanupService;
import net.locode.platform.workflow.service.FlowInstanceMaintenanceService;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class FlowInstanceMaintenanceServiceImpl implements FlowInstanceMaintenanceService {

    private static final Logger logger = LoggerFactory.getLogger(FlowInstanceMaintenanceServiceImpl.class);

    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private FlowInstanceCleanupService flowInstanceCleanupService;
    @Autowired private FlowInfoDao flowInfoDao;
    @Autowired private FlowVariableDao flowVariableDao;
    @Autowired private WorkCalendarManager workDayManager;
    @Autowired private FlowOrganizeService flowOrganizeService;
    @Autowired private FlowTeamService flowTeamService;

    @Override
    public boolean deleteFlowInstById(String flowInstId, String userCode) {
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(userCode)) {
            logger.info("用户 {} 或者流程 {} 参数为空。", userCode, flowInstId);
            return false;
        }
        logger.info("用户 {} 删除流程：ß {} 。", userCode, flowInstId);
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstId", flowInstId);
        if (flowInstanceDao.getObjectByProperties(filterMap) == null) {
            logger.info("流程不存在： {}", flowInstId);
            return false;
        }
        flowInstanceCleanupService.cleanupFlowInstance(flowInstId);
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
            flowInstanceCleanupService.cleanupFlowInstance(flowInstId);
        }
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
