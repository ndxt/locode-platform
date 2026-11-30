package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dao.FlowWorkTeamDao;
import net.locode.platform.workflow.po.FlowWorkTeam;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.utils.FlowRoleAssignmentSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 流程工作组服务实现：方法体原样迁移自 FlowInstManagerImpl。
 */
@Service
@Transactional
public class FlowTeamServiceImpl implements FlowTeamService {

    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;

    @Override
    public void assignFlowWorkTeam(String flowInstId, String roleCode, String runToken,
                                   List<String> userCodeSet) {
        if (userCodeSet == null) {
            return;
        }
        String token = StringUtils.defaultIfBlank(runToken, NodeInstance.RUN_TOKEN_GLOBAL);
        Date assignDate = new Date(System.currentTimeMillis());
        // 差量合并算法与 FlowOrganizeServiceImpl.assignFlowOrganize 共享，见 FlowRoleAssignmentSupport
        FlowRoleAssignmentSupport.applyDeltaMerge(
            flowWorkTeamDao.listFlowWorkTeamByRole(flowInstId, roleCode, token),
            userCodeSet,
            FlowWorkTeam::getUserCode,
            flowWorkTeamDao::deleteObject,
            usercode -> flowWorkTeamDao.saveNewObject(
                new FlowWorkTeam(flowInstId, usercode, roleCode, token, assignDate)));
    }

    @Override
    public void deleteFlowWorkTeam(String flowInstId, String roleCode, String runToken, String userCode) {
        Map<String, Object> scope = new HashMap<>(Map.of("flowInstId", flowInstId, "roleCode", roleCode));
        if (runToken != null) scope.put("runToken", StringUtils.defaultIfBlank(runToken, NodeInstance.RUN_TOKEN_GLOBAL));
        if (userCode != null) scope.put("userCode", userCode);
        flowWorkTeamDao.deleteObjectsByProperties(scope);
    }

    @Override
    public List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId) {
        return flowWorkTeamDao.listFlowWorkTeam(flowInstId);
    }

    @Override
    public List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId, String roleCode) {
        return flowWorkTeamDao.listFlowWorkTeamByRole(flowInstId, roleCode);
    }
}
