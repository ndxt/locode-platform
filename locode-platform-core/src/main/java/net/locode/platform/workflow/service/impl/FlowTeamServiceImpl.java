package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.dao.FlowWorkTeamDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowWorkTeam;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowTeamService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;

/**
 * 流程工作组服务实现：方法体原样迁移自 FlowInstManagerImpl。
 */
@Service
@Transactional
public class FlowTeamServiceImpl implements FlowTeamService {

    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Override
    public void assignFlowWorkTeam(String flowInstId, String roleCode, String runToken,
                                   List<String> userCodeSet) {
        if (userCodeSet == null) {
            return;
        }
        if(StringUtils.isBlank(runToken)){
            runToken = "T";
        }
        Date assignDate = new Date(System.currentTimeMillis());
        List<FlowWorkTeam> flowWorkTeams = flowWorkTeamDao.listFlowWorkTeamByRole(flowInstId, roleCode, runToken);
        if(flowWorkTeams != null){
            for(FlowWorkTeam team : flowWorkTeams){
                if(!userCodeSet.contains(team.getUserCode())){
                    flowWorkTeamDao.deleteObject(team);
                }
            }
        }
        for (String usercode : userCodeSet) {
            if (StringUtils.isNotBlank(usercode)) {
                boolean indb =false;
                if(flowWorkTeams != null) {
                    for (FlowWorkTeam team : flowWorkTeams) {
                        if (usercode.equals(team.getUserCode())) {
                            indb = true;
                            break;
                        }
                    }
                }
                if(!indb) {
                    flowWorkTeamDao.saveNewObject(
                            new FlowWorkTeam(flowInstId, usercode, roleCode, runToken, assignDate));
                }
            }
        }
    }

    @Override
    public void assignFlowWorkTeam(String flowInstId, String roleCode,
                                   List<String> userCodeSet) {
        assignFlowWorkTeam(flowInstId, roleCode, "T", userCodeSet);
    }

    @Override
    public void assignFlowWorkTeamByNode(String nodeInstId, String roleCode,
                                         List<String> userCodeSet) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if(nodeInst == null) return;
        assignFlowWorkTeam(nodeInst.getFlowInstId(), roleCode,
                nodeInst.getRunToken(), userCodeSet);
    }

    @Override
    public void deleteFlowWorkTeam(String flowInstId, String roleCode, String userCode) {
        flowWorkTeamDao.deleteObjectsByProperties(
                CollectionsOpt.createHashMap(
                        "flowInstId", flowInstId, "userCode", userCode, "roleCode", roleCode));
    }

    @Override
    public void deleteFlowWorkTeam(String flowInstId, String roleCode) {
        flowWorkTeamDao.deleteFlowWorkTeam(flowInstId, roleCode);
    }

    @Override
    public List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId) {
        return flowWorkTeamDao.listFlowWorkTeam(flowInstId);
    }

    @Override
    public List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId, String roleCode) {
        return flowWorkTeamDao.listFlowWorkTeamByRole(flowInstId, roleCode);
    }

    @Override
    public void updateFlowWorkTeam(FlowWorkTeam u) {
        flowWorkTeamDao.mergeObject(u);
    }
}
