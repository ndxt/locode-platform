package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowTaskQueryService;
import net.locode.platform.workflow.service.FlowViewService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@Transactional(readOnly = true)
public class FlowViewServiceImpl implements FlowViewService {

    @Autowired
    FlowInstanceDao flowInstanceDao;
    @Autowired
    NodeInstanceDao nodeInstanceDao;
    @Autowired
    FlowInfoDao flowInfoDao;
    @Autowired
    FlowTaskQueryService flowTaskQueryService;

    @Override
    public JSONArray viewFlowNodes(String flowInstId) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if(flowInst == null) return new JSONArray();
        JSONArray flowNodes = nodeInstanceDao.viewFlowNodes(flowInstId, flowInst.getFlowCode(), flowInst.getFlowVersion());
        for (Object flowNode : flowNodes) {
            JSONObject jsonObject = (JSONObject) flowNode;
            jsonObject.putIfAbsent("nodeState", "0");
            if (NodeInstance.NODE_STATE_NORMAL.equals(jsonObject.getString("nodeState"))) {
                // 办理中节点添加待办用户
                List<UserTask> userTasks = flowTaskQueryService.listNodeOperators(jsonObject.getString("nodeInstId"));
                jsonObject.put("userTasks", DictionaryMapUtils.objectsToJSONArray(flowInst.getTopUnit(), userTasks));
            } else {
                String lastUpdateUserName = CodeRepositoryUtil.getValue(flowInst.getTopUnit(), "userCode",
                        jsonObject.getString("lastUpdator"), "zh_CN");
                jsonObject.put("lastUpdateUserName", lastUpdateUserName);
            }
        }
        return flowNodes;
    }

    @Override
    public JSONObject viewFlowNodeInstance(String flowInstId) {
        FlowInstance wfInst = flowInstanceDao.getObjectById(flowInstId);
        JSONObject viewDoc = new JSONObject();
        if (wfInst == null) {
            return viewDoc;
        }
        FlowInfo flowInfo = flowInfoDao.getFlowDefineById(wfInst.getFlowCode(), wfInst.getFlowVersion());
        if (flowInfo == null) {
            return viewDoc;
        }
        flowInstanceDao.fetchObjectReference(wfInst, "flowNodeInstances");
        List<NodeInstance> nodeInstSet = wfInst.getFlowNodeInstances();
        viewDoc.put("flow", flowInfo.getFlowJsonDesc());
        viewDoc.put("nodes", nodeInstSet);
        return viewDoc;
    }

    @Override
    public JSONArray queryNodeInstancesByType(Map<String, Object> searchColumn, PageDesc pageDesc) {

        //queryType C 已完成 N 待办， A（ALL） 所有， V 总揽  S 状态统计
        String queryType = StringBaseOpt.castObjectToString(searchColumn.get("queryType"), "S");
        if (Strings.CI.equalsAny(queryType, "C", "N", "A", "All")) {
            if (Strings.CS.equalsAny(queryType, "C", "N")) {
                searchColumn.put("nodeState", queryType);
            }
            // R-D2/L5：列表分支默认排除归档（与主列表口径一致）
            if (!"true".equalsIgnoreCase(String.valueOf(searchColumn.get("includeArchived")))) {
                searchColumn.put("excludeArchived", Boolean.TRUE);
            }
            // 列表分支：totalRows 由 DAO 查询回写到调用方传入的 pageDesc
            return nodeInstanceDao.listNodeInstances(searchColumn, pageDesc);
        }
        // 查询需要关联到节点信息
        if ("V".equals(queryType)) {
            String flowInstId = StringBaseOpt.castObjectToString(searchColumn.get("flowInstId"));
            if (StringUtils.isBlank(flowInstId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.611.flow_inst_id_required"));
            }
            FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
            if (flowInst == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.652.flow_inst_not_found", flowInstId));
            }
            return asUnpagedResult(nodeInstanceDao.viewFlowNodes(
                    flowInstId, flowInst.getFlowCode(), flowInst.getFlowVersion()), pageDesc);
        }
        // S 状态统计
        String flowInstId = StringBaseOpt.castObjectToString(searchColumn.get("flowInstId"));
        if (StringUtils.isNotBlank(flowInstId)) {
            FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
            if (flowInst != null) {
                return asUnpagedResult(nodeInstanceDao.viewFlowNodeState(
                        flowInstId, flowInst.getFlowCode(), flowInst.getFlowVersion(), searchColumn), pageDesc);
            }
        }
        String flowCode = StringBaseOpt.castObjectToString(searchColumn.get("flowCode"));
        if (StringUtils.isBlank(flowCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_inst_or_code_required"));
        }
        long version = flowInfoDao.getLastVersion(flowCode);
        return asUnpagedResult(nodeInstanceDao.viewFlowNodes(flowCode, version, searchColumn), pageDesc);
    }

    /**
     * 不分页分支（V/S）统一把结果条数回写到 pageDesc.totalRows，
     * 让 Controller 用同一的 PageQueryResult 包装时 totalRows 与数据一致。
     */
    private JSONArray asUnpagedResult(JSONArray result, PageDesc pageDesc) {
        JSONArray array = result == null ? new JSONArray() : result;
        pageDesc.setTotalRows(array.size());
        return array;
    }

}
