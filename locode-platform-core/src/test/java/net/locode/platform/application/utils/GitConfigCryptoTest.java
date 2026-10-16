package net.locode.platform.application.utils;

import com.centit.support.common.ObjectException;
import com.centit.support.security.SecurityOptUtils;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.Base64;

class GitConfigCryptoTest {
    private final GitConfigCrypto crypto = new GitConfigCrypto();

    @Test
    void frameworkCbcRoundTripRequiresNoConfiguredKeyAndUsesItsExactFormat() {
        String first = crypto.encrypt("test-only-token");
        String second = new GitConfigCrypto().encrypt("test-only-token");
        Assertions.assertEquals(first, second);
        Assertions.assertEquals(SecurityOptUtils.encodeSecurityString("test-only-token", "aescbc"), first);
        Assertions.assertTrue(first.startsWith("aescbc:"));
        Assertions.assertFalse(first.contains("test-only-token"));
        Assertions.assertEquals("test-only-token", new GitConfigCrypto().decrypt(first));
    }

    @Test
    void rejectsPlaintextOtherPrefixesAndMalformedCiphertextBeforeFrameworkFallback() {
        String ciphertext = crypto.encrypt("test-only-token");
        for (String invalid : new String[]{"plain-token", "unknown:plain-token", "cipher:plain-token",
                "encode:dGVzdA==", "AES_GCM_V1:" + ciphertext.substring(7), " aescbc:" + ciphertext.substring(7),
                "aescbc:", "aescbc:null", "aescbc:AA==", ciphertext + "\n", ciphertext.substring(0, ciphertext.length() - 2)})
            Assertions.assertThrows(ObjectException.class, () -> crypto.decrypt(invalid));
        Assertions.assertThrows(ObjectException.class, () -> crypto.decrypt(null));
    }

    @Test
    void rejectsInvalidPaddingInsteadOfUsingADecryptionFailureAsToken() {
        String ciphertext = crypto.encrypt("a".repeat(32));
        byte[] changed = Base64.getDecoder().decode(ciphertext.substring(7));
        changed[changed.length - 17] ^= 1;
        Assertions.assertThrows(ObjectException.class,
                () -> crypto.decrypt("aescbc:" + Base64.getEncoder().encodeToString(changed)));
    }

    @Test
    void validatesTokensBeforeEncryptionAndAfterDecryption() {
        for (String invalid : new String[]{"", "  ", "\r\n", "token\u007f", "a".repeat(4097)}) {
            Assertions.assertThrows(ObjectException.class, () -> crypto.encrypt(invalid));
            String ciphertext = SecurityOptUtils.encodeSecurityString(invalid, "aescbc");
            Assertions.assertThrows(ObjectException.class, () -> crypto.decrypt(ciphertext));
        }
        Assertions.assertThrows(ObjectException.class, () -> crypto.encrypt(null));
        Assertions.assertEquals(" token ", crypto.decrypt(crypto.encrypt(" token ")));
        Assertions.assertEquals("a".repeat(4096), crypto.decrypt(crypto.encrypt("a".repeat(4096))));
    }
}
