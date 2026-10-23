package net.locode.platform.ontology;

import net.locode.platform.ontology.utils.OntologyIdentity;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class OntologyCloseoutTest {
    @Test
    void identitySeparatesEveryScopeDimension() {
        String id = OntologyIdentity.storageId("t", "a", "m", "orders");
        Assertions.assertEquals(64, id.length());
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t2", "a", "m", "orders"));
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t", "a2", "m", "orders"));
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t", "a", "m2", "orders"));
        Assertions.assertEquals(id, OntologyIdentity.storageId("t", "a", "m", "orders"));
    }
}
