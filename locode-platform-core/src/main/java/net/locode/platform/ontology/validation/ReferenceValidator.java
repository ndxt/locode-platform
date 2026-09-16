package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 引用校验器（ONT-M2-101）：本体内悬空引用（ONT-REF-202）与
 * 引用 inferred 元素（ONT-REF-203，提示级；发布检查升为 error）。
 */
@Component
public class ReferenceValidator {

    public static final String CODE_DANGLING = "ONT-REF-202";
    public static final String CODE_INFERRED_REF = "ONT-REF-203";

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        Set<String> objectIds = collectIds(definition.getJSONArray("objects"));
        Set<String> actionIds = collectIds(definition.getJSONArray("actions"));
        Set<String> valueTypeIds = collectIds(definition.getJSONArray("valueTypes"));
        Set<String> functionIds = collectIds(definition.getJSONArray("functions"));
        Set<String> policyIds = collectIds(definition.getJSONArray("policies"));
        Set<String> groupIds = collectIds(definition.getJSONArray("groups"));
        Set<String> inferredIds = collectInferredIds(definition);
        validateLinks(definition, diagnostics, objectIds, groupIds);
        validateObjects(definition, diagnostics, valueTypeIds, functionIds, policyIds, groupIds);
        validatePolicies(definition, diagnostics, objectIds);
        validateLifecycles(definition, diagnostics, objectIds, actionIds);
        validateProjections(definition, diagnostics, objectIds, actionIds);
        validateActions(definition, diagnostics, objectIds, policyIds, functionIds, groupIds,
                inferredIds);
        return diagnostics;
    }

    private void validateLinks(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                               Set<String> objectIds, Set<String> groupIds) {
        JSONArray links = definition.getJSONArray("links");
        if (links == null) {
            return;
        }
        for (int i = 0; i < links.size(); i++) {
            JSONObject link = links.getJSONObject(i);
            String linkId = link.getString("id");
            checkRef(diagnostics, objectIds, link.getString("from"),
                    "links." + linkId + ".from", "object");
            checkRef(diagnostics, objectIds, link.getString("to"),
                    "links." + linkId + ".to", "object");
            checkGroupRef(diagnostics, groupIds, link.getString("group"),
                    "links." + linkId + ".group");
        }
    }

    private void validateObjects(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                                 Set<String> valueTypeIds, Set<String> functionIds,
                                 Set<String> policyIds, Set<String> groupIds) {
        JSONArray objects = definition.getJSONArray("objects");
        if (objects == null) {
            return;
        }
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            String objectId = object.getString("id");
            checkGroupRef(diagnostics, groupIds, object.getString("group"),
                    "objects." + objectId + ".group");
            JSONObject key = object.getJSONObject("key");
            JSONArray keyProps = key == null ? null : key.getJSONArray("properties");
            Set<String> propIds = collectIds(object.getJSONArray("properties"));
            if (keyProps != null) {
                for (int j = 0; j < keyProps.size(); j++) {
                    checkRef(diagnostics, propIds, keyProps.getString(j),
                            "objects." + objectId + ".key.properties[" + j + "]", "property");
                }
            }
            JSONArray properties = object.getJSONArray("properties");
            if (properties != null) {
                for (int j = 0; j < properties.size(); j++) {
                    JSONObject property = properties.getJSONObject(j);
                    String path = "objects." + objectId + ".properties." + property.getString("id");
                    checkRef(diagnostics, valueTypeIds, property.getString("enumRef"),
                            path + ".enumRef", "valueType");
                    JSONObject computed = property.getJSONObject("computed");
                    if (computed != null) {
                        checkRef(diagnostics, functionIds, computed.getString("functionRef"),
                                path + ".computed.functionRef", "function");
                    }
                }
            }
            JSONArray policyRefs = object.getJSONArray("policyRefs");
            if (policyRefs != null) {
                for (int j = 0; j < policyRefs.size(); j++) {
                    checkRef(diagnostics, policyIds, policyRefs.getString(j),
                            "objects." + objectId + ".policyRefs[" + j + "]", "policy");
                }
            }
        }
    }

    private void validatePolicies(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                                  Set<String> objectIds) {
        JSONArray policies = definition.getJSONArray("policies");
        if (policies == null) {
            return;
        }
        for (int i = 0; i < policies.size(); i++) {
            JSONObject policy = policies.getJSONObject(i);
            checkRef(diagnostics, objectIds, policy.getString("object"),
                    "policies[" + i + "].object", "object");
        }
    }

    private void validateLifecycles(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                                    Set<String> objectIds, Set<String> actionIds) {
        JSONArray lifecycles = definition.getJSONArray("lifecycles");
        if (lifecycles == null) {
            return;
        }
        for (int i = 0; i < lifecycles.size(); i++) {
            JSONObject lifecycle = lifecycles.getJSONObject(i);
            String lifecycleId = lifecycle.getString("id");
            String objectId = lifecycle.getString("object");
            checkRef(diagnostics, objectIds, objectId,
                    "lifecycles." + lifecycleId + ".object", "object");
            JSONObject object = findById(definition.getJSONArray("objects"), objectId);
            if (object != null) {
                Set<String> propIds = collectIds(object.getJSONArray("properties"));
                checkRef(diagnostics, propIds, lifecycle.getString("stateProperty"),
                        "lifecycles." + lifecycleId + ".stateProperty", "property");
            }
            JSONArray transitions = lifecycle.getJSONArray("transitions");
            if (transitions != null) {
                for (int j = 0; j < transitions.size(); j++) {
                    JSONObject transition = transitions.getJSONObject(j);
                    checkRef(diagnostics, actionIds, transition.getString("action"),
                            "lifecycles." + lifecycleId + ".transitions."
                                    + transition.getString("id") + ".action", "action");
                }
            }
        }
    }

    private void validateActions(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                                 Set<String> objectIds, Set<String> policyIds,
                                 Set<String> functionIds, Set<String> groupIds,
                                 Set<String> inferredIds) {
        JSONArray actions = definition.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            String actionId = action.getString("id");
            checkRef(diagnostics, objectIds, action.getString("target"),
                    "actions." + actionId + ".target", "object");
            JSONObject security = action.getJSONObject("security");
            if (security != null) {
                checkRef(diagnostics, policyIds, security.getString("policy"),
                        "actions." + actionId + ".security.policy", "policy");
            }
            JSONObject implementation = action.getJSONObject("implementation");
            if (implementation != null) {
                checkRef(diagnostics, functionIds, implementation.getString("functionRef"),
                        "actions." + actionId + ".implementation.functionRef", "function");
            }
            checkGroupRef(diagnostics, groupIds, action.getString("group"),
                    "actions." + actionId + ".group");
            // 引用 inferred 目标对象（提示级）
            String target = action.getString("target");
            if (StringUtils.isNotBlank(target) && inferredIds.contains("objects." + target)) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        CODE_INFERRED_REF, "actions." + actionId + ".target",
                        "actions." + actionId + ".target 引用了 inferred 状态的元素 " + target,
                        "ReferenceValidator"));
            }
        }
    }

    private void validateProjections(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                                     Set<String> objectIds, Set<String> actionIds) {
        JSONArray projections = definition.getJSONArray("projections");
        if (projections == null) {
            return;
        }
        Set<String> lifecycleIds = collectIds(definition.getJSONArray("lifecycles"));
        for (int i = 0; i < projections.size(); i++) {
            JSONObject projection = projections.getJSONObject(i);
            String path = "projections[" + i + "]";
            checkRef(diagnostics, objectIds, projection.getString("object"),
                    path + ".object", "object");
            checkRef(diagnostics, actionIds, projection.getString("action"),
                    path + ".action", "action");
            JSONArray actions = projection.getJSONArray("actions");
            if (actions != null) {
                for (int j = 0; j < actions.size(); j++) {
                    checkRef(diagnostics, actionIds, actions.getString(j),
                            path + ".actions[" + j + "]", "action");
                }
            }
            checkRef(diagnostics, lifecycleIds, projection.getString("lifecycle"),
                    path + ".lifecycle", "lifecycle");
        }
    }

    private void checkRef(List<OntologyDiagnostic> diagnostics, Set<String> knownIds,
                          String refId, String path, String targetKind) {
        if (StringUtils.isBlank(refId) || knownIds.contains(refId)) {
            return;
        }
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                CODE_DANGLING, path,
                "悬空引用：" + path + " 指向不存在的 " + targetKind + " " + refId,
                "ReferenceValidator")
                .addSuggestion("删除悬空引用字段", "remove-dangling-ref", null));
    }

    private void checkGroupRef(List<OntologyDiagnostic> diagnostics, Set<String> groupIds,
                               String groupId, String path) {
        checkRef(diagnostics, groupIds, groupId, path, "group");
    }

    private Set<String> collectIds(JSONArray array) {
        Set<String> ids = new HashSet<>();
        if (array != null) {
            for (int i = 0; i < array.size(); i++) {
                String id = array.getJSONObject(i).getString("id");
                if (StringUtils.isNotBlank(id)) {
                    ids.add(id);
                }
            }
        }
        return ids;
    }

    private JSONObject findById(JSONArray array, String id) {
        if (array == null || StringUtils.isBlank(id)) {
            return null;
        }
        for (int i = 0; i < array.size(); i++) {
            JSONObject item = array.getJSONObject(i);
            if (StringUtils.equals(id, item.getString("id"))) {
                return item;
            }
        }
        return null;
    }

    private Set<String> collectInferredIds(JSONObject definition) {
        Set<String> inferred = new HashSet<>();
        JSONObject provenance = definition.getJSONObject("provenance");
        if (provenance == null) {
            return inferred;
        }
        for (String category : new String[]{"objects", "links", "actions", "lifecycles"}) {
            JSONObject categoryMap = provenance.getJSONObject(category);
            if (categoryMap == null) {
                continue;
            }
            for (String elementId : categoryMap.keySet()) {
                JSONObject entry = categoryMap.getJSONObject(elementId);
                if (entry != null && "inferred".equals(entry.getString("status"))) {
                    inferred.add(category + "." + elementId);
                }
            }
        }
        return inferred;
    }
}
