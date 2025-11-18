package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import lombok.Getter;
import net.locode.platform.dde.utils.ConstantValue;

/**
 * DDE业务流程中的 链接节点
 */
@Getter
public class LinkEdge {
    private final String stratNodeId;
    private final String endNodeId;
    private final String expression;
    private final String stepOrder;
    private final boolean isBranch;
    public LinkEdge(JSONObject linkJson){
        stratNodeId = linkJson.getString(ConstantValue.EDGE_START_NODE_TAG);
        endNodeId = linkJson.getString(ConstantValue.EDGE_END_NODE_TAG);
        stepOrder = linkJson.getString("stepOrder");
        expression = linkJson.getString("expression");
        isBranch = BooleanBaseOpt.castObjectToBoolean(linkJson.get("isBranch"), false);
    }
}
