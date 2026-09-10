package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;

class CrossArtifactValidatorTest {

    @Test
    void detectsDanglingStatePropertyAndUnknownEffectProperty() {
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

        assertTrue(diagnostics.stream().anyMatch(d ->
                ReferenceValidator.CODE_DANGLING.equals(d.getCode())
                        && d.getPath().contains("stateProperty")));
        assertTrue(diagnostics.stream().anyMatch(d ->
                ReferenceValidator.CODE_DANGLING.equals(d.getCode())
                        && d.getPath().contains("effects[0].property")));
    }
}
