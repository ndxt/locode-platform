package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;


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
        Assertions.assertTrue(diagnostics.isEmpty());
        Assertions.assertFalse(model.getJSONArray("actions").getJSONObject(0).containsKey("implementation"));
    }

    @Test
    void unboundQueryEffectsNeedReviewAndExplicitMalformedBindingIsStillInvalid() {
        JSONObject model = model();
        JSONObject action = model.getJSONArray("actions").getJSONObject(0);
        action.put("effects", JSONArray.parseArray("[{\"kind\":\"state\",\"to\":\"approved\"}]"));
        Assertions.assertTrue(new ImplementationValidator().validate(model).stream()
                .anyMatch(d -> "ONT-IMPL-403".equals(d.getCode()) && "warning".equals(d.getSeverity())));
        action.remove("effects");
        action.put("implementation", JSONObject.of("kind", "dde-api"));
        Assertions.assertFalse(OntologyJsonSchema.validate(model).isEmpty());
        action.put("implementation", "not-a-binding");
        Assertions.assertFalse(OntologyJsonSchema.validate(model).isEmpty());
    }
}
