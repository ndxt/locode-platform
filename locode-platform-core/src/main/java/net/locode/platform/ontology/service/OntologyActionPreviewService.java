package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.validation.OntologyActionParameters;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

/** Read-only action preflight. Unsupported runtime checks are blockers, never implicit approval. */
@Service
public class OntologyActionPreviewService {
    @Autowired private OntologyManager manager;
    @Autowired private OntologyAccess access;

    @Transactional(readOnly = true)
    public JSONObject preview(String ontologyId, int expectedVersion, String actionId) {
        return preview(ontologyId, expectedVersion, actionId, null);
    }

    @Transactional(readOnly = true)
    public JSONObject preview(String ontologyId, int expectedVersion, String actionId, JSONObject parameters) {
        OntologyDefine published = manager.getLatestPublished(ontologyId);
        access.requireDefinition(published);
        if (expectedVersion != published.getVersion()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-VER-301 本体版本已变化，请重新读取");
        }
        JSONObject definition = JSONObject.parseObject(published.getDefinitionJson());
        List<String> roles = SecurityMetadata.getUserRolesByTopUnit(published.getTopUnit(), access.currentUser());
        JSONObject action = requirePreviewAction(definition, actionId, Set.copyOf(roles == null ? List.of() : roles));
        JSONObject security = action.getJSONObject("security");
        var diagnostics = OntologyActionParameters.validate(definition, action, parameters);
        // Do not disclose input expressions, hidden property names or claim that preconditions ran.
        return JSONObject.of("kind", "action-definition-preflight", "ontologyId", ontologyId,
                "ontologyVersion", published.getVersion(), "dependencyHash", published.getDependencyHash(),
                "actionId", actionId, "target", action.getString("target"),
                "risk", security.getString("risk"),
                "confirmation", security.getString("confirmation"),
                "executable", false, "sideEffects", false,
                "diagnostics", diagnostics,
                "checks", JSONObject.of("definitionPreviewPermission", "passed",
                        "recordPermission", "not-evaluated", "parameters", diagnostics.isEmpty() ? "passed" : "failed",
                        "preconditions", "not-evaluated", "implementationPermission", "not-evaluated"),
                "blockers", List.of("runtime-object-context-required", "implementation-authorization-required",
                        "confirmation-and-idempotency-required"));
    }

    static JSONObject requirePreviewAction(JSONObject definition, String actionId, Set<String> roles) {
        JSONObject action = find(definition.getJSONArray("actions"), actionId);
        if (action == null || inferred(definition, "actions", actionId)) throw OntologyAccess.denied();
        JSONObject object = find(definition.getJSONArray("objects"), action.getString("target"));
        if (object == null || inferred(definition, "objects", object.getString("id"))) throw OntologyAccess.denied();
        JSONObject security = action.getJSONObject("security");
        if (security == null || StringUtils.isBlank(security.getString("policy"))) throw OntologyAccess.denied();
        requirePolicy(definition, security.getString("policy"), object.getString("id"), roles);
        JSONArray policies = object.getJSONArray("policyRefs");
        if (policies != null) for (Object policy : policies) {
            requirePolicy(definition, String.valueOf(policy), object.getString("id"), roles);
        }
        return action;
    }

    private static void requirePolicy(JSONObject definition, String id, String object, Set<String> roles) {
        JSONObject policy = find(definition.getJSONArray("policies"), id);
        if (policy == null || !object.equals(policy.getString("object"))
                || policy.containsKey("condition") || policy.containsKey("rowFilter")
                || policy.containsKey("propertyRules") || inferred(definition, "policies", id)) throw OntologyAccess.denied();
        JSONArray operations = policy.getJSONArray("operations");
        JSONArray required = policy.getJSONArray("roles");
        if (operations == null || !operations.contains("preview")
                || (required != null && !required.isEmpty() && required.stream().noneMatch(roles::contains)))
            throw OntologyAccess.denied();
    }

    private static boolean inferred(JSONObject definition, String category, String id) {
        JSONObject provenance = definition.getJSONObject("provenance");
        JSONObject entries = provenance == null ? null : provenance.getJSONObject(category);
        JSONObject value = entries == null ? null : entries.getJSONObject(id);
        return value != null && "inferred".equals(value.getString("status"));
    }

    private static JSONObject find(JSONArray items, String id) {
        if (items == null) return null;
        JSONObject found = null;
        for (Object value : items) {
            if (value instanceof JSONObject item && StringUtils.equals(id, item.getString("id"))) {
                if (found != null) throw OntologyAccess.denied();
                found = item;
            }
        }
        return found;
    }
}
