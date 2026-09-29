package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.utils.OntologyPublication;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

class OntologyPublicationTest {
    private JSONObject definition() {
        return JSONObject.parseObject("""
                {"ontologyId":"request","scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "objects":[{"id":"request"}]}
                """);
    }

    @Test
    void warningsRequireExplicitConfirmationBeforePublishing() {
        JSONObject definition = definition();
        List<OntologyDiagnostic> warnings = List.of(new OntologyDiagnostic("warning", "W", "objects", "review", "test"));
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                () -> OntologyPublication.enforce(definition, new ArrayList<>(warnings), false, "u"));
        Assertions.assertTrue(rejected.getMessage().startsWith("ONT-PUB-602"));
        Assertions.assertNull(definition.get("x-publish-review"));

        OntologyPublication.enforce(definition, new ArrayList<>(warnings), true, "u");
        JSONObject review = definition.getJSONObject("x-publish-review");
        Assertions.assertEquals("u", review.getString("user"));
        Assertions.assertEquals(List.of("W:objects:review"), review.getJSONArray("warnings").toJavaList(String.class));
    }

    @Test
    void inferredElementsBlockPublicationEvenWhenConfirmed() {
        JSONObject definition = definition().fluentPut("provenance", JSONObject.parseObject(
                "{\"objects\":{\"request\":{\"status\":\"inferred\"}}}"));
        ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> OntologyPublication.enforce(definition, new ArrayList<>(), true, "u"));
        Assertions.assertTrue(error.getMessage().startsWith("ONT-PUB-601"));
        Assertions.assertNull(definition.get("x-publish-review"));
    }

    @Test
    void errorDiagnosticsBlockPublication() {
        JSONObject definition = definition();
        List<OntologyDiagnostic> diagnostics = List.of(
                new OntologyDiagnostic("error", "E", "objects", "broken", "test"));
        Assertions.assertThrows(ObjectException.class,
                () -> OntologyPublication.enforce(definition, new ArrayList<>(diagnostics), true, "u"));
        Assertions.assertNull(definition.get("x-publish-review"));
    }

    @Test
    void cleanDefinitionPublishesWithoutConfirmationFlag() {
        JSONObject definition = definition();
        OntologyPublication.enforce(definition, new ArrayList<>(), false, "u");
        Assertions.assertNull(definition.get("x-publish-review"));
    }
}
