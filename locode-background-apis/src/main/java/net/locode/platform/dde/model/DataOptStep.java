package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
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
@Getter
public class DataOptStep {

    protected static final Logger logger = LoggerFactory.getLogger(DataOptStep.class);

    private final Map<String, OptNode> nodeMap = new HashMap<>(50);
    private final Map<String, List<LinkEdge>> linkMap = new HashMap<>(100);
    private OptNode currentStep;
    private int stepNo;

    public DataOptStep(Map<String, OptNode> nodeMap, Map<String, List<LinkEdge>> linkMap) {
        stepNo = 0;
        this.nodeMap.putAll(nodeMap);
        this.linkMap.putAll(linkMap);
    }

    public DataOptStep(JSONObject dataOptJson) {
        stepNo = 0;
        mapData(dataOptJson);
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
                if (nextNodes != null) {
                    nextNodes.add(new LinkEdge(linkJson));
                } else {
                    List<LinkEdge> jsonObjects = new ArrayList<>();
                    jsonObjects.add(new LinkEdge(linkJson));
                    linkMap.put(sourceId, jsonObjects);
                }
            }
        }
    }

    public void setStartStep() {
        for (Map.Entry<String, OptNode> m : nodeMap.entrySet()) {
            if ("start".equals(m.getValue().getType())) {
                currentStep = m.getValue();
                return;
            }
        }
        setEndStep();
    }

    public OptNode getOptStep(String id) {
        return nodeMap.get(id);
    }

    public void setEndStep() {
        this.currentStep = null;
        stepNo++;
    }

    public List<LinkEdge> getNextLinks(String id) {
        return linkMap.get(id);
    }

    public void seekToCycleEnd(String id) {
        HashSet<String> hasAddedNode = new HashSet<>();
        ArrayDeque<LeftRightPair<String, Integer>> branchNode = new ArrayDeque<>();
        hasAddedNode.add(id);
        String curId = id;
        int cascade = 0;
        while (true) {
            List<LinkEdge> nexts = linkMap.get(curId);
            if (nexts != null && !nexts.isEmpty()) {
                for (LinkEdge n : nexts) {
                    if (hasAddedNode.contains(n.getEndNodeId())) {
                        continue;
                    }
                    hasAddedNode.add(n.getEndNodeId());
                    OptNode nextNode = nodeMap.get(n.getEndNodeId());
                    //String stepType = nextNode.getString("type");
                    if (ConstantValue.CYCLE_FINISH.equals(nextNode.getType())) {
                        if (cascade == 0) {
                            setCurrentStep(nextNode);
                            return;
                        } else {
                            branchNode.push(new LeftRightPair<>(n.getEndNodeId(), cascade-1));;
                        }
                    } else if (ConstantValue.CYCLE.equals(nextNode.getType())) {
                        branchNode.push(new LeftRightPair<>(n.getEndNodeId(), cascade+1));;
                    } else {
                        branchNode.push(new LeftRightPair<>(n.getEndNodeId(), cascade));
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

    public void setNextStep() {
        if (!isEndStep()) {
            setCurrentStep(
                getNextStep(currentStep.getId()));
        }
    }

    public OptNode getNextStep(String id) {
        List<LinkEdge> links = getNextLinks(id);
        if (links == null || links.isEmpty()) {
            logger.error("当前节点("+ id +")没有有效的后续节点。" );
            return null;
        }
        if (links.size() > 1) {
            throw new ObjectException(ObjectException.LOGICAL_RULE_ERROE, "当前节点("+ id +")有多个后续节点。" );
        }
        return getOptStep(links.get(0).getEndNodeId());
    }

    private JSONObject createEmptyObject() {
        return new JSONObject();
    }

    public boolean isEndStep() {
        return currentStep==null;
    }

    public void setCurrentStep(OptNode currentStep) {
        this.currentStep = currentStep;
        stepNo++;
    }

}

