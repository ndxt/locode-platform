package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * 跨工件一致性校验（ONT-M2-105）：生命周期状态字段、状态集合和动作 effects
 * 必须与本体内对象、属性和关系一致。仅做本体内部对账，不重复校验外部工件存在性。
 */
@Component
public class CrossArtifactValidator {

    public static final String CODE_STATE_INVALID = "ONT-SEM-106";
    public static final String CODE_TRANSITION_ACTION_TARGET = "ONT-SEM-107";
    public static final String CODE_POLICY_TARGET_MISMATCH = "ONT-SEM-109";

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        if (definition.containsKey("objects") && definition.get("objects") == null) { return diagnostics; }
        Map<String, JSONObject> objects = mapById(definition.getJSONArray("objects"));
        Map<String, JSONObject> links = definition.containsKey("links") && definition.get("links") == null
                ? null : mapById(definition.getJSONArray("links"));
        Map<String, JSONObject> lifecycles = lifecycleByObject(definition.getJSONArray("lifecycles"));
        validateLifecycles(definition, diagnostics);
        validateActionEffects(definition, objects, links, lifecycles, diagnostics);
        validatePolicyTargets(definition, objects, diagnostics);
        return diagnostics;
    }

    private void validateLifecycles(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray lifecycles = definition.getJSONArray("lifecycles");
        Map<String, JSONObject> actions = mapById(definition.getJSONArray("actions"));
        if (lifecycles == null) {
            return;
        }
        for (int i = 0; i < lifecycles.size(); i++) {
            JSONObject lifecycle = lifecycles.getJSONObject(i);
            String lifecycleId = lifecycle.getString("id");
            String objectId = lifecycle.getString("object");
            JSONArray actionTransitions = lifecycle.getJSONArray("transitions");
            if (actionTransitions != null) {
                for (int j = 0; j < actionTransitions.size(); j++) {
                    JSONObject transition = actionTransitions.getJSONObject(j);
                    JSONObject action = actions.get(transition.getString("action"));
                    // Missing action references are diagnosed by ReferenceValidator.
                    if (action != null && !StringUtils.equals(objectId, action.getString("target"))) {
                        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                                CODE_TRANSITION_ACTION_TARGET,
                                "lifecycles." + lifecycleId + ".transitions[" + j + "].action",
                                "生命周期转换引用的动作目标 " + action.getString("target")
                                        + " 与生命周期对象 " + objectId + " 不一致",
                                "CrossArtifactValidator").addRelated("action", action.getString("id")));
                    }
                }
            }
            Set<String> states = new HashSet<>();
            JSONArray stateArray = lifecycle.getJSONArray("states");
            if (stateArray != null) {
                for (int j = 0; j < stateArray.size(); j++) {
                    if (StringUtils.isNotBlank(stateArray.getString(j))) {
                        states.add(stateArray.getString(j));
                    }
                }
            }
            if (!states.isEmpty()) {
                checkState(diagnostics, states, lifecycleId,
                        lifecycle.getString("initial"), ".initial");
                JSONArray transitions = lifecycle.getJSONArray("transitions");
                if (transitions != null) {
                    for (int j = 0; j < transitions.size(); j++) {
                        JSONObject transition = transitions.getJSONObject(j);
                        checkState(diagnostics, states, lifecycleId,
                                transition.getString("to"), ".transitions[" + j + "].to");
                        JSONArray froms = transition.getJSONArray("from");
                        if (froms != null) {
                            for (int k = 0; k < froms.size(); k++) {
                                checkState(diagnostics, states, lifecycleId,
                                        froms.getString(k),
                                        ".transitions[" + j + "].from[" + k + "]");
                            }
                        }
                    }
                }
            }
        }
    }

    private void validateActionEffects(JSONObject definition, Map<String, JSONObject> objects,
                                       Map<String, JSONObject> links,
                                       Map<String, JSONObject> lifecycles,
                                       List<OntologyDiagnostic> diagnostics) {
        JSONArray actions = definition.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            String actionId = action.getString("id");
            String targetObject = action.getString("target");
            JSONArray effects = action.getJSONArray("effects");
            if (effects == null) {
                continue;
            }
            for (int j = 0; j < effects.size(); j++) {
                JSONObject effect = effects.getJSONObject(j);
                String path = "actions." + actionId + ".effects[" + j + "]";
                switch (StringUtils.defaultString(effect.getString("kind"))) {
                    case "state" -> validateStateEffect(effect, path, actionId, targetObject,
                            lifecycles, diagnostics);
                    case "property" -> validatePropertyEffect(effect, path, targetObject,
                            objects, diagnostics);
                    case "link" -> checkDangling(diagnostics, links, effect.getString("link"),
                            path + ".link", "link");
                    default -> {
                        // event 与扩展 effect 由后续运行时契约处理
                    }
                }
            }
        }
    }

    private void validateStateEffect(JSONObject effect, String path, String actionId,
                                     String targetObject,
                                     Map<String, JSONObject> lifecycles,
                                     List<OntologyDiagnostic> diagnostics) {
        JSONObject lifecycle = lifecycles.get(targetObject);
        if (lifecycle == null) {
            return;
        }
        String effectProperty = effect.getString("property");
        if (StringUtils.isNotBlank(effectProperty)
                && !StringUtils.equals(effectProperty, lifecycle.getString("stateProperty"))) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                    "ONT-SEM-003", path + ".property",
                    "动作 " + actionId + " 的状态 effect 属性 " + effectProperty
                            + " 与生命周期状态属性 " + lifecycle.getString("stateProperty")
                            + " 不一致",
                    "CrossArtifactValidator"));
        }
        String toState = effect.getString("to");
        JSONArray transitions = lifecycle.getJSONArray("transitions");
        if (StringUtils.isBlank(toState) || transitions == null) {
            return;
        }
        for (int i = 0; i < transitions.size(); i++) {
            JSONObject transition = transitions.getJSONObject(i);
            if (StringUtils.equals(actionId, transition.getString("action"))
                    && StringUtils.equals(toState, transition.getString("to"))) {
                return;
            }
        }
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                CODE_STATE_INVALID, path + ".to",
                "动作 " + actionId + " 声明迁移到状态 " + toState
                        + "，但生命周期中没有由该动作触发且目标状态一致的 transition",
                "CrossArtifactValidator"));
    }

    private void validatePropertyEffect(JSONObject effect, String path, String targetObject,
                                        Map<String, JSONObject> objects,
                                        List<OntologyDiagnostic> diagnostics) {
        String propertyRef = effect.getString("property");
        if (StringUtils.isBlank(propertyRef)) {
            return;
        }
        String objectId = targetObject;
        String propertyId = propertyRef;
        int separator = propertyRef.indexOf('.');
        if (separator > 0) {
            objectId = propertyRef.substring(0, separator);
            propertyId = propertyRef.substring(separator + 1);
        }
        JSONObject target = objects.get(objectId);
        if (target != null && target.containsKey("properties") && target.get("properties") == null) { return; }
        if (!propertyIds(target).contains(propertyId)) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    ReferenceValidator.CODE_DANGLING, path + ".property",
                    "动作 effect 引用的属性 " + objectId + "." + propertyId + " 不存在",
                    "CrossArtifactValidator")
                    .addRelated("object", objectId));
        }
    }

    private void validatePolicyTargets(JSONObject definition, Map<String, JSONObject> objects,
                                       List<OntologyDiagnostic> diagnostics) {
        Map<String, JSONObject> policies = mapById(definition.getJSONArray("policies"));
        JSONArray actions = definition.getJSONArray("actions");
        if (actions == null) { return; }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            JSONObject security = action.getJSONObject("security");
            JSONObject policy = security == null ? null : policies.get(security.getString("policy"));
            if (policy != null && StringUtils.isNotBlank(action.getString("target"))
                    && StringUtils.isNotBlank(policy.getString("object"))
                    && !StringUtils.equals(action.getString("target"), policy.getString("object"))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        CODE_POLICY_TARGET_MISMATCH, "actions." + action.getString("id") + ".security.policy",
                        I18nSupport.getMessage("warning.ontology.policy_target",
                                displayReference(objects.get(action.getString("target")), action.getString("target")),
                                displayReference(policy, policy.getString("id")),
                                displayReference(objects.get(policy.getString("object")), policy.getString("object"))),
                        "CrossArtifactValidator").addRelated("policy", policy.getString("id")));
            }
        }
    }

    private String displayReference(JSONObject entry, String id) {
        String displayName = entry == null ? null : entry.getString("displayName");
        return StringUtils.isBlank(displayName) || StringUtils.equals(displayName, id)
                ? id : displayName + " (" + id + ")";
    }

    private void checkState(List<OntologyDiagnostic> diagnostics, Set<String> states,
                            String lifecycleId,
                            String state, String pathSuffix) {
        if (StringUtils.isBlank(state) || states.contains(state)) {
            return;
        }
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                CODE_STATE_INVALID, "lifecycles." + lifecycleId + pathSuffix,
                "生命周期状态 " + state + " 未在 states 中声明",
                "CrossArtifactValidator"));
    }

    private void checkDangling(List<OntologyDiagnostic> diagnostics, Map<String, JSONObject> known,
                               String id, String path, String kind) {
        if (known != null && StringUtils.isNotBlank(id) && !known.containsKey(id)) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    ReferenceValidator.CODE_DANGLING, path,
                    "悬空引用：" + path + " 指向不存在的 " + kind + " " + id,
                    "CrossArtifactValidator"));
        }
    }

    private Map<String, JSONObject> mapById(JSONArray array) {
        Map<String, JSONObject> result = new HashMap<>();
        Set<String> duplicateIds = new HashSet<>();
        if (array == null) {
            return result;
        }
        for (int i = 0; i < array.size(); i++) {
            JSONObject item = array.getJSONObject(i);
            if (StringUtils.isNotBlank(item.getString("id"))) {
                if (result.putIfAbsent(item.getString("id"), item) != null) {
                    duplicateIds.add(item.getString("id"));
                }
            }
        }
        duplicateIds.forEach(result::remove);
        return result;
    }

    private Map<String, JSONObject> lifecycleByObject(JSONArray lifecycles) {
        Map<String, JSONObject> result = new HashMap<>();
        if (lifecycles == null) {
            return result;
        }
        for (int i = 0; i < lifecycles.size(); i++) {
            JSONObject lifecycle = lifecycles.getJSONObject(i);
            if (StringUtils.isNotBlank(lifecycle.getString("object"))) {
                result.put(lifecycle.getString("object"), lifecycle);
            }
        }
        return result;
    }

    private Set<String> propertyIds(JSONObject object) {
        Set<String> result = new HashSet<>();
        JSONArray properties = object == null ? null : object.getJSONArray("properties");
        if (properties == null) {
            return result;
        }
        for (int i = 0; i < properties.size(); i++) {
            String id = properties.getJSONObject(i).getString("id");
            if (StringUtils.isNotBlank(id)) {
                result.add(id);
            }
        }
        return result;
    }
}
