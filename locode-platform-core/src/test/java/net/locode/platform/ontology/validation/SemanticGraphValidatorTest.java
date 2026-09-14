package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;

class SemanticGraphValidatorTest {

    @Test
    void reportsLifecycleDeadEndAndCycleAsInfo() {
        JSONObject definition = new JSONObject();
        JSONObject lifecycle = new JSONObject()
                .fluentPut("id", "order.lifecycle")
                .fluentPut("initial", "draft")
                .fluentPut("states", new JSONArray().fluentAdd("draft")
                        .fluentAdd("submitted").fluentAdd("approved"))
                .fluentPut("transitions", new JSONArray()
                        .fluentAdd(transition("submit", "draft", "submitted"))
                        .fluentAdd(transition("approve", "submitted", "approved"))
                        .fluentAdd(transition("withdraw", "submitted", "draft")));
        definition.put("lifecycles", new JSONArray().fluentAdd(lifecycle));

        List<OntologyDiagnostic> diagnostics = new SemanticGraphValidator().validate(definition);

        assertTrue(diagnostics.stream().anyMatch(d ->
                SemanticGraphValidator.CODE_LIFECYCLE_DEAD_END.equals(d.getCode())
                        && OntologyDiagnostic.SEVERITY_INFO.equals(d.getSeverity())));
        assertTrue(diagnostics.stream().anyMatch(d ->
                SemanticGraphValidator.CODE_LIFECYCLE_CYCLE.equals(d.getCode())
                        && OntologyDiagnostic.SEVERITY_INFO.equals(d.getSeverity())));
    }

    private JSONObject transition(String id, String from, String to) {
        return new JSONObject()
                .fluentPut("id", id)
                .fluentPut("from", new JSONArray().fluentAdd(from))
                .fluentPut("to", to);
    }
}
