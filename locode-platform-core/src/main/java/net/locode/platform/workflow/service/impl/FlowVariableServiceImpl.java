package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowVariable;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowVariableService;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 工作流变量服务实现：变量类型按值形态判定（标量 S / 列表 E），空变量名直接忽略。
 */
@Service
@Transactional
public class FlowVariableServiceImpl implements FlowVariableService {

    private static final Logger logger = LoggerFactory.getLogger(FlowVariableServiceImpl.class);

    @Autowired
    private FlowVariableDao flowVariableDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Override
    public void saveFlowNodeVariable(String flowInstId, String runToken, String sVar, Object sValue) {
        if (StringUtils.isBlank(sVar)) {
            return;// 这个应该报错
        }
        if (StringUtils.isBlank(runToken)) {
            runToken = "T";
        }
        //objstr 空时也正常更新(删除）
        String objStr = StringBaseOpt.objectToString(sValue);

        String varType = "S";
        if (StringUtils.isNotBlank(objStr) && (sValue.getClass().isArray() || sValue instanceof Collection
                || objStr.indexOf(',') > 1)) {
            varType = "E";
        }

        FlowVariable varObj = flowVariableDao.getFlowVariableById(flowInstId, runToken, sVar);
        if (varObj == null) {
            varObj = new FlowVariable(flowInstId, runToken, sVar, objStr, varType);
            flowVariableDao.saveNewObject(varObj);
        } else {
            varObj.setVarType(varType);
            varObj.setVarValue(objStr);
            flowVariableDao.updateObject(varObj);
        }
    }

    @Override
    public void saveFlowVariable(String flowInstId, String sVar, Object sValue) {
        saveFlowNodeVariable(flowInstId, NodeInstance.RUN_TOKEN_GLOBAL, sVar, sValue);
    }

    @Override
    public void saveFlowNodeVariable(String nodeInstId, String sVar, Object sValue) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            logger.error("找不到节点实例：" + nodeInstId);
            return;
        }
        String nodeToken = nodeInst.getRunToken();
        saveFlowNodeVariable(nodeInst.getFlowInstId(), nodeToken, sVar, sValue);
    }

    @Override
    public List<FlowVariable> listFlowVariables(String flowInstId) {
        List<FlowVariable> lv = flowVariableDao.listFlowVariables(flowInstId);
        if (lv == null) {
            lv = new ArrayList<>();
        }
        return lv;
    }

    @Override
    public List<FlowVariable> viewFlowVariablesByVarName(String flowInstId, String varName) {
        return flowVariableDao.viewFlowVariablesByVarName(flowInstId, varName);
    }

    @Override
    public FlowVariable viewNodeVariable(String flowInstId, String runToken, String varName) {
        return flowVariableDao.getFlowVariableById(flowInstId, runToken, varName);
    }

    @Override
    public void deleteFlowVariable(String flowInstId, String runToken, String varName) {
        if (flowInstId == null) {
            return;
        }
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstId", flowInstId);
        if (StringUtils.isNotBlank(runToken)) {
            filterMap.put("runToken", runToken);
        }
        if (StringUtils.isNotBlank(varName)) {
            filterMap.put("varName", varName);
        }
        flowVariableDao.deleteObjectsByProperties(filterMap);
    }
}
