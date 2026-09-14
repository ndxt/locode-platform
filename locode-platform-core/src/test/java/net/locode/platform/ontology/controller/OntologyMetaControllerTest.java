package net.locode.platform.ontology.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.validation.OntologyJsonSchema;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class OntologyMetaControllerTest {

    @Test
    void exposesTheExactCanonicalSchemaAndResolvableFragments() {
        OntologyMetaController controller = new OntologyMetaController();

        JSONObject first = controller.schema();
        Assertions.assertEquals("locode.business-ontology/v1",
                first.getJSONObject("properties").getJSONObject("$schema").getString("const"));
        first.put("title", "mutated by caller");
        Assertions.assertNotEquals("mutated by caller", controller.schema().getString("title"));

        assertFragment(controller.objectTypes(), "objects", "objectType");
        assertFragment(controller.actions(), "actions", "actionType");
        assertFragment(controller.functions(), "functions", "functionDef");
        assertFragment(controller.policies(), "policies", "policy");
        Assertions.assertTrue(OntologyJsonSchema.validate(minimal()).isEmpty());
    }

    private void assertFragment(JSONObject fragment, String rootProperty, String definition) {
        Assertions.assertEquals(rootProperty, fragment.getString("rootProperty"));
        Assertions.assertEquals(definition, fragment.getString("definitionName"));
        Assertions.assertNotNull(fragment.getJSONObject("rootSchema"));
        Assertions.assertNotNull(fragment.getJSONObject("definition"));
        Assertions.assertNotNull(fragment.getJSONObject("definitions").getJSONObject("semanticId"));
    }

    private JSONObject minimal() {
        return JSONObject.parseObject("""
                {
                  "$schema":"locode.business-ontology/v1",
                  "ontologyId":"metaContract",
                  "displayName":"元数据契约",
                  "scope":{"topUnit":"tenant","applicationId":"app"},
                  "version":{"number":1,"state":"draft","baseVersion":0},
                  "objects":[{
                    "id":"request","displayName":"申请",
                    "key":{"properties":["id"]},
                    "properties":[{"id":"id","displayName":"编号","type":"string"}]
                  }]
                }
                """);
    }
}
