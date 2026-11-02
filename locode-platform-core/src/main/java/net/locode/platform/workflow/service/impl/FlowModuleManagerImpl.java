package net.locode.platform.workflow.service.impl;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.framework.common.ArtifactIdentity;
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

import java.util.ArrayList;
import java.util.Collections;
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
        moduleId = ArtifactIdentity.normalize(moduleId);
        List<FlowRoleDefine> result = flowRoleDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<FlowRoleDefine> listFlowRoleDefinesForMap(String moduleId) {
        return listOwnAndCommonDefinitions(moduleId,
            id -> flowRoleDefineDao.listObjectsByProperties(Map.of("moduleId", id)));
    }

    @Override
    @Transactional
    public void saveFlowRoleDefine(FlowRoleDefine optTeamRole) {
        optTeamRole.setModuleId(ArtifactIdentity.normalize(optTeamRole.getModuleId()));
        flowRoleDefineDao.saveNewObject(optTeamRole);
    }

    @Override
    @Transactional
    public void updateFlowRoleDefine(FlowRoleDefine optTeamRole) {
        optTeamRole.setModuleId(ArtifactIdentity.normalize(optTeamRole.getModuleId()));
        flowRoleDefineDao.updateObject(optTeamRole);
    }

    @Override
    @Transactional
    public void deleteFlowRoleDefine(String moduleId, String roleCode) {
        flowRoleDefineDao.deleteObjectById(
                Map.of("moduleId", ArtifactIdentity.normalize(moduleId),"roleCode", roleCode));
    }

    @Override
    public List<FlowVariableDefine> listFlowVariableDefines(String moduleId) {
        moduleId = ArtifactIdentity.normalize(moduleId);
        List<FlowVariableDefine> result = flowVariableDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<FlowVariableDefine> listFlowVariableDefinesForMap(String moduleId) {
        return listOwnAndCommonDefinitions(moduleId,
            id -> flowVariableDefineDao.listObjectsByProperties(Map.of("moduleId", id)));
    }

    @Override
    @Transactional
    public void saveFlowVariableDefine(FlowVariableDefine optVariableDefine) {
        optVariableDefine.setModuleId(ArtifactIdentity.normalize(optVariableDefine.getModuleId()));
        flowVariableDefineDao.saveNewObject(optVariableDefine);
    }

    @Override
    @Transactional
    public void updateFlowVariableDefine(FlowVariableDefine optVariableDefine) {
        optVariableDefine.setModuleId(ArtifactIdentity.normalize(optVariableDefine.getModuleId()));
        flowVariableDefineDao.updateObject(optVariableDefine);
    }

    @Override
    @Transactional
    public void deleteFlowVariableDefine(String moduleId, String varName) {
        flowVariableDefineDao.deleteObjectById(
                Map.of("moduleId", ArtifactIdentity.normalize(moduleId),"varName", varName));
    }

    @Override
    public List<FlowStageDefine> listFlowStageDefines(String moduleId) {
        moduleId = ArtifactIdentity.normalize(moduleId);
        List<FlowStageDefine> result = flowStageDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<FlowStageDefine> listFlowStageDefinesForMap(String moduleId) {
        return listOwnAndCommonDefinitions(moduleId,
            id -> flowStageDefineDao.listObjectsByProperties(Map.of("moduleId", id)));
    }

    @Override
    @Transactional
    public void saveFlowStageDefine(FlowStageDefine flowStageDefine) {
        flowStageDefine.setModuleId(ArtifactIdentity.normalize(flowStageDefine.getModuleId()));
        flowStageDefine.setStageCode(ArtifactIdentity.normalize(flowStageDefine.getStageCode()));
        flowStageDefine.setExpireCallApi(ArtifactIdentity.normalize(flowStageDefine.getExpireCallApi()));
        flowStageDefineDao.saveNewObject(flowStageDefine);
    }

    @Override
    @Transactional
    public void updateFlowStageDefine(FlowStageDefine flowStageDefine) {
        flowStageDefine.setModuleId(ArtifactIdentity.normalize(flowStageDefine.getModuleId()));
        flowStageDefine.setStageCode(ArtifactIdentity.normalize(flowStageDefine.getStageCode()));
        flowStageDefine.setExpireCallApi(ArtifactIdentity.normalize(flowStageDefine.getExpireCallApi()));
        flowStageDefineDao.updateObject(flowStageDefine);
    }

    @Override
    @Transactional
    public void deleteFlowStageDefineById(String moduleId, String stageCode) {
        flowStageDefineDao.deleteObjectById(
                Map.of("moduleId", ArtifactIdentity.normalize(moduleId),"stageCode", ArtifactIdentity.normalize(stageCode)));
    }

    @Override
    public List<FlowOrganizeDefine> listFlowOrganizeDefines(String moduleId) {
        moduleId = ArtifactIdentity.normalize(moduleId);
        List<FlowOrganizeDefine> result = flowOrganizeDefineDao.listObjectsByProperties(Map.of("moduleId", moduleId));
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<FlowOrganizeDefine> listFlowOrganizeDefinesForMap(String moduleId) {
        return listOwnAndCommonDefinitions(moduleId,
            id -> flowOrganizeDefineDao.listObjectsByProperties(Map.of("moduleId", id)));
    }

    @Override
    @Transactional
    public void saveFlowOrganizeDefine(FlowOrganizeDefine flowOrganizeDefine) {
        flowOrganizeDefine.setModuleId(ArtifactIdentity.normalize(flowOrganizeDefine.getModuleId()));
        flowOrganizeDefine.setRoleCode(ArtifactIdentity.normalize(flowOrganizeDefine.getRoleCode()));
        flowOrganizeDefineDao.saveNewObject(flowOrganizeDefine);
    }

    @Override
    @Transactional
    public void updateFlowOrganizeDefine(FlowOrganizeDefine flowOrganizeDefine) {
        flowOrganizeDefine.setModuleId(ArtifactIdentity.normalize(flowOrganizeDefine.getModuleId()));
        flowOrganizeDefine.setRoleCode(ArtifactIdentity.normalize(flowOrganizeDefine.getRoleCode()));
        flowOrganizeDefineDao.updateObject(flowOrganizeDefine);
    }

    @Override
    @Transactional
    public void deleteFlowOrganizeDefineById(String moduleId, String roleCode) {
        flowOrganizeDefineDao.deleteObjectById(
                Map.of("moduleId", ArtifactIdentity.normalize(moduleId),"roleCode", ArtifactIdentity.normalize(roleCode)));
    }

    /**
     * 四组模块定义（角色/变量/阶段/机构）ForMap 查询共用的聚合模板：
     * 本模块定义 + 应用公共模块定义；公共模块即本模块时只返回本模块，模块不存在返回空列表。
     *
     * @param moduleId       业务模块 ID
     * @param queryByModule  按模块 ID 查询定义列表的 DAO 调用
     * @param <T>            定义 PO 类型
     * @return 本模块与公共模块定义的合并列表
     */
    private <T> List<T> listOwnAndCommonDefinitions(String moduleId,
                                                    java.util.function.Function<String, List<T>> queryByModule) {
        moduleId = ArtifactIdentity.normalize(moduleId);
        ModuleInfo moduleInfo = moduleInfoDao.getObjectById(moduleId);
        if (moduleInfo == null) {
            return Collections.emptyList();
        }
        List<T> result = new ArrayList<>();
        List<T> own = queryByModule.apply(moduleId);
        if (own != null) {
            result.addAll(own);
        }
        ModuleInfo commonModule = moduleInfoDao.getCommonModule(moduleInfo.getApplicationId());
        if (commonModule != null && !moduleId.equals(commonModule.getModuleId())) {
            List<T> commons = queryByModule.apply(commonModule.getModuleId());
            if (commons != null) {
                result.addAll(commons);
            }
        }
        return result;
    }
}
