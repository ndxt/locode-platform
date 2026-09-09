package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.po.OntologyDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

/**
 * 语义上下文服务（ONT-M2-106）：向 AI/Agent 与前端提供按粒度裁剪的本体语义。
 * 三级粒度：summary（意图检索）/ full（对象详情）/ neighborhood（关系邻域）。
 * 数据只取已发布版本（草稿不参与运行时）；sensitive=hide 属性不进上下文（ONT-POL-033）；
 * inferred 元素不进上下文（低置信度候选不进 AI 上下文）。
 */
@Service
public class OntologyContextService {

    @Autowired
    private OntologyManager ontologyManager;

    /**
     * 紧凑摘要：对象（id/显示名/别名/键/分组）+ 动作（id/显示名/种类/风险/目标）。
     * 供 AI 意图检索；不含 inferred 元素与 hide 属性。
     */
    @Transactional(readOnly = true)
    public JSONObject summary(String ontologyId) {
        JSONObject definition = loadPublishedDefinition(ontologyId);
        if (definition == null) {
            return null;
        }
        JSONObject context = new JSONObject();
        context.put("ontologyId", ontologyId);
        context.put("displayName", definition.getString("displayName"));
        JSONArray objects = new JSONArray();
        for (JSONObject object : visibleObjects(definition)) {
            JSONObject item = new JSONObject();
            item.put("id", object.getString("id"));
            item.put("displayName", object.getString("displayName"));
            item.put("aliases", object.getJSONArray("aliases"));
            item.put("group", object.getString("group"));
            JSONObject key = object.getJSONObject("key");
            item.put("key", key == null ? null : key.getJSONArray("properties"));
            objects.add(item);
        }
        context.put("objects", objects);
        JSONArray actions = new JSONArray();
        for (JSONObject action : visibleActions(definition)) {
            JSONObject item = new JSONObject();
            item.put("id", action.getString("id"));
            item.put("displayName", action.getString("displayName"));
            item.put("kind", action.getString("kind"));
            item.put("target", action.getString("target"));
            JSONObject security = action.getJSONObject("security");
            item.put("risk", security == null ? null : security.getString("risk"));
            actions.add(item);
        }
        context.put("actions", actions);
        return context;
    }

    /**
     * 对象详情：属性（hide 除外）、关系、关联动作、生命周期与策略引用
     */
    @Transactional(readOnly = true)
    public JSONObject full(String ontologyId, String objectId) {
        JSONObject definition = loadPublishedDefinition(ontologyId);
        if (definition == null) {
            return null;
        }
        JSONObject object = findObject(definition, objectId);
        if (object == null || isInferred(definition, "objects", objectId)) {
            return null;
        }
        JSONObject detail = object.clone();
        // hide 属性不进上下文
        JSONArray properties = detail.getJSONArray("properties");
        if (properties != null) {
            JSONArray visible = new JSONArray();
            for (int i = 0; i < properties.size(); i++) {
                JSONObject property = properties.getJSONObject(i);
                if (!"hide".equals(property.getString("sensitive"))) {
                    visible.add(property);
                }
            }
            detail.put("properties", visible);
        }
        JSONObject result = new JSONObject();
        result.put("object", detail);
        result.put("links", linksOf(definition, objectId));
        result.put("actions", actionsOf(definition, objectId));
        result.put("lifecycle", lifecycleOf(definition, objectId));
        return result;
    }

