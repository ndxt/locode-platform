package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.ontology.validation.DefinitionSchemaValidator;
import net.locode.platform.ontology.validation.OntologyJsonSchema;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class OntologyCloseoutTest {
    private JSONObject minimal() throws Exception {
        return JSONObject.parseObject(Files.readString(Path.of("../locode-platform-core/src/test/resources/ontology/fixtures/ontology-minimal.json")));
    }

    @Test void canonicalFixturesValidate() throws Exception {
        assertTrue(OntologyJsonSchema.validate(minimal()).isEmpty());
        JSONObject typical = JSONObject.parseObject(Files.readString(Path.of("../locode-platform-core/src/test/resources/ontology/fixtures/ontology-typical.json")));
        assertTrue(OntologyJsonSchema.validate(typical).isEmpty(), () -> OntologyJsonSchema.validate(typical).toString());
    }

    @Test void invalidStructureAlwaysProducesDiagnostics() throws Exception {
        for (String field : List.of("state", "baseVersion")) {
            JSONObject doc = minimal();
            doc.getJSONObject("version").remove(field);
            assertFalse(new DefinitionSchemaValidator().validate(doc).isEmpty());
        }
        JSONObject doc = minimal();
        doc.getJSONObject("version").put("number", -1);
        assertFalse(OntologyJsonSchema.validate(doc).isEmpty());
        doc = minimal();
        doc.put("objects", new JSONArray().fluentAdd(null));
        assertFalse(new DefinitionSchemaValidator().validate(doc).isEmpty());
        doc = minimal();
        doc.put("objects", "wrong-type");
        assertFalse(new DefinitionSchemaValidator().validate(doc).isEmpty());
    }

    @Test void identitySeparatesEveryScopeDimension() {
        String id = OntologyIdentity.storageId("t", "a", "m", "orders");
        assertEquals(64, id.length());
        assertNotEquals(id, OntologyIdentity.storageId("t2", "a", "m", "orders"));
        assertNotEquals(id, OntologyIdentity.storageId("t", "a2", "m", "orders"));
        assertNotEquals(id, OntologyIdentity.storageId("t", "a", "m2", "orders"));
        assertEquals(id, OntologyIdentity.storageId("t", "a", "m", "orders"));
    }

    @Test void unknownFieldsFailWhileNamespacedExtensionsRemainValid() throws Exception {
        JSONObject doc = minimal();
        doc.put("unregistered", true);
        assertFalse(OntologyJsonSchema.validate(doc).isEmpty());
        doc.remove("unregistered"); doc.put("x-note", "supported extension");
        assertTrue(OntologyJsonSchema.validate(doc).isEmpty());
    }

}
