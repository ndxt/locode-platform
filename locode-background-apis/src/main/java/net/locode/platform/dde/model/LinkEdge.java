package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import lombok.Getter;
import net.locode.platform.dde.utils.ConstantValue;

/**
 * DDE业务流程中的 链接节点
 */
@Getter
public class LinkEdge {
    private final String stratNode;
    private final String endNode;
    private final String expression;
    public LinkEdge(JSONObject linkJson){
        stratNode = linkJson.getString(ConstantValue.EDGE_START_NODE_TAG);
        endNode = linkJson.getString(ConstantValue.EDGE_END_NODE_TAG);
        expression = linkJson.getString("expression");
    }
}
