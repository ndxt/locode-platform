package net.locode.platform.ontology;

import net.locode.platform.ontology.utils.OntologyIdentity;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.ByteBuffer;
import java.util.Base64;
import java.util.UUID;

class OntologyCloseoutTest {
    @Test
    void identityIsUrlSafeEncodedNameUuid() {
        String id = OntologyIdentity.storageId("t", "a", "m", "orders");
        Assertions.assertEquals(22, id.length());
        Assertions.assertTrue(id.matches("[A-Za-z0-9_-]{22}"));
        byte[] bytes = Base64.getUrlDecoder().decode(id);
        Assertions.assertEquals(16, bytes.length);
        ByteBuffer buffer = ByteBuffer.wrap(bytes);
        UUID uuid = new UUID(buffer.getLong(), buffer.getLong());
        Assertions.assertEquals(3, uuid.version());
        Assertions.assertEquals(2, uuid.variant());
    }

    @Test
    void identitySeparatesEveryScopeDimension() {
        String id = OntologyIdentity.storageId("t", "a", "m", "orders");
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t2", "a", "m", "orders"));
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t", "a2", "m", "orders"));
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t", "a", "m2", "orders"));
        Assertions.assertNotEquals(id, OntologyIdentity.storageId("t", "a", "m", "invoices"));
        Assertions.assertEquals(id, OntologyIdentity.storageId("t", "a", "m", "orders"));
    }
}
