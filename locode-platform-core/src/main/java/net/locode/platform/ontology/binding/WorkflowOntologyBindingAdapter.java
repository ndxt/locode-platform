package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 工作流生命周期适配器（方案 §15 规则 7、ONT-M2-003）：
 * 从模块已发布流程（flowVersion>0 的最新正式版本）的 flowJsonDesc
 * 生成生命周期候选：节点 → 状态、转换 → transition、firstNodeId → initial。
 * 目标对象、状态字段与转换触发的动作由 LLM 建模或人工指派（全部 inferred，提示级）。
 */
@Service
public class WorkflowOntologyBindingAdapter {

    @Autowired
    private FlowInfoDao flowInfoDao;

    @Transactional(readOnly = true)
    public boolean isImplementationAvailable(String flowCode) {
        return isUsableFlow(StringUtils.isBlank(flowCode)
                ? null : flowInfoDao.getLastVersionFlowByCode(flowCode));
    }

    @Transactional(readOnly = true)
    public boolean isVersionAvailable(String flowCode, String version) {
        if (StringUtils.isBlank(flowCode) || StringUtils.isBlank(version)) {
            return false;
        }
        try {
            return isUsableFlow(flowInfoDao.getFlowDefineById(
                    flowCode, Integer.valueOf(version)));
        } catch (NumberFormatException ignored) {
            return false;
        }
    }

    @Transactional(readOnly = true)
    public String getLatestVersionText(String flowCode) {
        if (StringUtils.isBlank(flowCode)) {
            return null;
        }
        FlowInfo flow = flowInfoDao.getLastVersionFlowByCode(flowCode);
        return isUsableFlow(flow) ? String.valueOf(flow.getFlowVersion()) : null;
    }

    /**
     * 检查流程节点引用的子流程是否存在；返回缺失的 flowCode 列表。
     */
    @Transactional(readOnly = true)
    public JSONArray listMissingSubflows(String flowCode, String version) {
        JSONArray missing = new JSONArray();
        FlowInfo flow = resolveFlow(flowCode, version);
        if (flow == null || flow.getFlowJsonDesc() == null) {
            return missing;
        }
        JSONArray nodes = flow.getFlowJsonDesc().getJSONArray("nodeList");
        if (nodes == null) {
            return missing;
        }
        Set<String> checked = new HashSet<>();
        for (int i = 0; i < nodes.size(); i++) {
            String subFlowCode = nodes.getJSONObject(i).getString("subFlowCode");
            if (StringUtils.isNotBlank(subFlowCode)
                    && checked.add(subFlowCode)
                    && !isImplementationAvailable(subFlowCode)) {
                missing.add(subFlowCode);
            }
        }
        return missing;
    }

    /**
     * 生成模块的生命周期候选片段（lifecycles + provenance）；无已发布流程返回 null。
     */
    @Transactional(readOnly = true)
    public JSONObject buildLifecycleCandidates(String moduleId) {
        List<FlowInfo> flows = flowInfoDao.listObjectsByProperties(
                Map.of("moduleId", moduleId));
        if (flows == null || flows.isEmpty()) {
            return null;
        }
        // 每个 flowCode 取最新正式版本（flowVersion>0 且未删除、状态正常/已发布）
        Map<String, FlowInfo> latest = new HashMap<>();
        for (FlowInfo flow : flows) {
            if (flow.isDeleted()
                    || flow.getFlowVersion() == null || flow.getFlowVersion() <= 0) {
                continue;
            }
            String state = flow.getFlowState();
            if (!FlowInfo.FLOW_STATE_NORMAL.equals(state)
                    && !FlowInfo.FLOW_STATE_PUBLISHED.equals(state)) {
                continue;
            }
            FlowInfo existing = latest.get(flow.getFlowCode());
            if (existing == null || flow.getFlowVersion() > existing.getFlowVersion()) {
                latest.put(flow.getFlowCode(), flow);
            }
        }
        if (latest.isEmpty()) {
            return null;
        }
        JSONArray lifecycles = new JSONArray();
        JSONObject provenanceLifecycles = new JSONObject();
        latest.values().stream()
                .sorted(Comparator.comparing(FlowInfo::getFlowCode))
                .forEach(flow -> {
                    JSONObject candidate = buildLifecycleCandidate(flow);
                    if (candidate == null) {
                        return;
                    }
                    lifecycles.add(candidate);
                    provenanceLifecycles.put(candidate.getString("id"), new JSONObject()
                            .fluentPut("source", "rule-import")
                            .fluentPut("status", "inferred")
                            .fluentPut("confidence", 0.6)
                            .fluentPut("assumptions", new JSONArray()
                                    .fluentAdd("流程节点映射为对象状态，转换触发动作待绑定")
                                    .fluentAdd("目标对象与状态字段待指派")));
                });
        if (lifecycles.isEmpty()) {
            return null;
        }
        JSONObject fragment = new JSONObject();
        fragment.put("lifecycles", lifecycles);
        JSONObject provenance = new JSONObject();
        provenance.put("lifecycles", provenanceLifecycles);
        fragment.put("provenance", provenance);
        return fragment;
    }

