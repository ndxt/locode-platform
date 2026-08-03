package net.locode.platform.system.utils;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 验证 {@link UsbKeySignatureUtils} 的签名校验逻辑：用真实生成的 RSA 密钥对，
 * 模拟"UKey 私钥签名 → 服务端公钥验签"的全过程。纯 JDK 加密，不依赖 Redis/DB。
 */
class UsbKeySignatureUtilsTest {

    private static KeyPair generateRsaKeyPair() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        return generator.generateKeyPair();
    }

    /** 把公钥编码为 Base64 的 X.509 SubjectPublicKeyInfo（与绑定存储格式一致） */
    private static String publicKeyBase64(KeyPair keyPair) {
        return Base64.getEncoder().encodeToString(keyPair.getPublic().getEncoded());
    }

    /** 用私钥对 nonce 签名，返回 Base64（模拟 UKey 客户端） */
    private static String sign(KeyPair keyPair, String algorithm, byte[] data) throws Exception {
        Signature signer = Signature.getInstance(algorithm);
        signer.initSign(keyPair.getPrivate());
        signer.update(data);
        return Base64.getEncoder().encodeToString(signer.sign());
    }

    @Test
    void verify_acceptsCorrectRsaSignature() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        String nonce = "server-issued-challenge-nonce";
        byte[] data = nonce.getBytes(StandardCharsets.UTF_8);
        String signature = sign(keyPair, "SHA256withRSA", data);

        assertTrue(UsbKeySignatureUtils.verify("SHA256withRSA", publicKeyBase64(keyPair), data, signature));
    }

    @Test
    void verify_rejectsTamperedData() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        String signature = sign(keyPair, "SHA256withRSA",
                "original-nonce".getBytes(StandardCharsets.UTF_8));

        // 服务端用篡改后的 nonce 校验，应失败
        assertFalse(UsbKeySignatureUtils.verify("SHA256withRSA", publicKeyBase64(keyPair),
                "tampered-nonce".getBytes(StandardCharsets.UTF_8), signature));
    }

    @Test
    void verify_rejectsWrongPublicKey() throws Exception {
        KeyPair signingKey = generateRsaKeyPair();
        KeyPair otherKey = generateRsaKeyPair();
        byte[] data = "nonce".getBytes(StandardCharsets.UTF_8);
        String signature = sign(signingKey, "SHA256withRSA", data);

        // 用另一把不匹配的公钥校验，应失败
        assertFalse(UsbKeySignatureUtils.verify("SHA256withRSA", publicKeyBase64(otherKey), data, signature));
    }

    @Test
    void verify_rejectsBlankInputs() {
        byte[] data = "nonce".getBytes(StandardCharsets.UTF_8);
        assertFalse(UsbKeySignatureUtils.verify("SHA256withRSA", "", data, "sig"));
        assertFalse(UsbKeySignatureUtils.verify("SHA256withRSA", "key", null, "sig"));
        assertFalse(UsbKeySignatureUtils.verify("SHA256withRSA", "key", data, ""));
        assertFalse(UsbKeySignatureUtils.verify("", "key", data, "sig"));
    }
}
