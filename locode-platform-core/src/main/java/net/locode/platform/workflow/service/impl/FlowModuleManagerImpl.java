package net.locode.platform.workflow.service.impl;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.workflow.dao.FlowOrganizeDefineDao;
import net.locode.platform.workflow.dao.FlowRoleDefineDao;
import net.locode.platform.workflow.dao.FlowStageDefineDao;
import net.locode.platform.workflow.dao.FlowVariableDefineDao;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowModuleManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * 2026年1月12日10:47:39
 */
@Service
public class FlowModuleManagerImpl implements FlowModuleManager {

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private FlowVariableDefineDao flowVariableDefineDao;

    @Autowired
    private FlowRoleDefineDao flowRoleDefineDao;

    @Autowired
    private FlowStageDefineDao flowStageDefineDao;

    @Autowired
    private FlowOrganizeDefineDao flowOrganizeDefineDao;

    @Override
    public List<FlowRoleDefine> listFlowRoleDefines(String moduleId) {
        return flowRoleDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
    }

    @Override
    public List<FlowRoleDefine> listFlowRoleDefinesForMap(String moduleId) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectById(moduleId);
        if (moduleInfo == null) {
            return null;
        }
        List<FlowRoleDefine> flowRoleDefines = flowRoleDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        ModuleInfo tyModuleInfo = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
        if (tyModuleInfo != null && !moduleId.equals(tyModuleInfo.getModuleId())) {
            List<FlowRoleDefine> commons = flowRoleDefineDao.listObjectsByProperties(Map.of("moduleId", tyModuleInfo.getModuleId()));
            if (commons != null) {
                flowRoleDefines.addAll(commons);
            }
        }
        return flowRoleDefines;
    }

    @Override
    @Transactional
    public void saveFlowRoleDefine(FlowRoleDefine optTeamRole) {
        flowRoleDefineDao.saveNewObject(optTeamRole);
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
    @Transactional
    public void deleteFlowRoleDefine(String moduleId, String roleCode) {
        flowRoleDefineDao.deleteObjectById(new Object[]{moduleId, roleCode});
    }

    @Override
    public List<FlowVariableDefine> listFlowVariableDefines(String moduleId) {
        return flowVariableDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
    }

    @Override
    public List<FlowVariableDefine> listFlowVariableDefinesForMap(String moduleId) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectById(moduleId);
        if (moduleInfo == null) {
            return null;
        }
        List<FlowVariableDefine> flowVariableDefines = flowVariableDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        ModuleInfo tyModuleInfo = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
        if (tyModuleInfo != null && !moduleId.equals(tyModuleInfo.getModuleId())) {
            List<FlowVariableDefine> commons = flowVariableDefineDao.listObjectsByProperties(Map.of("moduleId", tyModuleInfo.getModuleId()));
            if (commons != null) {
                flowVariableDefines.addAll(commons);
            }
        }
        return flowVariableDefines;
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

    @Override
    @Transactional
    public void deleteFlowVariableDefine(String moduleId, String varName) {
        flowVariableDefineDao.deleteObjectById(new Object[]{moduleId, varName});
    }

    @Override
    public List<FlowStageDefine> listFlowStageDefines(String moduleId) {
        return flowStageDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
    }

    @Override
    public List<FlowStageDefine> listFlowStageDefinesForMap(String moduleId) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectById(moduleId);
        if (moduleInfo == null) {
            return null;
        }
        List<FlowStageDefine> flowStageDefines = flowStageDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        ModuleInfo tyModuleInfo = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
        if (tyModuleInfo != null && !moduleId.equals(tyModuleInfo.getModuleId())) {
            List<FlowStageDefine> commons = flowStageDefineDao.listObjectsByProperties(Map.of("moduleId", tyModuleInfo.getModuleId()));
            if (commons != null) {
                flowStageDefines.addAll(commons);
            }
        }
        return flowStageDefines;
    }

    @Override
    @Transactional
    public void saveFlowStageDefine(FlowStageDefine flowStageDefine) {
        flowStageDefineDao.saveNewObject(flowStageDefine);
    }

    @Override
    @Transactional
    public void updateFlowStageDefine(FlowStageDefine flowStageDefine) {
        flowStageDefineDao.updateObject(flowStageDefine);
    }

    @Override
    @Transactional
    public void deleteFlowStageDefineById(String moduleId, String stageCode) {
        flowStageDefineDao.deleteObjectById(new Object[]{moduleId, stageCode});
    }

    @Override
    public List<FlowOrganizeDefine> listFlowOrganizeDefines(String moduleId) {
        return flowOrganizeDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
    }

    @Override
    public List<FlowOrganizeDefine> listFlowOrganizeDefinesForMap(String moduleId) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectById(moduleId);
        if (moduleInfo == null) {
            return null;
        }
        List<FlowOrganizeDefine> flowOrganizeDefines = flowOrganizeDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        ModuleInfo tyModuleInfo = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
        if (tyModuleInfo != null && !moduleId.equals(tyModuleInfo.getModuleId())) {
            List<FlowOrganizeDefine> commons = flowOrganizeDefineDao.listObjectsByProperties(Map.of("moduleId", tyModuleInfo.getModuleId()));
            if (commons != null) {
                flowOrganizeDefines.addAll(commons);
            }
        }
        return flowOrganizeDefines;
    }

    @Override
    @Transactional
    public void saveFlowOrganizeDefine(FlowOrganizeDefine flowOrganizeDefine) {
        flowOrganizeDefineDao.saveNewObject(flowOrganizeDefine);
    }

    @Override
    @Transactional
    public void updateFlowOrganizeDefine(FlowOrganizeDefine flowOrganizeDefine) {
        flowOrganizeDefineDao.updateObject(flowOrganizeDefine);
    }

    @Override
    @Transactional
    public void deleteFlowOrganizeDefineById(String moduleId, String roleCode) {
        flowOrganizeDefineDao.deleteObjectById(new Object[]{moduleId, roleCode});
    }

}
