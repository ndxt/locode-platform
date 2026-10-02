package net.locode.platform.application.utils;

import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

/** 专用运行密钥保护项目Token，没有默认密钥或明文读取回退。 */
@Component
public class GitConfigCrypto {
    public static final String ENCRYPTION_VERSION = "AES_GCM_V1";
    private static final int IV_BYTES = 12;
    private static final SecureRandom RANDOM = new SecureRandom();
    private final String configuredKey;

    public GitConfigCrypto(@Value("${locode.git.credentials-key:${LOCODE_GIT_CREDENTIALS_KEY:}}") String configuredKey) {
        this.configuredKey = configuredKey;
    }

    public String encrypt(String token, String projectIdentity) {
        if (StringUtils.isBlank(token) || token.length() > 4096 || GitConfigValidator.containsControl(token))
            throw GitConfigValidator.error("invalid_token");
        byte[] key = key();
        try {
            byte[] iv = new byte[IV_BYTES]; RANDOM.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
            cipher.updateAAD(aad(projectIdentity));
            byte[] encrypted = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            byte[] payload = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, payload, 0, iv.length);
            System.arraycopy(encrypted, 0, payload, iv.length, encrypted.length);
            return Base64.getEncoder().encodeToString(payload);
        } catch (GeneralSecurityException exception) { throw GitConfigValidator.error("credential_unavailable"); }
        finally { Arrays.fill(key, (byte) 0); }
    }

    public String decrypt(String ciphertext, String projectIdentity) {
        byte[] key = key();
        try {
            byte[] payload = Base64.getDecoder().decode(ciphertext);
            if (payload.length < IV_BYTES + 16) throw GitConfigValidator.error("credential_unavailable");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, payload, 0, IV_BYTES));
            cipher.updateAAD(aad(projectIdentity));
            return new String(cipher.doFinal(payload, IV_BYTES, payload.length - IV_BYTES), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException exception) {
            throw GitConfigValidator.error("credential_unavailable");
        } finally { Arrays.fill(key, (byte) 0); }
    }

    private byte[] key() {
        if (StringUtils.isBlank(configuredKey)) throw GitConfigValidator.error("key_required");
        try {
            byte[] key = Base64.getDecoder().decode(configuredKey);
            if (key.length != 32) { Arrays.fill(key, (byte) 0); throw GitConfigValidator.error("key_invalid"); }
            return key;
        } catch (IllegalArgumentException exception) { throw GitConfigValidator.error("key_invalid"); }
    }
    private byte[] aad(String projectIdentity) {
        if (projectIdentity == null || !projectIdentity.matches("[A-Za-z0-9_-]{22}"))
            throw GitConfigValidator.error("identity_required");
        return (ENCRYPTION_VERSION + ":" + projectIdentity).getBytes(StandardCharsets.UTF_8);
    }
}
