package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class OntologyNumericSchemaTest {
    @Test
    void validatesNumericScaleWithoutInventingDefaultPrecision() {
        JSONObject definition = JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"oil","displayName":"油料",
                 "scope":{"topUnit":"test","applicationId":"test"},
                 "version":{"number":1,"state":"draft","baseVersion":0},
                 "objects":[{"id":"line","displayName":"明细","key":{"properties":["quantity"]},
                 "properties":[{"id":"quantity","displayName":"数量","type":"number","scale":2,"unit":"升"}]}]}
                """);
        JSONObject quantity = definition.getJSONArray("objects").getJSONObject(0)
                .getJSONArray("properties").getJSONObject(0);
        Assertions.assertTrue(OntologyJsonSchema.validate(definition).isEmpty());
        quantity.remove("scale");
        Assertions.assertTrue(OntologyJsonSchema.validate(definition).isEmpty());
        quantity.put("type", "integer");
        quantity.put("scale", 0);
        Assertions.assertTrue(OntologyJsonSchema.validate(definition).isEmpty());
        quantity.put("scale", 2);
        Assertions.assertFalse(OntologyJsonSchema.validate(definition).isEmpty());
        quantity.put("type", "string");
        Assertions.assertFalse(OntologyJsonSchema.validate(definition).isEmpty());
        quantity.put("type", "number");
        for (Number scale : new Number[]{-1, 19, 1.5}) {
            quantity.put("scale", scale);
            Assertions.assertFalse(OntologyJsonSchema.validate(definition).isEmpty());
        }
    }
}