    /**
     * 关系邻域：对象 + 一跳关联对象摘要
     */
    @Transactional(readOnly = true)
    public JSONObject neighborhood(String ontologyId, String objectId) {
        JSONObject definition = loadPublishedDefinition(ontologyId);
        if (definition == null) {
            return null;
        }
        JSONObject object = findObject(definition, objectId);
        if (object == null || isInferred(definition, "objects", objectId)) {
            return null;
        }
        JSONObject result = new JSONObject();
        JSONObject center = new JSONObject();
        center.put("id", objectId);
        center.put("displayName", object.getString("displayName"));
        result.put("object", center);
        JSONArray neighbors = new JSONArray();
        JSONArray links = definition.getJSONArray("links");
        if (links != null) {
            for (int i = 0; i < links.size(); i++) {
                JSONObject link = links.getJSONObject(i);
                String other = null;
                String direction = null;
                if (StringUtils.equals(objectId, link.getString("from"))) {
                    other = link.getString("to");
                    direction = "out";
                } else if (StringUtils.equals(objectId, link.getString("to"))) {
                    other = link.getString("from");
                    direction = "in";
                }
                if (other == null) {
                    continue;
                }
                JSONObject neighborObject = findObject(definition, other);
                if (neighborObject == null || isInferred(definition, "objects", other)) {
                    continue;
                }
                neighbors.add(new JSONObject()
                        .fluentPut("linkId", link.getString("id"))
                        .fluentPut("linkName", link.getString("displayName"))
                        .fluentPut("direction", direction)
                        .fluentPut("cardinality", link.getString("cardinality"))
                        .fluentPut("object", new JSONObject()
                                .fluentPut("id", other)
                                .fluentPut("displayName", neighborObject.getString("displayName"))));
            }
        }
        result.put("neighbors", neighbors);
        return result;
    }

    private JSONObject loadPublishedDefinition(String ontologyId) {
        OntologyDefine define = ontologyManager.getLatestPublished(ontologyId);
        if (define == null || StringUtils.isBlank(define.getDefinitionJson())) {
            return null;
        }
        return JSONObject.parseObject(define.getDefinitionJson());
    }

    private List<JSONObject> visibleObjects(JSONObject definition) {
        List<JSONObject> result = new ArrayList<>();
        JSONArray objects = definition.getJSONArray("objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                JSONObject object = objects.getJSONObject(i);
                if (!isInferred(definition, "objects", object.getString("id"))) {
                    result.add(object);
                }
            }
        }
        return result;
    }

    private List<JSONObject> visibleActions(JSONObject definition) {
        List<JSONObject> result = new ArrayList<>();
        JSONArray actions = definition.getJSONArray("actions");
        if (actions != null) {
            for (int i = 0; i < actions.size(); i++) {
                JSONObject action = actions.getJSONObject(i);
                if (action.getBooleanValue("discoverable", true)
                        && !isInferred(definition, "actions", action.getString("id"))) {
                    result.add(action);
                }
            }
        }
        return result;
    }

    private boolean isInferred(JSONObject definition, String category, String elementId) {
        JSONObject provenance = definition.getJSONObject("provenance");
        if (provenance == null) {
            return false;
        }
        JSONObject categoryMap = provenance.getJSONObject(category);
        if (categoryMap == null) {
            return false;
        }
        JSONObject entry = categoryMap.getJSONObject(elementId);
        return entry != null && "inferred".equals(entry.getString("status"));
    }

    private JSONObject findObject(JSONObject definition, String objectId) {
        JSONArray objects = definition.getJSONArray("objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                JSONObject object = objects.getJSONObject(i);
                if (StringUtils.equals(objectId, object.getString("id"))) {
                    return object;
                }
            }
        }
        return null;
    }

    private JSONArray linksOf(JSONObject definition, String objectId) {
        JSONArray result = new JSONArray();
        JSONArray links = definition.getJSONArray("links");
        if (links != null) {
            for (int i = 0; i < links.size(); i++) {
                JSONObject link = links.getJSONObject(i);
                if (StringUtils.equals(objectId, link.getString("from"))
                        || StringUtils.equals(objectId, link.getString("to"))) {
                    result.add(link);
                }
            }
        }
        return result;
    }

    private JSONArray actionsOf(JSONObject definition, String objectId) {
        JSONArray result = new JSONArray();
        for (JSONObject action : visibleActions(definition)) {
            if (StringUtils.equals(objectId, action.getString("target"))) {
                result.add(action);
            }
        }
        return result;
    }

    private JSONObject lifecycleOf(JSONObject definition, String objectId) {
        JSONArray lifecycles = definition.getJSONArray("lifecycles");
        if (lifecycles != null) {
            for (int i = 0; i < lifecycles.size(); i++) {
                JSONObject lifecycle = lifecycles.getJSONObject(i);
                if (StringUtils.equals(objectId, lifecycle.getString("object"))) {
                    return lifecycle;
                }
            }
        }
        return null;
    }
}
