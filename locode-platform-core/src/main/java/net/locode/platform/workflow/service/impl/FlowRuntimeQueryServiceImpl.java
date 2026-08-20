package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONObject;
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
        List<NodeInstance> nodeInstList = nodeInstanceDao.listNodeInstByFlowInst(flowInstId);
        if (nodeInstList == null) {
            return Collections.emptyList();
        }
        for (NodeInstance nodeInst : nodeInstList) {
            NodeInfo node = nodeInfoDao.getObjectById(nodeInst.getNodeId());
            if (node == null) {
                continue;
            }
            nodeInst.setNodeName(node.getNodeName());
            // 页面绑定统一出参（PageBindingSupport 解析 optParam；pageId=optCode）
            nodeInst.setOptParamsJson(PageBindingSupport.buildBindingOutput(node));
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
