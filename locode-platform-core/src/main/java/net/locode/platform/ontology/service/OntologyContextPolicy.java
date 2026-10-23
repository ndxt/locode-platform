package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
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
        JSONObject scope = OntologyDocumentValues.object(raw, "scope");
        if (scope == null) { throw OntologyAccess.denied(); }
        access.requireScope(raw, access.requireModule(OntologyDocumentValues.text(scope, "applicationId"), OntologyDocumentValues.text(scope, "moduleId")),
                OntologyDocumentValues.text(scope, "moduleId"));
        List<String> roles = SecurityMetadata.getUserRolesByTopUnit(OntologyDocumentValues.text(scope, "topUnit"), access.currentUser());
        return filterOwned(raw, new HashSet<>(roles == null ? List.of() : roles));
    }

    JSONObject filter(JSONObject raw, Set<String> roles) {
        return filterOwned(JSONObject.parseObject(raw.toJSONString()), roles);
    }

    /** The parsed definition belongs to this request; never share a caller-filtered result. */
    private JSONObject filterOwned(JSONObject definition, Set<String> roles) {
        Map<String, JSONObject> policies = new HashMap<>();
        Set<String> ambiguousPolicies = new HashSet<>();
        for (JSONObject policy : array(definition, "policies")) {
            String id = OntologyDocumentValues.text(policy, "id");
            if (id == null || id.isBlank()) { continue; }
            if (policies.putIfAbsent(id, policy) != null) { ambiguousPolicies.add(id); }
        }
        ambiguousPolicies.forEach(policies::remove);
        Set<String> visible = new HashSet<>();
        JSONArray objects = new JSONArray();
        for (JSONObject object : array(definition, "objects")) {
            String id = OntologyDocumentValues.text(object, "id");
            if (id == null || id.isBlank() || inferred(definition, "objects", id) || !allowedObject(object, policies, roles)) { continue; }
            visible.add(id);
            JSONArray properties = new JSONArray();
            for (JSONObject property : array(object, "properties")) {
                String prop = OntologyDocumentValues.text(property, "id");
                if (prop == null || prop.isBlank() || "hide".equals(OntologyDocumentValues.text(property, "sensitive"))
                        || inferred(definition, "properties", id + "." + prop)
                        || !allowedProperty(object, prop, policies, roles)) { continue; }
                properties.add(pick(property, "id", "displayName", "description", "type", "enumRef",
                        "required", "title", "derived", "constraints", "scale", "unit", "sensitive", "source"));
            }
            JSONObject item = pick(object, "id", "displayName", "description", "aliases", "group");
            item.put("properties", properties);
            // A key can name hidden properties; omit it unless every member is visible.
            JSONObject key = OntologyDocumentValues.object(object, "key");
            if (key != null && OntologyDocumentValues.array(key, "properties") != null) {
                Set<String> names = new HashSet<>();
                properties.forEach(p -> names.add(((JSONObject) p).getString("id")));
                if (names.containsAll(OntologyDocumentValues.array(key, "properties"))) {
                    item.put("key", new JSONObject().fluentPut("properties", OntologyDocumentValues.array(key, "properties"))
                            .fluentPut("source", OntologyDocumentValues.object(key, "source")));
                }
            }
            objects.add(item);
        }
        definition.put("objects", objects);
        JSONArray actions = new JSONArray();
        for (JSONObject action : array(definition, "actions")) {
            JSONObject security = OntologyDocumentValues.object(action, "security");
            String policy = security == null ? null : OntologyDocumentValues.text(security, "policy");
            if (OntologyDocumentValues.text(action, "id") == null
                    || (action.containsKey("security") && security == null)
                    || (security != null && security.containsKey("policy") && policy == null)
                    || !visible.contains(OntologyDocumentValues.text(action, "target")) || (action.containsKey("discoverable") && !Boolean.TRUE.equals(action.get("discoverable")))
                    || inferred(definition, "actions", OntologyDocumentValues.text(action, "id"))
                    || (policy != null && (!allows(policies.get(policy), roles)
                        || !OntologyDocumentValues.text(action, "target").equals(OntologyDocumentValues.text(policies.get(policy), "object"))))) { continue; }
            JSONObject item = pick(action, "id", "displayName", "description", "kind", "target", "group",
                    "implementation");
            if (security != null) { item.put("security", pick(security, "risk", "confirmation")); }
            actions.add(item);
        }
        definition.put("actions", actions);
        JSONArray links = new JSONArray();
        for (JSONObject link : array(definition, "links")) {
            if (visible.contains(OntologyDocumentValues.text(link, "from")) && visible.contains(OntologyDocumentValues.text(link, "to"))
                    && !inferred(definition, "links", OntologyDocumentValues.text(link, "id"))) {
                links.add(pick(link, "id", "displayName", "from", "to", "cardinality", "group", "source"));
            }
        }
        definition.put("links", links);
        // Lifecycle transitions can indirectly name denied actions/properties. Until a
        // separate lifecycle policy exists, provide only visible object-level summaries.
        JSONArray lifecycles = new JSONArray();
        for (JSONObject lifecycle : array(definition, "lifecycles")) {
            if (visible.contains(OntologyDocumentValues.text(lifecycle, "object"))
                    && !inferred(definition, "lifecycles", OntologyDocumentValues.text(lifecycle, "id"))) {
                lifecycles.add(pick(lifecycle, "id", "displayName", "object", "source"));
            }
        }
        definition.put("lifecycles", lifecycles);
        return definition;
    }

    private boolean allowedObject(JSONObject object, Map<String, JSONObject> policies, Set<String> roles) {
        JSONArray refs = OntologyDocumentValues.array(object, "policyRefs");
        if (refs == null) { return !object.containsKey("policyRefs"); }
        for (Object ref : refs) {
            if (!(ref instanceof String policyId)) { return false; }
            JSONObject policy = policies.get(policyId);
            if (!allows(policy, roles) || !OntologyDocumentValues.text(object, "id").equals(OntologyDocumentValues.text(policy, "object"))) { return false; }
        }
        return true;
    }

    private boolean allows(JSONObject policy, Set<String> roles) {
        if (policy == null || policy.containsKey("condition") || policy.containsKey("rowFilter")) { return false; }
        JSONArray operations = OntologyDocumentValues.array(policy, "operations");
        return operations != null && operations.contains("discover") && hasRole(policy, "roles", roles);
    }

    private boolean allowedProperty(JSONObject object, String property, Map<String, JSONObject> policies, Set<String> roles) {
        JSONArray refs = OntologyDocumentValues.array(object, "policyRefs");
        if (refs == null) { return !object.containsKey("policyRefs"); }
        for (Object ref : refs) {
            if (!(ref instanceof String policyId)) { return false; }
            JSONObject policy = policies.get(policyId);
            if (policy == null) { return false; }
            if (policy.containsKey("propertyRules") && OntologyDocumentValues.array(policy, "propertyRules") == null) { return false; }
            JSONArray rules = OntologyDocumentValues.array(policy, "propertyRules");
            if (rules != null && rules.stream().anyMatch(rule -> !(rule instanceof JSONObject))) { return false; }
            for (JSONObject rule : array(policy, "propertyRules")) {
                if (property.equals(OntologyDocumentValues.text(rule, "property")) && !hasRole(rule, "roles", roles)) { return false; }
            }
        }
        return true;
    }

    private boolean hasRole(JSONObject owner, String field, Set<String> roles) {
        JSONArray required = OntologyDocumentValues.array(owner, field);
        if (required == null) { return !owner.containsKey(field); }
        return required.stream().allMatch(String.class::isInstance)
                && (required.isEmpty() || required.stream().anyMatch(roles::contains));
    }

    private boolean inferred(JSONObject definition, String category, String id) {
        JSONObject provenance = OntologyDocumentValues.object(definition, "provenance");
        JSONObject entries = provenance == null ? null : OntologyDocumentValues.object(provenance, category);
        JSONObject entry = entries == null ? null : OntologyDocumentValues.object(entries, id);
        return entry != null && "inferred".equals(OntologyDocumentValues.text(entry, "status"));
    }

    private List<JSONObject> array(JSONObject object, String field) {
        JSONArray values = OntologyDocumentValues.array(object, field);
        if (values == null) { return List.of(); }
        return values.stream().filter(JSONObject.class::isInstance).map(JSONObject.class::cast).toList();
    }

    private JSONObject pick(JSONObject input, String... fields) {
        JSONObject result = new JSONObject();
        for (String field : fields) { if (input.containsKey(field)) { result.put(field, input.get(field)); } }
        return result;
    }
}