    /**
     * 单个流程 → 生命周期候选：nodeList → 状态集合，transList → transitions，
     * firstNodeId/首节点 → initial；转换的 action 留空待绑定
     */
    private JSONObject buildLifecycleCandidate(FlowInfo flow) {
        JSONObject flowJson = flow.getFlowJsonDesc();
        if (flowJson == null) {
            return null;
        }
        JSONArray nodeList = flowJson.getJSONArray("nodeList");
        if (nodeList == null || nodeList.isEmpty()) {
            return null;
        }
        Map<String, String> nodeNames = new HashMap<>();
        Map<String, List<String>> nodeRoles = new HashMap<>();
        for (int i = 0; i < nodeList.size(); i++) {
            JSONObject node = nodeList.getJSONObject(i);
            String nodeId = node.getString("nodeId");
            nodeNames.put(nodeId,
                    StringUtils.defaultIfBlank(node.getString("nodeName"), nodeId));
            if (StringUtils.isNotBlank(node.getString("roleCode"))) {
                List<String> roles = nodeRoles.computeIfAbsent(nodeId, key -> new ArrayList<>());
                if (!roles.contains(node.getString("roleCode"))) {
                    roles.add(node.getString("roleCode"));
                }
            }
        }
        String firstNodeId = StringUtils.defaultIfBlank(flow.getFirstNodeId(),
                StringUtils.defaultIfBlank(flowJson.getString("firstNodeId"),
                        nodeList.getJSONObject(0).getString("nodeId")));
        JSONArray transitions = new JSONArray();
        JSONArray transList = flowJson.getJSONArray("transList");
        if (transList != null) {
            for (int i = 0; i < transList.size(); i++) {
                JSONObject trans = transList.getJSONObject(i);
                String from = trans.getString("startNodeId");
                String to = trans.getString("endNodeId");
                if (StringUtils.isBlank(from) || StringUtils.isBlank(to)) {
                    continue;
                }
                JSONObject transition = new JSONObject();
                transition.put("id", "t-" + FieldType.mapToHumpName(
                        StringUtils.defaultString(trans.getString("transId")), false, true));
                transition.put("from", new JSONArray().fluentAdd(
                        FieldType.mapToHumpName(from, false, true)));
                transition.put("to", FieldType.mapToHumpName(to, false, true));
                // 转换触发动作待绑定（流程节点引用的 DDE API 在合并阶段对账）
                transition.put("action", "");
                if (nodeRoles.containsKey(to)) {
                    transition.put("roles", nodeRoles.get(to));
                }
                transition.put("label", nodeNames.getOrDefault(from, from) + " → "
                        + nodeNames.getOrDefault(to, to));
                transitions.add(transition);
            }
        }
        JSONObject lifecycle = new JSONObject();
        lifecycle.put("id", "flow-" + FieldType.mapToHumpName(flow.getFlowCode(), false, true) + ".lifecycle");
        lifecycle.put("object", "");
        lifecycle.put("stateProperty", "");
        lifecycle.put("initial", FieldType.mapToHumpName(firstNodeId, false, true));
        lifecycle.put("states", nodeNames.keySet().stream()
                .map(name -> FieldType.mapToHumpName(name, false, true))
                .distinct()
                .sorted()
                .toList());
        lifecycle.put("transitions", transitions);
        lifecycle.put("source", new JSONObject()
                .fluentPut("kind", "workflow")
                .fluentPut("flowCode", flow.getFlowCode())
                .fluentPut("version", String.valueOf(flow.getFlowVersion())));
        return lifecycle;
    }

    private boolean isUsableFlow(FlowInfo flow) {
        if (flow == null || flow.isDeleted() || flow.getFlowVersion() == null
                || flow.getFlowVersion() <= 0) {
            return false;
        }
        String state = flow.getFlowState();
        return FlowInfo.FLOW_STATE_NORMAL.equals(state)
                || FlowInfo.FLOW_STATE_PUBLISHED.equals(state);
    }

    private FlowInfo resolveFlow(String flowCode, String version) {
        if (StringUtils.isBlank(flowCode)) {
            return null;
        }
        if (StringUtils.isBlank(version)) {
            return flowInfoDao.getLastVersionFlowByCode(flowCode);
        }
        try {
            return flowInfoDao.getFlowDefineById(flowCode, Integer.valueOf(version));
        } catch (NumberFormatException ignored) {
            return null;
        }
    }
}
