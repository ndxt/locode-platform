package net.locode.platform.system.utils;

import com.centit.support.common.ObjectException;
import com.centit.support.security.SecurityOptUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.Base64;

/** 租户密钥使用框架 AES-CBC 密文保存。平台密钥留在应用配置或环境变量，不经过本类入库。明文不写入响应。 */
@Component
public class LlmServiceConfigCrypto {
    public static final String ENCRYPTION_VERSION = "CENTIT_AES_CBC_V1";
    static final String CIPHERTEXT_PREFIX = "aescbc:";
    /** 明文上限。AES-CBC 的 aescbc:Base64 密文需放进 VARCHAR(400)。 */
    public static final int MAX_PLAINTEXT_LENGTH = 200;
    public static final int MAX_CIPHERTEXT_LENGTH = 400;

    public String encrypt(String apiKey) {
        if (!validKey(apiKey)) {
            throw LlmServiceConfigRules.invalid("error.611.llm_api_key_invalid");
        }
        try {
            String ciphertext = SecurityOptUtils.encodeSecurityString(apiKey, "aescbc");
            if (ciphertext == null || ciphertext.length() > MAX_CIPHERTEXT_LENGTH) {
                throw LlmServiceConfigRules.invalid("error.611.llm_api_key_invalid");
            }
            validateCiphertext(ciphertext);
            if (!apiKey.equals(SecurityOptUtils.decodeSecurityString(ciphertext))) {
                throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
            }
            return ciphertext;
        } catch (RuntimeException exception) {
            if (exception instanceof ObjectException objectException) {
                throw objectException;
            }
            throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
        }
    }

    public String decrypt(String ciphertext) {
        try {
            validateCiphertext(ciphertext);
            String apiKey = SecurityOptUtils.decodeSecurityString(ciphertext);
            if (!validKey(apiKey)) {
                throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
            }
            return apiKey;
        } catch (RuntimeException exception) {
            if (exception instanceof ObjectException objectException) {
                throw objectException;
            }
            throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
        }
    }

    public boolean isCiphertext(String ciphertext) {
        try {
            validateCiphertext(ciphertext);
            return true;
        } catch (RuntimeException exception) {
            return false;
        }
    }

    private void validateCiphertext(String ciphertext) {
        if (ciphertext == null || ciphertext.length() > MAX_CIPHERTEXT_LENGTH
                || !ciphertext.startsWith(CIPHERTEXT_PREFIX)) {
            throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
        }
        String encoded = ciphertext.substring(CIPHERTEXT_PREFIX.length());
        byte[] payload = Base64.getDecoder().decode(encoded);
        if (payload.length == 0 || payload.length % 16 != 0
                || !Base64.getEncoder().encodeToString(payload).equals(encoded)) {
            throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
        }
    }

    private boolean validKey(String apiKey) {
        if (StringUtils.isBlank(apiKey) || apiKey.length() > MAX_PLAINTEXT_LENGTH) {
            return false;
        }
        for (int i = 0; i < apiKey.length(); i++) {
            if (Character.isISOControl(apiKey.charAt(i))) {
                return false;
            }
        }
        return true;
    }
}
