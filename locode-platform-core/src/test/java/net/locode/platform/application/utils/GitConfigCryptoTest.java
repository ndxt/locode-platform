package net.locode.platform.application.utils;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import java.util.Base64;

class GitConfigCryptoTest {
    private final String identity = "0123456789abcdefghijAB";
    private final GitConfigCrypto crypto = new GitConfigCrypto(Base64.getEncoder().encodeToString(new byte[32]));

    @Test
    void randomAuthenticatedEncryptionIsBoundToProject() {
        String first = crypto.encrypt("test-only-token", identity);
        String second = crypto.encrypt("test-only-token", identity);
        Assertions.assertNotEquals(first, second);
        Assertions.assertFalse(first.contains("test-only-token"));
        Assertions.assertEquals("test-only-token", crypto.decrypt(first, identity));
        Assertions.assertThrows(ObjectException.class, () -> crypto.decrypt(first, "AB0123456789abcdefghij"));
        byte[] changed = Base64.getDecoder().decode(first); changed[changed.length - 1] ^= 1;
        Assertions.assertThrows(ObjectException.class, () -> crypto.decrypt(Base64.getEncoder().encodeToString(changed), identity));
    }

    @Test
    void noDefaultKeyOrPlaintextFallback() {
        Assertions.assertThrows(ObjectException.class, () -> new GitConfigCrypto("").encrypt("test-only-token", identity));
        Assertions.assertThrows(ObjectException.class, () -> new GitConfigCrypto("not-base64").encrypt("test-only-token", identity));
        Assertions.assertThrows(ObjectException.class, () -> new GitConfigCrypto("AA==").encrypt("test-only-token", identity));
        Assertions.assertThrows(ObjectException.class, () -> crypto.decrypt("plain-token", identity));
        Assertions.assertThrows(ObjectException.class, () -> crypto.encrypt("\r\n", identity));
    }
}
