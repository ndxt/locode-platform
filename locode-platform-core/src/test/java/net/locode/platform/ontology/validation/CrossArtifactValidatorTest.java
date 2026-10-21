package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;

class CrossArtifactValidatorTest {

    private JSONObject stateModel(String objectId, String actionId, String targetState) {
        return JSONObject.of(
                "objects", JSONArray.of(JSONObject.of("id", objectId,
                        "properties", JSONArray.of(JSONObject.of("id", "status")))),
                "lifecycles", JSONArray.of(JSONObject.of("id", "lifecycle", "object", objectId,
                        "stateProperty", "status", "initial", "pending",
                        "states", JSONArray.of("pending", "approved", "rejected", "completed"),
                        "transitions", JSONArray.of(JSONObject.of("id", "transition", "from", JSONArray.of("pending"),
                                "to", targetState, "action", actionId)))),
                "actions", JSONArray.of(JSONObject.of("id", actionId, "target", objectId,
                        "effects", JSONArray.of(JSONObject.of("kind", "state", "property", "status", "to", targetState)))));
    }

    @Test
    void rejectsAnEffectBorrowingAnotherActionsDestinationState() {
        JSONObject definition = stateModel("request", "approve", "approved");
        definition.getJSONArray("actions").add(JSONObject.of("id", "reject", "target", "request",
                "effects", JSONArray.of(JSONObject.of("kind", "state", "property", "status", "to", "approved"))));
        List<OntologyDiagnostic> diagnostics = new CrossArtifactValidator().validate(definition);
        Assertions.assertTrue(diagnostics.stream().anyMatch(d ->
                CrossArtifactValidator.CODE_STATE_INVALID.equals(d.getCode())
                        && "actions.reject.effects[0].to".equals(d.getPath())));
        Assertions.assertFalse(diagnostics.stream().anyMatch(d -> d.getPath().startsWith("actions.approve")));
    }

    @Test
    void warnsWhenTransitionActionTargetsAnotherObject() {
        JSONObject definition = stateModel("request", "approve", "approved");
        definition.getJSONArray("objects").add(JSONObject.of("id", "other", "properties", new JSONArray()));
        definition.getJSONArray("actions").getJSONObject(0).put("target", "other");
        Assertions.assertTrue(new CrossArtifactValidator().validate(definition).stream().anyMatch(d ->
                CrossArtifactValidator.CODE_TRANSITION_ACTION_TARGET.equals(d.getCode())
                        && OntologyDiagnostic.SEVERITY_WARNING.equals(d.getSeverity())
                        && "lifecycles.lifecycle.transitions[0].action".equals(d.getPath())));
    }

    @Test
    void acceptsMatchingApprovalAndNonApprovalModels() {
        for (JSONObject definition : List.of(stateModel("request", "approve", "approved"),
                stateModel("request", "reject", "rejected"), stateModel("workItem", "finish", "completed"))) {
            Assertions.assertTrue(new CrossArtifactValidator().validate(definition).isEmpty());
        }
    }

    @Test
    void sameActionCanHaveMultipleExplicitOutcomes() {
        JSONObject definition = stateModel("request", "review", "approved");
        definition.getJSONArray("lifecycles").getJSONObject(0).getJSONArray("transitions").add(
                JSONObject.of("id", "reject", "from", JSONArray.of("pending"), "to", "rejected", "action", "review"));
        definition.getJSONArray("actions").getJSONObject(0).getJSONArray("effects").add(
                JSONObject.of("kind", "state", "property", "status", "to", "rejected"));
        Assertions.assertTrue(new CrossArtifactValidator().validate(definition).isEmpty());
    }

    @Test
    void detectsUnknownEffectPropertyWithoutRepeatingStatePropertyReference() {
        JSONObject definition = new JSONObject()
                .fluentPut("objects", new JSONArray().fluentAdd(new JSONObject()
                        .fluentPut("id", "order")
                        .fluentPut("properties", new JSONArray().fluentAdd(
                                new JSONObject().fluentPut("id", "status")))))
                .fluentPut("lifecycles", new JSONArray().fluentAdd(new JSONObject()
                        .fluentPut("id", "order.lifecycle")
                        .fluentPut("object", "order")
                        .fluentPut("stateProperty", "missingStatus")
                        .fluentPut("states", new JSONArray().fluentAdd("draft"))
                        .fluentPut("transitions", new JSONArray())))
                .fluentPut("actions", new JSONArray().fluentAdd(new JSONObject()
                        .fluentPut("id", "order.update")
                        .fluentPut("target", "order")
                        .fluentPut("effects", new JSONArray().fluentAdd(new JSONObject()
                                .fluentPut("kind", "property")
                                .fluentPut("property", "missing")))));

        List<OntologyDiagnostic> diagnostics = new CrossArtifactValidator().validate(definition);

        Assertions.assertFalse(diagnostics.stream().anyMatch(d -> d.getPath().contains("stateProperty")));
        assertTrue(new ReferenceValidator().validate(definition).stream().anyMatch(d ->
                ReferenceValidator.CODE_DANGLING.equals(d.getCode()) && d.getPath().contains("stateProperty")));
        assertTrue(diagnostics.stream().anyMatch(d ->
                ReferenceValidator.CODE_DANGLING.equals(d.getCode())
                        && d.getPath().contains("effects[0].property")));
    }
}
