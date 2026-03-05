package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import lombok.Getter;
import net.locode.platform.dde.utils.ConstantValue;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.*;

/**
 * @author zhf
 * @author codefan@sina.com
 * @version 2.0
 */
public class DataOptStep {

    protected static final Logger logger = LoggerFactory.getLogger(DataOptStep.class);

    @Getter
    private final Map<String, OptNode> nodeMap;
    @Getter
    private final Map<String, List<LinkEdge>> linkMap;

    private final Deque<OptNode> currentSteps; // 可以运行的节点
    private final Map<String, Integer> preparingNode; // 准备中的节点

    public DataOptStep(Map<String, OptNode> nodeMap, Map<String, List<LinkEdge>> linkMap) {
        this.currentSteps = new LinkedList<>();
        this.preparingNode = new HashMap<>(10);
        this.nodeMap = nodeMap;
        this.linkMap = linkMap;
    }

    public DataOptStep(JSONObject dataOptJson) {
        this.currentSteps = new LinkedList<>();
        this.preparingNode = new HashMap<>(10);
        this.nodeMap = new HashMap<>(50);
        this.linkMap = new HashMap<>(100);
        this.mapData(dataOptJson);
    }

    private void mapData(JSONObject dataOptJson) {
        //这个什么意思 所有的节点吗？
        JSONArray nodes = dataOptJson.getJSONArray("nodes");
        for (Object obj : nodes) {
            if (obj instanceof JSONObject nodeJson) {
                nodeMap.put(nodeJson.getString("id"), new OptNode(nodeJson));
            }
        }
        JSONArray links = dataOptJson.getJSONArray("edges");
        for (Object obj : links) {
            if (obj instanceof JSONObject linkJson) {
                String sourceId = linkJson.getString(ConstantValue.EDGE_START_NODE_TAG);
                List<LinkEdge> nextNodes = linkMap.get(sourceId);
                LinkEdge linkEdge = new LinkEdge(linkJson);
                // 参数依赖的边，需要判断是否所有的参数都被设置
                if("P".equals(linkEdge.getEdgeType())) {
                    OptNode nextNode = nodeMap.get(linkEdge.getTargetNodeId());
                    assert nextNode != null : "连接边的目标节点" + linkEdge.getTargetNodeId() + "没有对应的节点信息。";
                    nextNode.setIndegree(nextNode.getIndegree() + 1);
                }
                if (nextNodes != null) {
                    nextNodes.add(linkEdge);
                } else {
                    List<LinkEdge> jsonObjects = new ArrayList<>();
                    jsonObjects.add(linkEdge);
                    linkMap.put(sourceId, jsonObjects);
                }
            }
        }
    }

    public void setStartStep() {
        for (Map.Entry<String, OptNode> m : nodeMap.entrySet()) {
            if ("start".equals(m.getValue().getType())) {
                currentSteps.add(m.getValue());
                return;
            }
        }
        setEndStep();
    }


    public void seekToCycleEnd(String id) {
        HashSet<String> hasAddedNode = new HashSet<>();
        ArrayDeque<LeftRightPair<String, Integer>> branchNode = new ArrayDeque<>();
        hasAddedNode.add(id);
        String curId = id;
        int cascade = 0;
        while (true) {
            List<LinkEdge> edges = linkMap.get(curId);
            if (edges != null && !edges.isEmpty()) {
                for (LinkEdge n : edges) {
                    if (hasAddedNode.contains(n.getTargetNodeId())) {
                        continue;
                    }
                    hasAddedNode.add(n.getTargetNodeId());
                    OptNode nextNode = nodeMap.get(n.getTargetNodeId());
                    //String stepType = nextNode.getString("type");
                    if (ConstantValue.OPT_TYPE_FINISH_CYCLE.equals(nextNode.getType())) {
                        if (cascade == 0) {
                            currentSteps.push(nextNode);
                            return;
                        } else {
                            branchNode.push(new LeftRightPair<>(n.getTargetNodeId(), cascade-1));;
                        }
                    } else if (ConstantValue.OPT_TYPE_CYCLE.equals(nextNode.getType())) {
                        branchNode.push(new LeftRightPair<>(n.getTargetNodeId(), cascade+1));;
                    } else {
                        branchNode.push(new LeftRightPair<>(n.getTargetNodeId(), cascade));
                    }
                }
            }
            if (branchNode.isEmpty()) {
                break;
            }
            LeftRightPair<String, Integer> branch = branchNode.pop();
            curId = branch.getLeft();
            cascade = branch.getRight();
        }
        setEndStep();
    }

    /**
     * 添加下一步 这个理论上不许要提供该外部，但是分支节点判断逻辑需要用到
     * @param optNodeId 下一步工作
     */
    public void addNextStep(String optNodeId) {
        currentSteps.push(nodeMap.get(optNodeId));
    }
    /**
     * 查看当前步骤
     * @return OptNode
     */
    public OptNode peekCurrentStep() {
        return currentSteps.peek();
    }

    /**
     * 弹出当前步骤
     * @return OptNode
     */
    public OptNode popCurrentStep() {
        return currentSteps.pop();
    }

    public void completeOptNode(String optNodeId) {
        List<LinkEdge> links = linkMap.get(optNodeId);
        if (links==null || links.isEmpty()) {
            return;
        }
        for (LinkEdge link : links){
            OptNode nextNode = nodeMap.get(link.getTargetNodeId());
            if(nextNode != null){
                if(nextNode.getIndegree()<=1){ // 单依赖 直接运行
                    currentSteps.push(nextNode);
                }else{ // 多依赖，标记依赖数
                    if(preparingNode.containsKey(nextNode.getId())){
                        int degree = preparingNode.get(nextNode.getId());
                        if(degree==1){
                            currentSteps.push(nextNode);
                            preparingNode.remove(nextNode.getId());
                        }else{
                            preparingNode.put(nextNode.getId(), degree-1);
                        }
                    }else{
                        // 首次到达多依赖节点，记录剩余依赖数（总入度 - 当前完成的 1 个）
                        preparingNode.put(nextNode.getId(), nextNode.getIndegree() - 1);
                    }
                }
            }
        }
    }

    public List<LinkEdge> getNextLinks(String id) {
        return linkMap.get(id);
    }

    public void setEndStep() {
        this.currentSteps.clear();//
    }

    public boolean isEndStep() {
        return currentSteps.isEmpty();
    }

}

