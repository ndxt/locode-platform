package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;

import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.workflow.po.FlowInfo;

import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;

/** Publication generates runtime IDs; retain every semantic field and topology reference. */
public final class FlowPublicationDigest {
    private FlowPublicationDigest() {}

    public static boolean hasRunnableDefinition(FlowInfo flow) {
        return flow != null && flow.getFlowVersion() != null && flow.getFlowVersion() > 0
                && FlowInfo.FLOW_STATE_NORMAL.equals(flow.getFlowState())
                && !Boolean.TRUE.equals(flow.isDeleted()) && flow.getFirstNodeId() != null
                && flow.getNodeList().stream().anyMatch(node -> flow.getFirstNodeId().equals(node.getNodeId()));
    }

    public static String digest(FlowInfo flow) {
        Map<String, Object> content = new TreeMap<>();
        content.put("flowName", flow.getFlowName());
        content.put("flowDesc", flow.getFlowDesc());
        content.put("flowClass", flow.getFlowClass());
        content.put("moduleId", flow.getModuleId());
        content.put("applicationId", flow.getApplicationId());
        content.put("topUnit", flow.getTopUnit());
        content.put("timeLimit", flow.getTimeLimit());
        content.put("expireOpt", flow.getExpireOpt());
        content.put("expireCallApi", flow.getExpireCallApi());
        content.put("warningParam", flow.getWarningParam());
        JSONObject definition = flow.getFlowJsonDesc();
        if (definition == null) throw invalid();
        definition = JSON.parseObject(JSON.toJSONString(definition, JSONWriter.Feature.WriteMapNullValue));
        JSONArray nodes = definition.getJSONArray("nodeList");
        JSONArray transitions = definition.getJSONArray("transList");
        if (nodes == null || transitions == null) throw invalid();
        Map<String, String> ids = new HashMap<>();
        for (int i = 0; i < nodes.size(); i++) {
            JSONObject node = nodes.getJSONObject(i);
            String id = node.getString("nodeId");
            if (id == null || id.isBlank() || ids.put(id, "node:" + i) != null) throw invalid();
        }
        for (int i = 0; i < nodes.size(); i++) {
            JSONObject node = nodes.getJSONObject(i);
            node.put("nodeId", ids.get(node.getString("nodeId")));
        }
        for (int i = 0; i < transitions.size(); i++) {
            JSONObject transition = transitions.getJSONObject(i);
            String start = ids.get(transition.getString("startNodeId"));
            String end = ids.get(transition.getString("endNodeId"));
            if (start == null || end == null) throw invalid();
            transition.put("transId", "edge:" + i);
            transition.put("startNodeId", start);
            transition.put("endNodeId", end);
        }
        content.put("flowJsonDesc", definition);
        return PublicationDigest.digest(content);
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.workflow.publication_invalid_definition"));
    }
}
