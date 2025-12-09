package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import lombok.Getter;
import net.locode.platform.dde.utils.ConstantValue;

/**
 * DDE业务流程中的 链接节点
 * @author codefan@sina.com
 */
@Getter
public class LinkEdge {
    private final String stratNodeId;
    private final String endNodeId;
    private final String expression;
    private final String stepOrder;
    /**
     * 依赖类型 P parameter参数依赖， T time时序依赖
     */
    private final String edgeType;
    public LinkEdge(JSONObject linkJson){
        stratNodeId = linkJson.getString(ConstantValue.EDGE_START_NODE_TAG);
        endNodeId = linkJson.getString(ConstantValue.EDGE_END_NODE_TAG);
        stepOrder = linkJson.getString("stepOrder");
        expression = linkJson.getString("expression");
        edgeType = StringBaseOpt.castObjectToString(linkJson.get("edgeType"), "T");
    }
}
