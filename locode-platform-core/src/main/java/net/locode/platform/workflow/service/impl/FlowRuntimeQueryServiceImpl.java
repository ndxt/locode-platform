package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.utils.ApproveSupport;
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
     * 审批节点（A2-6）optParamsJson 另补 approveSummary——同 nodeId 全轮次实例的
     * 审批结果计数（agreeCount/rejectCount/pendingCount/total），供审批进度展示与 DDE 消费。
     */
    private List<NodeInstance> assembleNodeList(com.alibaba.fastjson2.JSONArray rows) {
        if (rows == null || rows.isEmpty()) {
            return Collections.emptyList();
        }
        Map<String, Map<String, Object>> approveSummaries = collectApproveSummaries(rows);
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
            Map<String, Object> summary = approveSummaries.get(row.getString("nodeId"));
            if (summary != null) {
                if (nodeInst.getOptParamsJson() == null) {
                    nodeInst.setOptParamsJson(new JSONObject());
                }
                nodeInst.getOptParamsJson().put("approveSummary", summary);
            }
            nodeInstList.add(nodeInst);
        }
        return nodeInstList;
    }

    /**
     * 按节点定义聚合审批结果计数：节点定义 optParam 带 approve 键的行，
     * 按 nodeId 汇总全轮次实例的 agree/agree2（同意）、reject（否决）与未提交数。
     * <p>口径说明（L11）：本聚合按 nodeId 收全部 token 组与全部轮次——展示进度
     * 用（"该环节共多少人、已同意多少"）；而流程内变量 _approvals /
     * ApproveSupport.collectGroup 按组令牌过滤（同一 nodeId 多组并行审批时
     * 只统计本组）。两者在 V 型多实例 / 并行分支同节点场景下数值不同，属预期。</p>
     */
    private Map<String, Map<String, Object>> collectApproveSummaries(com.alibaba.fastjson2.JSONArray rows) {
        Map<String, List<NodeInstance>> approveGroups = new HashMap<>();
        for (int i = 0; i < rows.size(); i++) {
            com.alibaba.fastjson2.JSONObject row = rows.getJSONObject(i);
            String defOptParam = row.getString("defOptParam");
            if (StringUtils.isBlank(defOptParam) || !defOptParam.contains("approve")) {
                continue;
            }
            JSONObject optParam = JSONObject.parseObject(defOptParam);
            if (optParam == null || optParam.getJSONObject("approve") == null) {
                continue;
            }
            approveGroups.computeIfAbsent(row.getString("nodeId"), k -> new ArrayList<>())
                    .add(row.toJavaObject(NodeInstance.class));
        }
        Map<String, Map<String, Object>> summaries = new HashMap<>();
        for (Map.Entry<String, List<NodeInstance>> ent : approveGroups.entrySet()) {
            summaries.put(ent.getKey(), ApproveSupport.summarize(ent.getValue()));
        }
        return summaries;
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
