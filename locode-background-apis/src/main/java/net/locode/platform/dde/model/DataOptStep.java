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
 */
@Getter
public class DataOptStep {

    protected static final Logger logger = LoggerFactory.getLogger(DataOptStep.class);

    private final Map<String, JSONObject> nodeMap = new HashMap<>(50);
    private final Map<String, List<JSONObject>> linkMap = new HashMap<>(100);
    private JSONObject currentStep;
    private int stepNo;

    public DataOptStep(Map<String, JSONObject> nodeMap, Map<String, List<JSONObject>> linkMap) {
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
                nodeMap.put(nodeJson.getString("id"), nodeJson);
            }
        }
        JSONArray links = dataOptJson.getJSONArray("edges");
        for (Object obj : links) {
            if (obj instanceof JSONObject linkJson) {
                String sourceId = linkJson.getString(ConstantValue.EDGE_START_NODE_TAG);
                List<JSONObject> nextNodes = linkMap.get(sourceId);
                if (nextNodes != null) {
                    nextNodes.add(linkJson);
                } else {
                    List<JSONObject> jsonObjects = new ArrayList<>();
                    jsonObjects.add(linkJson);
                    linkMap.put(sourceId, jsonObjects);
                }
            }
        }
    }

    public void setStartStep() {
        for (Map.Entry<String, JSONObject> m : nodeMap.entrySet()) {
            if ("start".equals(m.getValue().getString("type"))) {
                currentStep = getOptStep(m.getKey());
                return;
            }
        }
        setEndStep();
    }

    public JSONObject getOptStep(String id) {
        return nodeMap.get(id);
    }

    public void setEndStep() {
        this.currentStep = createEmptyObject();
        stepNo++;
    }

    public List<JSONObject> getNextLinks(String id) {
        return linkMap.get(id);
    }

    public void seekToCycleEnd(String id) {
        HashSet<String> hasAddedNode = new HashSet<>();
        ArrayDeque<LeftRightPair<String, Integer>> branchNode = new ArrayDeque<>();
        hasAddedNode.add(id);
        String curId = id;
        int cascade = 0;
        while (true) {
            List<JSONObject> nexts = linkMap.get(curId);
            if (nexts != null && !nexts.isEmpty()) {
                for (JSONObject n : nexts) {
                    String nId = n.getString(ConstantValue.EDGE_START_END_TAG);
                    if (hasAddedNode.contains(nId)) {
                        continue;
                    }
                    hasAddedNode.add(nId);
                    JSONObject nextNode = nodeMap.get(nId);
                    String stepType = nextNode.getString("type");
                    if (ConstantValue.CYCLE_FINISH.equals(stepType)) {
                        if (cascade == 0) {
                            setCurrentStep(nextNode);
                            return;
                        } else {
                            branchNode.push(new LeftRightPair<>(nId, cascade-1));;
                        }
                    } else if (ConstantValue.CYCLE.equals(stepType)) {
                        branchNode.push(new LeftRightPair<>(nId, cascade+1));;
                    } else {
                        branchNode.push(new LeftRightPair<>(nId, cascade));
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
                getNextStep(currentStep.getString("id")));
        }
    }

    public JSONObject getNextStep(String id) {
        List<JSONObject> links = getNextLinks(id);
        if (links == null || links.isEmpty()) {
            logger.error("当前节点("+ id +")没有有效的后续节点。" );
            return createEmptyObject();
        }
        if (links.size() > 1) {
            logger.error("当前节点("+ id +")有多个后续节点。" );
            return createEmptyObject();
        }
        return getOptStep(links.get(0).getString(ConstantValue.EDGE_START_END_TAG));
    }

    private JSONObject createEmptyObject() {
        return new JSONObject();
    }

    public boolean isEndStep() {
        if(currentStep==null){
            return true;
        }
        return currentStep.isEmpty();
    }

    public void setCurrentStep(JSONObject currentStep) {
        this.currentStep = currentStep;
        stepNo++;
    }

}

