package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 语义图校验器（ONT-M2-102）：重复定义（ONT-SEM-001，含同义词命中）、
 * 缺少稳定业务键（ONT-SEM-023）、纸上建模预警（ONT-SEM-102）、
 * inferred 未确认（ONT-SEM-103，提示级；发布检查升为 error）。
 */
@Component
public class SemanticGraphValidator {

    public static final String CODE_DUPLICATE = "ONT-SEM-001";
    public static final String CODE_MISSING_KEY = "ONT-SEM-023";
    public static final String CODE_UNREFERENCED = "ONT-SEM-102";
    public static final String CODE_INFERRED_UNCONFIRMED = "ONT-SEM-103";

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        checkDuplicateIds(definition, diagnostics);
        checkObjectKeys(definition, diagnostics);
        checkUnreferenced(definition, diagnostics);
        checkInferredUnconfirmed(definition, diagnostics);
        return diagnostics;
    }

    /**
     * 重复定义：同一数组内 id 重复；对象显示名/别名跨对象命中（同一中文名或别名重叠）
     */
    private void checkDuplicateIds(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        for (String field : new String[]{
                "groups", "objects", "valueTypes", "links", "functions", "lifecycles", "actions", "policies"}) {
            JSONArray array = definition.getJSONArray(field);
            if (array == null) {
                continue;
            }
            Map<String, Integer> seen = new HashMap<>();
            for (int i = 0; i < array.size(); i++) {
                String id = array.getJSONObject(i).getString("id");
                if (StringUtils.isBlank(id)) {
                    continue;
                }
                Integer first = seen.putIfAbsent(id, i);
                if (first != null) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                            CODE_DUPLICATE, field + "[" + i + "].id",
                            "重复定义：" + field + " 中 id " + id + " 与第 " + first + " 项重复",
                            "SemanticGraphValidator"));
                }
            }
        }
        // 同义词命中：两个对象的显示名相同或别名互相包含对方的显示名
        JSONArray objects = definition.getJSONArray("objects");
        if (objects == null) {
            return;
        }
        Map<String, String> nameToObjectId = new HashMap<>();
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            String objectId = object.getString("id");
            Set<String> names = new HashSet<>();
            if (StringUtils.isNotBlank(object.getString("displayName"))) {
                names.add(object.getString("displayName"));
            }
            JSONArray aliases = object.getJSONArray("aliases");
            if (aliases != null) {
                for (int j = 0; j < aliases.size(); j++) {
                    if (StringUtils.isNotBlank(aliases.getString(j))) {
                        names.add(aliases.getString(j));
                    }
                }
            }
            for (String name : names) {
                String existing = nameToObjectId.putIfAbsent(name, objectId);
                if (existing != null && !existing.equals(objectId)) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                            CODE_DUPLICATE, "objects." + objectId,
                            "重复定义：" + objectId + " 与 " + existing
                                    + " 命中同一名称/别名「" + name + "」，可能指向同一业务对象",
                            "SemanticGraphValidator"));
                }
            }
        }
    }

    /**
     * 对象必须声明业务键（PolarDB 编译检查同口径：id 属性存在）
     */
    private void checkObjectKeys(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray objects = definition.getJSONArray("objects");
        if (objects == null) {
            return;
        }
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            JSONObject key = object.getJSONObject("key");
            JSONArray keyProps = key == null ? null : key.getJSONArray("properties");
            if (keyProps == null || keyProps.isEmpty()) {
                String objectId = object.getString("id");
                OntologyDiagnostic diagnostic = new OntologyDiagnostic(
                        OntologyDiagnostic.SEVERITY_ERROR, CODE_MISSING_KEY,
                        "objects." + objectId,
                        "缺少稳定业务键（对象必须声明 id 属性）", "SemanticGraphValidator");
                JSONObject keySource = key == null ? null : key.getJSONObject("source");
                if (keySource != null && StringUtils.isNotBlank(keySource.getString("tableId"))) {
                    diagnostic.addRelated("table", keySource.getString("tableId"));
                    diagnostic.addSuggestion("以来源表主键列作为业务键", "add-key-property",
                            new JSONObject().fluentPut("object", objectId));
                }
                diagnostics.add(diagnostic);
            }
        }
    }

    /**
     * 纸上建模预警：对象未被任何动作/生命周期/投影引用；关系未被任何投影或动作效果引用
     */
    private void checkUnreferenced(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        Set<String> usedObjects = new HashSet<>();
        JSONArray actions = definition.getJSONArray("actions");
        if (actions != null) {
            for (int i = 0; i < actions.size(); i++) {
                String target = actions.getJSONObject(i).getString("target");
                if (StringUtils.isNotBlank(target)) {
                    usedObjects.add(target);
                }
            }
        }
        JSONArray lifecycles = definition.getJSONArray("lifecycles");
        if (lifecycles != null) {
            for (int i = 0; i < lifecycles.size(); i++) {
                String object = lifecycles.getJSONObject(i).getString("object");
                if (StringUtils.isNotBlank(object)) {
                    usedObjects.add(object);
                }
            }
        }
        JSONArray projections = definition.getJSONArray("projections");
        if (projections != null) {
            for (int i = 0; i < projections.size(); i++) {
                String object = projections.getJSONObject(i).getString("object");
                if (StringUtils.isNotBlank(object)) {
                    usedObjects.add(object);
                }
            }
        }
        JSONArray objects = definition.getJSONArray("objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                String objectId = objects.getJSONObject(i).getString("id");
                if (!usedObjects.contains(objectId)) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            CODE_UNREFERENCED, "objects." + objectId,
                            "objects." + objectId + " 未被任何动作或投影引用（纸上建模预警）",
                            "SemanticGraphValidator"));
                }
            }
        }
    }

    /**
     * inferred 元素未确认（提示级；发布门禁在 OntologyManager 发布检查中升为 error）
     */
    private void checkInferredUnconfirmed(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONObject provenance = definition.getJSONObject("provenance");
        if (provenance == null) {
            return;
        }
        for (String category : new String[]{"objects", "properties", "links", "actions", "lifecycles"}) {
            JSONObject categoryMap = provenance.getJSONObject(category);
            if (categoryMap == null) {
                continue;
            }
            for (String elementId : categoryMap.keySet()) {
                JSONObject entry = categoryMap.getJSONObject(elementId);
                if (entry != null && "inferred".equals(entry.getString("status"))) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            CODE_INFERRED_UNCONFIRMED, category + "." + elementId,
                            category + "." + elementId + " 为推断（inferred）状态，未经用户确认",
                            "SemanticGraphValidator")
                            .addSuggestion("确认该元素", "mark-reviewed", null));
                }
            }
        }
    }
}
