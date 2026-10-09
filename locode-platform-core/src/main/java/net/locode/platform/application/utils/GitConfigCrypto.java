package net.locode.platform.application.utils;

import com.centit.support.security.SecurityOptUtils;

import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.Base64;

/** 使用框架的 AES-CBC 凭据格式，严格拒绝明文或其他算法的读取回退。 */
@Component
public class GitConfigCrypto {
    public static final String ENCRYPTION_VERSION = "CENTIT_AES_CBC_V1";
    private static final String CIPHERTEXT_PREFIX = "aescbc:";

    public String encrypt(String token) {
        if (!validToken(token)) throw GitConfigValidator.error("invalid_token");
        try {
            String ciphertext = SecurityOptUtils.encodeSecurityString(token, "aescbc");
            validateCiphertext(ciphertext);
            if (!token.equals(SecurityOptUtils.decodeSecurityString(ciphertext)))
                throw GitConfigValidator.error("credential_unavailable");
            return ciphertext;
        } catch (RuntimeException exception) {
            throw GitConfigValidator.error("credential_unavailable");
        }
    }

    public String decrypt(String ciphertext) {
        try {
            validateCiphertext(ciphertext);
            String token = SecurityOptUtils.decodeSecurityString(ciphertext);
            if (!validToken(token)) throw GitConfigValidator.error("credential_unavailable");
            return token;
        } catch (RuntimeException exception) {
            throw GitConfigValidator.error("credential_unavailable");
        }
    }

    private void validateCiphertext(String ciphertext) {
        if (ciphertext == null || !ciphertext.startsWith(CIPHERTEXT_PREFIX))
            throw GitConfigValidator.error("credential_unavailable");
        String encoded = ciphertext.substring(CIPHERTEXT_PREFIX.length());
        byte[] payload = Base64.getDecoder().decode(encoded);
        if (payload.length == 0 || payload.length % 16 != 0
                || !Base64.getEncoder().encodeToString(payload).equals(encoded))
            throw GitConfigValidator.error("credential_unavailable");
    }

    private boolean validToken(String token) {
        return StringUtils.isNotBlank(token) && token.length() <= 4096
                && !GitConfigValidator.containsControl(token);
    }
}
