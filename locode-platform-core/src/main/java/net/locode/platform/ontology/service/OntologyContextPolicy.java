package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

/** Definition-only discovery. Unknown policy expressions fail closed, never execute here. */
@Service
public class OntologyContextPolicy {
    @Autowired private OntologyAccess access;

    public JSONObject filter(String definitionJson) {
        JSONObject raw = JSONObject.parseObject(definitionJson);
        JSONObject scope = raw.getJSONObject("scope");
        access.requireScope(raw, access.requireModule(scope.getString("applicationId"), scope.getString("moduleId")),
                scope.getString("moduleId"));
        List<String> roles = SecurityMetadata.getUserRolesByTopUnit(scope.getString("topUnit"), access.currentUser());
        return filterOwned(raw, new HashSet<>(roles == null ? List.of() : roles));
    }

    JSONObject filter(JSONObject raw, Set<String> roles) {
        return filterOwned(JSONObject.parseObject(raw.toJSONString()), roles);
    }

    /** The parsed definition belongs to this request; never share a caller-filtered result. */
    private JSONObject filterOwned(JSONObject definition, Set<String> roles) {
        Map<String, JSONObject> policies = new HashMap<>();
        for (JSONObject policy : array(definition, "policies")) { policies.put(policy.getString("id"), policy); }
        Set<String> visible = new HashSet<>();
        JSONArray objects = new JSONArray();
        for (JSONObject object : array(definition, "objects")) {
            String id = object.getString("id");
            if (inferred(definition, "objects", id) || !allowedObject(object, policies, roles)) { continue; }
            visible.add(id);
            JSONArray properties = new JSONArray();
            for (JSONObject property : array(object, "properties")) {
                String prop = property.getString("id");
                if ("hide".equals(property.getString("sensitive"))
                        || inferred(definition, "properties", id + "." + prop)
                        || !allowedProperty(object, prop, policies, roles)) { continue; }
                properties.add(pick(property, "id", "displayName", "description", "type", "enumRef",
                        "required", "title", "derived", "constraints", "scale", "unit", "sensitive", "source"));
            }
            JSONObject item = pick(object, "id", "displayName", "description", "aliases", "group");
            item.put("properties", properties);
            // A key can name hidden properties; omit it unless every member is visible.
            JSONObject key = object.getJSONObject("key");
            if (key != null && key.getJSONArray("properties") != null) {
                Set<String> names = new HashSet<>();
                properties.forEach(p -> names.add(((JSONObject) p).getString("id")));
                if (names.containsAll(key.getJSONArray("properties"))) {
                    item.put("key", new JSONObject().fluentPut("properties", key.getJSONArray("properties"))
                            .fluentPut("source", key.getJSONObject("source")));
                }
            }
            objects.add(item);
        }
        definition.put("objects", objects);
        JSONArray actions = new JSONArray();
        for (JSONObject action : array(definition, "actions")) {
            JSONObject security = action.getJSONObject("security");
            String policy = security == null ? null : security.getString("policy");
            if (!visible.contains(action.getString("target")) || !action.getBooleanValue("discoverable", true)
                    || inferred(definition, "actions", action.getString("id"))
                    || (policy != null && (!allows(policies.get(policy), roles)
                        || !action.getString("target").equals(policies.get(policy).getString("object"))))) { continue; }
            JSONObject item = pick(action, "id", "displayName", "description", "kind", "target", "group",
                    "implementation");
            if (security != null) { item.put("security", pick(security, "risk", "confirmation")); }
            actions.add(item);
        }
        definition.put("actions", actions);
        JSONArray links = new JSONArray();
        for (JSONObject link : array(definition, "links")) {
            if (visible.contains(link.getString("from")) && visible.contains(link.getString("to"))
                    && !inferred(definition, "links", link.getString("id"))) {
                links.add(pick(link, "id", "displayName", "from", "to", "cardinality", "group", "source"));
            }
        }
        definition.put("links", links);
        // Lifecycle transitions can indirectly name denied actions/properties. Until a
        // separate lifecycle policy exists, provide only visible object-level summaries.
        JSONArray lifecycles = new JSONArray();
        for (JSONObject lifecycle : array(definition, "lifecycles")) {
            if (visible.contains(lifecycle.getString("object"))
                    && !inferred(definition, "lifecycles", lifecycle.getString("id"))) {
                lifecycles.add(pick(lifecycle, "id", "displayName", "object", "source"));
            }
        }
        definition.put("lifecycles", lifecycles);
        return definition;
    }

    private boolean allowedObject(JSONObject object, Map<String, JSONObject> policies, Set<String> roles) {
        JSONArray refs = object.getJSONArray("policyRefs");
        if (refs == null) { return true; }
        for (Object ref : refs) {
            JSONObject policy = policies.get(ref.toString());
            if (!allows(policy, roles) || !object.getString("id").equals(policy.getString("object"))) { return false; }
        }
        return true;
    }

    private boolean allows(JSONObject policy, Set<String> roles) {
        if (policy == null || policy.containsKey("condition") || policy.containsKey("rowFilter")) { return false; }
        JSONArray operations = policy.getJSONArray("operations");
        return operations != null && operations.contains("discover") && hasRole(policy.getJSONArray("roles"), roles);
    }

    private boolean allowedProperty(JSONObject object, String property, Map<String, JSONObject> policies, Set<String> roles) {
        JSONArray refs = object.getJSONArray("policyRefs");
        if (refs == null) { return true; }
        for (Object ref : refs) {
            JSONObject policy = policies.get(ref.toString());
            if (policy == null) { return false; }
            for (JSONObject rule : array(policy, "propertyRules")) {
                if (property.equals(rule.getString("property")) && !hasRole(rule.getJSONArray("roles"), roles)) { return false; }
            }
        }
        return true;
    }

    private boolean hasRole(JSONArray required, Set<String> roles) {
        return required == null || required.isEmpty() || required.stream().anyMatch(roles::contains);
    }

    private boolean inferred(JSONObject definition, String category, String id) {
        JSONObject provenance = definition.getJSONObject("provenance");
        JSONObject entries = provenance == null ? null : provenance.getJSONObject(category);
        JSONObject entry = entries == null ? null : entries.getJSONObject(id);
        return entry != null && "inferred".equals(entry.getString("status"));
    }

    private List<JSONObject> array(JSONObject object, String field) {
        JSONArray values = object.getJSONArray(field);
        if (values == null) { return List.of(); }
        return values.toJavaList(JSONObject.class);
    }

    private JSONObject pick(JSONObject input, String... fields) {
        JSONObject result = new JSONObject();
        for (String field : fields) { if (input.containsKey(field)) { result.put(field, input.get(field)); } }
        return result;
    }
}
