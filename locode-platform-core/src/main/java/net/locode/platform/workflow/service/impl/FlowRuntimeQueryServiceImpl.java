package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.utils.PageBindingSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * 运行时实体读取和节点列表投影实现。
 */
@Service
@Transactional(readOnly = true)
public class FlowRuntimeQueryServiceImpl implements FlowRuntimeQueryService {

    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private NodeInfoDao nodeInfoDao;
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowWarningDao flowWarningDao;

    @Override
    public FlowInstance getFlowInstById(String flowInstId) {
        return flowInstanceDao.getObjectWithReferences(flowInstId);
    }

    @Override
    public NodeInstance getNodeInstById(String nodeInstId) {
        return nodeInstanceDao.getObjectById(nodeInstId);
    }

    @Override
    public FlowStage getFlowStageByNodeInstId(String nodeInstId) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return null;
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            return null;
        }
        flowInstanceDao.fetchObjectReference(flowInst, "flowStages");
        NodeInfo nodeInfo = nodeInfoDao.getObjectById(nodeInst.getNodeId());
        if (nodeInfo == null) {
            return null;
        }
        return flowInst.getFlowStageByCode(nodeInfo.getStageCode());
    }

    @Override
    public Map<String, String> listFlowNodeForCreate(String flowInstId) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listObjectsByProperties(
            Map.of("flowCode", flowInst.getFlowCode(), "version", flowInst.getFlowVersion()));
        Map<String, String> nodes = new HashMap<>();
        for (NodeInfo node : nodeList) {
            if (StringUtils.isNotBlank(node.getNodeCode())) {
                nodes.put(node.getNodeCode(), node.getNodeName());
            }
        }
        return nodes;
    }

    @Override
    public List<NodeInstance> listNodeInstanceByNodeCode(String flowInstId, String nodeCode) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listNodeByNodecode(
            flowInst.getFlowCode(), flowInst.getFlowVersion(), nodeCode);
        if (nodeList == null) {
            return null;
        }
        List<NodeInstance> nodeInstList = new ArrayList<>();
        for (NodeInfo node : nodeList) {
            nodeInstList.addAll(flowInst.getAllNodeInstancesByNodeid(node.getNodeId()));
        }
        return nodeInstList;
    }

    @Override
    public List<NodeInstance> listFlowInstNodes(String flowInstId) {
        // 单条 join SQL：节点实例 + 节点定义字段一次取回（原实现每节点一次 nodeInfoDao 查询）
        return assembleNodeList(nodeInstanceDao.listNodeInstWithNodeInfo(flowInstId, null));
    }

    @Override
    public List<NodeInstance> listRecentlyUpdatedNodes(String flowInstId, Object timeSpan) {
        Date updateTimeAfter = DatetimeOpt.subTimeSpan(DatetimeOpt.currentUtilDate(), timeSpan);
        return assembleNodeList(nodeInstanceDao.listNodeInstWithNodeInfo(flowInstId, updateTimeAfter));
    }

    /**
     * 把 join SQL 的行（节点实例列 + NODE_NAME + DEF_* 定义字段）组装为 NodeInstance：
     * 设置 nodeName、optParamsJson（PageBinding 统一出参，定义字段经轻量 NodeInfo 桥接）。
     */
    private List<NodeInstance> assembleNodeList(com.alibaba.fastjson2.JSONArray rows) {
        if (rows == null || rows.isEmpty()) {
            return Collections.emptyList();
        }
        List<NodeInstance> nodeInstList = new ArrayList<>(rows.size());
        for (int i = 0; i < rows.size(); i++) {
            com.alibaba.fastjson2.JSONObject row = rows.getJSONObject(i);
            NodeInstance nodeInst = row.toJavaObject(NodeInstance.class);
            nodeInst.setNodeName(row.getString("nodeName"));
            // 轻量 NodeInfo 桥接（仅 PageBindingSupport 所需字段），不再查库
            NodeInfo def = new NodeInfo();
            def.setOptCode(row.getString("defOptCode"));
            def.setApplicationId(row.getString("defApplicationId"));
            def.setModuleId(row.getString("defModuleId"));
            def.setFlowCode(row.getString("defFlowCode"));
            String defOptParam = row.getString("defOptParam");
            if(StringUtils.isNotBlank(defOptParam)) {
                def.setOptParam(JSONObject.parseObject(defOptParam));
            }
            nodeInst.setOptParamsJson(PageBindingSupport.buildBindingOutput(def));
            nodeInstList.add(nodeInst);
        }
        return nodeInstList;
    }

    @Override
    public List<NodeInstance> listFlowActiveNodes(String flowInstId) {
        return nodeInstanceDao.listNodeInstByState(flowInstId, NodeInstance.NODE_STATE_NORMAL);
    }

    @Override
    public List<FlowStage> listStageInstByFlowInstId(String flowInstId) {
        return flowStageDao.listStageInstByFlowInstId(flowInstId);
    }

    // ===== 流程预警查询（原 FlowEngine.listFlowWarning*） =====

    @Override
    public List<FlowWarning> listFlowWarning(Map<String, Object> filterMap, PageDesc pageDesc) {
        return new ArrayList<>(flowWarningDao.listObjectsByProperties(filterMap, pageDesc));
    }

    @Override
    public List<FlowWarning> listFlowWarningByInst(String flowInstId, PageDesc pageDesc) {
        return new ArrayList<>(flowWarningDao.listFlowWarningByInst(flowInstId, pageDesc));
    }

    @Override
    public List<FlowWarning> listFlowWarningByNodeInst(String nodeInstId, PageDesc pageDesc) {
        return new ArrayList<>(flowWarningDao.listFlowWarningByNodeInst(nodeInstId, pageDesc));
    }

    @Override
    public List<FlowWarning> listDeadLetterWarnings(String topUnit, PageDesc pageDesc) {
        return flowWarningDao.listDeadLetterWarnings(topUnit, pageDesc);
    }

    @Override
    public List<FlowWarning> listFlowWarningByWarningCode(String warningCode, PageDesc pageDesc) {
        return new ArrayList<>(flowWarningDao.listFlowWarningByWarningCode(warningCode, pageDesc));
    }
}
