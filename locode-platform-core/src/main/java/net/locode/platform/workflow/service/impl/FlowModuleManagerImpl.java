package net.locode.platform.workflow.service.impl;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.dao.FlowRoleDefineDao;
import net.locode.platform.workflow.dao.FlowVariableDefineDao;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowModuleManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.BatchPreparedStatementSetter;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

/**
 * 2018年9月12日10:47:39
 */
@Service
public class FlowModuleManagerImpl implements FlowModuleManager {

    @Autowired
    private FlowRoleDefineDao flowRoleDefineDao;

    @Autowired
    private FlowVariableDefineDao flowVariableDefineDao;


    @Override
    public List<FlowRoleDefine> listFlowRoleDefinesByFilter(Map<String, Object> filter, PageDesc pageDesc) {
        return flowRoleDefineDao.listObjectsByProperties(filter, pageDesc);
    }

    @Override
    public FlowRoleDefine getFlowRoleDefineById(String roleId) {
        return flowRoleDefineDao.getObjectById(roleId);
    }

    @Override
    @Transactional
    public void saveFlowRoleDefine(FlowRoleDefine optTeamRole) {
        flowRoleDefineDao.saveNewObject(optTeamRole);
    }

    @Override
    public int[] batchUpdateTeamByModuleId(String moduleId, List<String> optTeamRoleIds) {
        String sql = "UPDATE wf_opt_team_role SET opt_id=?  WHERE opt_team_role_id = ? ";
        return flowRoleDefineDao.getJdbcTemplate().batchUpdate(sql, new BatchPreparedStatementSetter() {
            @Override
            public void setValues(PreparedStatement ps, int i) throws SQLException {
                ps.setString(1, moduleId);
                ps.setString(2, optTeamRoleIds.get(i));
            }

            @Override
            public int getBatchSize() {
                return optTeamRoleIds.size();
            }
        });
    }

    @Override
    public int[] batchUpdateVariableByModuleId(String moduleId, List<String> optVariableIds) {
        String sql = "UPDATE wf_opt_variable_define SET opt_id=?  WHERE opt_variable_id = ? ";
        return flowRoleDefineDao.getJdbcTemplate().batchUpdate(sql, new BatchPreparedStatementSetter() {
            @Override
            public void setValues(PreparedStatement ps, int i) throws SQLException {
                ps.setString(1, moduleId);
                ps.setString(2, optVariableIds.get(i));
            }

            @Override
            public int getBatchSize() {
                return optVariableIds.size();
            }
        });
    }

    @Override
    @Transactional
    public void updateFlowRoleDefine(FlowRoleDefine optTeamRole) {
        flowRoleDefineDao.updateObject(optTeamRole);
    }

    @Override
    @Transactional
    public void deleteFlowRoleDefineById(String roleId) {
        flowRoleDefineDao.deleteObjectById(roleId);
    }

    @Override
    public List<FlowVariableDefine> listFlowVariableDefinesByFilter(Map<String, Object> filter, PageDesc pageDesc) {
        return flowVariableDefineDao.listObjectsByProperties(filter, pageDesc);
    }

    @Override
    public FlowVariableDefine getFlowVariableDefineById(String variableId) {
        return flowVariableDefineDao.getObjectById(variableId);
    }

    @Override
    @Transactional
    public void saveFlowVariableDefine(FlowVariableDefine optVariableDefine) {
        flowVariableDefineDao.saveNewObject(optVariableDefine);
    }

    @Override
    @Transactional
    public void updateFlowVariableDefine(FlowVariableDefine optVariableDefine) {
        flowVariableDefineDao.updateObject(optVariableDefine);
    }

    @Override
    @Transactional
    public void deleteFlowVariableDefineById(String variableId) {
        flowVariableDefineDao.deleteObjectById(variableId);
    }

}
