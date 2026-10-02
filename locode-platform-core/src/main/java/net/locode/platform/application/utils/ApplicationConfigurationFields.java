package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.Map;
import java.util.Set;

/** 应用运行配置的字段归属和十进制修订号合同。 */
public final class ApplicationConfigurationFields {
    public static final int MAX_RUNTIME_BYTES = 8 * 1024 * 1024;
    private static final Set<String> BOOLEAN_FIELDS = Set.of("powerLimit", "heartbeat", "i18n", "useCss", "useJs", "useRoute", "publicApiDoc");
    private static final Set<String> TEXT_FIELDS = Set.of("loginPage", "cssCode", "jsCode", "routeCode");
    public static final Set<String> RUNTIME_FIELDS = Set.of("logLevel", "loginPage", "powerLimit", "heartbeat",
            "i18n", "useCss", "cssCode", "useJs", "jsCode", "useRoute", "routeCode", "publicApiDoc");
    public static final Set<String> GIT_FIELDS = Set.of("configVersion", "enabled", "repositoryUrl", "authType",
            "developmentBranch", "releaseBranch", "tagPrefix", "authorName", "authorEmail",
            "encryptionVersion", "tokenCiphertext");
    public static final Set<String> LEGACY_GIT_FIELDS = Set.of("gitType", "gitUrl", "gitToken", "localBranch", "remoteBranch");
    private static final Set<String> FORBIDDEN_RUNTIME_FIELDS = Set.of("gitConfig", "gitType", "gitUrl", "gitToken",
            "localBranch", "remoteBranch", "repositoryUrl", "authType", "developmentBranch", "releaseBranch",
            "tagPrefix", "encryptionVersion", "tokenCiphertext");

    private ApplicationConfigurationFields() { }

    public static Long parseRevision(JSONObject input, String field) {
        Object value = input.get(field);
        if (!(value instanceof String text) || !text.matches("0|[1-9][0-9]*")) {
            throw invalid("error.application_config.revision_invalid", field);
        }
        try {
            return Long.parseLong(text);
        } catch (NumberFormatException error) {
            throw invalid("error.application_config.revision_invalid", field);
        }
    }

    public static long nextRevision(Long value) {
        if (value == null || value < 0 || value == Long.MAX_VALUE) {
            throw invalid("error.application_config.revision_exhausted");
        }
        return value + 1;
    }

    public static void assertRuntimeOwnership(JSONObject value) {
        if (value == null) return;
        checkOwnership(value);
        if (value.toJSONString().getBytes(StandardCharsets.UTF_8).length > MAX_RUNTIME_BYTES) {
            throw invalid("error.application_config.runtime_too_large");
        }
    }

    /** 仅验证此次提交的已知设置字段；不改变已存扩展及一次性迁移的原始类型。 */
    public static void validateRuntimePatch(JSONObject value) {
        assertRuntimeOwnership(value);
        if (value == null) return;
        for (String field : BOOLEAN_FIELDS) {
            if (value.get(field) != null && !(value.get(field) instanceof Boolean)) throw invalid("error.application_config.runtime_type", field);
        }
        for (String field : TEXT_FIELDS) {
            if (value.get(field) != null && !(value.get(field) instanceof String)) throw invalid("error.application_config.runtime_type", field);
        }
        if (value.get("logLevel") != null && (!(value.get("logLevel") instanceof String level)
                || !Set.of("0", "1", "3", "7").contains(level))) throw invalid("error.application_config.runtime_type", "logLevel");
    }

    private static void checkOwnership(Object value) {
        if (value instanceof Map<?, ?> map) {
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (FORBIDDEN_RUNTIME_FIELDS.contains(String.valueOf(entry.getKey()))) {
                    throw invalid("error.application_config.runtime_git_field", entry.getKey());
                }
                checkOwnership(entry.getValue());
            }
        } else if (value instanceof Collection<?> items) {
            for (Object item : items) checkOwnership(item);
        }
    }

    /** patch仅覆盖显式字段，嵌套im及未知扩展原样保留。 */
    public static JSONObject merge(JSONObject original, JSONObject patch) {
        JSONObject result = original == null ? new JSONObject() : JSON.parseObject(original.toJSONString());
        if (patch == null) return result;
        for (String key : patch.keySet()) {
            Object value = patch.get(key);
            if (value instanceof JSONObject object && result.get(key) instanceof JSONObject existing) {
                result.put(key, merge(existing, object));
            } else {
                result.put(key, value);
            }
        }
        return result;
    }

    private static ObjectException invalid(String key, Object... arguments) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(key, arguments));
    }
}
