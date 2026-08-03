package net.locode.platform.system.utils;

import org.apache.commons.lang3.StringUtils;

import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * USBKey 签名校验工具：用绑定的公钥校验客户端对挑战码（nonce）的签名。
 * 仅依赖 JDK 自带的 java.security，支持 RSA / ECDSA 系列算法。
 * 国密 SM2 需 BouncyCastle Provider，当前未接入，作为后续增强。
 */
public final class UsbKeySignatureUtils {

    private UsbKeySignatureUtils() {
    }

    /**
     * 校验签名。
     *
     * @param signatureAlgorithm 签名算法，如 SHA256withRSA、SHA256withECDSA
     * @param publicKeyBase64    Base64 编码的 X.509 SubjectPublicKeyInfo
     * @param data               原文（挑战码的字节）
     * @param signatureBase64    Base64 编码的签名
     * @return 校验通过返回 true；任一参数为空或校验失败返回 false
     */
    public static boolean verify(String signatureAlgorithm, String publicKeyBase64,
                                 byte[] data, String signatureBase64) {
        if (StringUtils.isBlank(signatureAlgorithm) || StringUtils.isBlank(publicKeyBase64)
                || data == null || data.length == 0 || StringUtils.isBlank(signatureBase64)) {
            return false;
        }
        try {
            String keyType = inferKeyType(signatureAlgorithm);
            byte[] keyBytes = Base64.getDecoder().decode(publicKeyBase64);
            X509EncodedKeySpec keySpec = new X509EncodedKeySpec(keyBytes);
            PublicKey publicKey = KeyFactory.getInstance(keyType).generatePublic(keySpec);

            Signature verifier = Signature.getInstance(signatureAlgorithm);
            verifier.initVerify(publicKey);
            verifier.update(data);
            return verifier.verify(Base64.getDecoder().decode(signatureBase64));
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 由签名算法推导密钥类型（KeyFactory 算法名）。
     */
    private static String inferKeyType(String signatureAlgorithm) {
        String lower = signatureAlgorithm.toLowerCase();
        if (lower.contains("ecdsa")) {
            return "EC";
        }
        return "RSA";
    }
}
