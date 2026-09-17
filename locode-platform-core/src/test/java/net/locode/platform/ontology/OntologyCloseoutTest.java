package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.ontology.utils.OntologyPublication;
import net.locode.platform.ontology.validation.DefinitionSchemaValidator;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import net.locode.platform.ontology.validation.OntologyJsonSchema;
import net.locode.platform.ontology.validation.PolicyValidator;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class OntologyCloseoutTest {
    private JSONObject minimal() throws Exception {
        return JSONObject.parseObject(Files.readString(Path.of("../document/model-design/fixtures/ontology-minimal.json")));
    }

    @Test void canonicalFixturesValidate() throws Exception {
        assertTrue(OntologyJsonSchema.validate(minimal()).isEmpty());
        JSONObject typical = JSONObject.parseObject(Files.readString(Path.of("../document/model-design/fixtures/ontology-typical.json")));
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

    @Test void inferredNeverPublishesEvenWithNoOtherErrors() throws Exception {
        JSONObject doc = minimal();
        doc.put("provenance", new JSONObject().fluentPut("objects", new JSONObject()
                .fluentPut("order", new JSONObject().fluentPut("status", "inferred"))));
        assertThrows(ObjectException.class, () -> OntologyPublication.enforce(doc, new ArrayList<>(), null, "u"));
    }

    @Test void confirmationBindsContentWarningsAndUser() throws Exception {
        JSONObject doc = minimal();
        List<OntologyDiagnostic> warnings = new ArrayList<>(List.of(new OntologyDiagnostic("warning", "W", "objects", "review", "test")));
        ObjectException challenge = assertThrows(ObjectException.class, () -> OntologyPublication.enforce(doc, warnings, null, "u"));
        String token = ((JSONObject) challenge.getObjectData()).getString("confirmationToken");
        assertThrows(ObjectException.class, () -> OntologyPublication.enforce(doc, warnings, token, "other"));
        JSONObject changed = JSONObject.parseObject(doc.toJSONString());
        changed.put("displayName", "changed");
        assertThrows(ObjectException.class, () -> OntologyPublication.enforce(changed, warnings, token, "u"));
        OntologyPublication.enforce(doc, warnings, token, "u");
        assertEquals("u", doc.getJSONObject("x-publish-review").getString("user"));
    }

    @Test void noConfirmationIsAnErrorForWriteActions() {
        JSONObject doc = new JSONObject().fluentPut("actions", new JSONArray().fluentAdd(new JSONObject()
                .fluentPut("id", "approve").fluentPut("security", new JSONObject()
                        .fluentPut("risk", "approval").fluentPut("confirmation", "none")
                        .fluentPut("policy", "approver"))
                .fluentPut("audit", new JSONObject().fluentPut("required", true))));
        assertTrue(new PolicyValidator().validate(doc).stream()
                .anyMatch(d -> "ONT-POL-031".equals(d.getCode()) && "error".equals(d.getSeverity())));
    }
}
