package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.utils.OntologyPublication;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;

class OntologyUnboundActionTest {
    private JSONObject model() {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"design","displayName":"设计",
                 "scope":{"topUnit":"t","applicationId":"a"},"version":{"number":1,"baseVersion":0,"state":"draft"},
                 "objects":[{"id":"order","displayName":"订单","key":{"properties":["id"]},
                 "properties":[{"id":"id","displayName":"主键","type":"string"}]}],
                 "actions":[{"id":"lookup","displayName":"查询","kind":"query","target":"order",
                 "security":{"risk":"read"}}]}
                """);
    }

    @Test
    void designAndModelPublicationCanPrecedeImplementation() {
        JSONObject model = model();
        Assertions.assertTrue(OntologyJsonSchema.validate(model).isEmpty());
        var diagnostics = new ImplementationValidator().validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        Assertions.assertEquals("warning", diagnostics.get(0).getSeverity());
        Assertions.assertEquals("ONT-IMPL-407", diagnostics.get(0).getCode());
        Assertions.assertThrows(ObjectException.class, () -> OntologyPublication.enforce(model,
                new ArrayList<>(diagnostics), false, "designer"));
        Assertions.assertDoesNotThrow(() -> OntologyPublication.enforce(model,
                new ArrayList<>(diagnostics), true, "designer"));
        Assertions.assertFalse(model.getJSONArray("actions").getJSONObject(0).containsKey("implementation"));
    }

    @Test
    void unboundQueryCannotDeclareWritesAndExplicitMalformedBindingIsStillInvalid() {
        JSONObject model = model();
        JSONObject action = model.getJSONArray("actions").getJSONObject(0);
        action.put("effects", JSONArray.parseArray("[{\"kind\":\"state\",\"to\":\"approved\"}]"));
        Assertions.assertTrue(new ImplementationValidator().validate(model).stream()
                .anyMatch(d -> "ONT-IMPL-403".equals(d.getCode()) && "error".equals(d.getSeverity())));
        action.remove("effects");
        action.put("implementation", JSONObject.of("kind", "dde-api"));
        Assertions.assertTrue(new ImplementationValidator().validate(model).stream()
                .anyMatch(d -> "error".equals(d.getSeverity())));
        action.put("implementation", "not-a-binding");
        Assertions.assertFalse(OntologyJsonSchema.validate(model).isEmpty());
    }
}
