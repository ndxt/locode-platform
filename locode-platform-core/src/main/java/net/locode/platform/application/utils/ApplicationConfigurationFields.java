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
    private static final Set<String> BOOLEAN_FIELDS = Set.of("powerLimit", "heartbeat", "useCss", "useJs", "useRoute", "publicApiDoc");
    private static final Set<String> TEXT_FIELDS = Set.of("pageCode", "cssCode", "jsCode", "routeCode");
    public static final Set<String> PAGE_REF_FIELDS = Set.of("loginPage", "frameworkPage");
    private static final Map<String, Set<String>> BUILTIN_PAGE_IDS = Map.of(
            "loginPage", Set.of("login-default"),
            "frameworkPage", Set.of("framework-default", "framework-assistant"));
    public static final Set<String> RUNTIME_FIELDS = Set.of("logLevel", "loginPage", "frameworkPage", "pageCode", "powerLimit", "heartbeat",
            "i18n", "useCss", "cssCode", "useJs", "jsCode", "useRoute", "routeCode", "publicApiDoc");
    public static final Set<String> GIT_FIELDS = Set.of("configVersion", "enabled", "repositoryUrl", "authType",
            "developmentBranch", "releaseBranch", "tagPrefix", "authorName", "authorEmail",
            "encryptionVersion", "tokenCiphertext");
    private static final Set<String> FORBIDDEN_RUNTIME_FIELDS = Set.of("gitConfig",
            "repositoryUrl", "authType", "developmentBranch", "releaseBranch",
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
        for (String field : PAGE_REF_FIELDS) {
            if (value.containsKey(field)) validatePageRef(value.get(field), field);
        }
        if (value.get("logLevel") != null && (!(value.get("logLevel") instanceof String level)
                || !Set.of("0", "1", "3", "7").contains(level))) throw invalid("error.application_config.runtime_type", "logLevel");
        if (value.get("i18n") != null && (!(value.get("i18n") instanceof String locale)
                || !Set.of("zh_CN", "zh_TW", "en_US").contains(locale))) throw invalid("error.application_config.runtime_type", "i18n");
    }

    public static void validatePageRef(Object value, String field) {
        if (!(value instanceof JSONObject reference) || !reference.keySet().equals(Set.of("source", "id"))
                || !(reference.get("source") instanceof String source)
                || !Set.of("builtin", "platform").contains(source)
                || !(reference.get("id") instanceof String id) || id.isBlank() || !id.equals(id.trim())) {
            throw invalid("error.application_config.page_ref_invalid", field);
        }
        if ("builtin".equals(source) && !BUILTIN_PAGE_IDS.getOrDefault(field, Set.of()).contains(id)) {
            throw invalid("error.application_config.page_builtin_invalid", field, id);
        }
    }

    public static JSONObject defaultRuntimePages(JSONObject original) {
        JSONObject result = original == null ? new JSONObject() : JSON.parseObject(original.toJSONString());
        if (!result.containsKey("loginPage")) result.put("loginPage", JSONObject.of("source", "builtin", "id", "login-default"));
        if (!result.containsKey("frameworkPage")) result.put("frameworkPage", JSONObject.of("source", "builtin", "id", "framework-default"));
        return result;
    }

    /** 仅真实平台资源产生页面绑定，内置目录 ID 不参与资源生命周期。 */
    public static Map<String, String> platformPageBindings(JSONObject setup) {
        Map<String, String> result = new java.util.LinkedHashMap<>();
        if (setup == null) return result;
        for (String field : PAGE_REF_FIELDS) {
            if (setup.get(field) instanceof JSONObject reference && "platform".equals(reference.getString("source"))) {
                result.put(field, reference.getString("id"));
            }
        }
        if (setup.get("pageCode") instanceof String entry && !entry.isBlank()) result.put("pageCode", entry);
        return result;
    }

    /** PageSchema 的正文节点声明必须只有一个业务插槽；React 页由实际挂载验证。 */
    public static void validateFrameworkDefinition(JSONObject definition) {
        if (definition == null || definition.isEmpty()) throw invalid("error.application_config.framework_outlet_invalid");
        JSONObject config = definition.getJSONObject("config");
        if (config != null && "react-page".equals(config.getString("type"))) return;
        if (countOutlets(definition.get("body")) != 1) throw invalid("error.application_config.framework_outlet_invalid");
    }

    private static int countOutlets(Object node) {
        if (node instanceof Collection<?> nodes) return nodes.stream().mapToInt(ApplicationConfigurationFields::countOutlets).sum();
        if (!(node instanceof JSONObject object)) return 0;
        int count = "ApplicationOutlet".equals(object.getString("component")) ? 1 : 0;
        count += countOutlets(object.get("children"));
        if (object.get("slots") instanceof JSONObject slots) for (Object value : slots.values()) count += countOutlets(value);
        return count;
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
        return merge(original, patch, true);
    }

    private static JSONObject merge(JSONObject original, JSONObject patch, boolean runtimeRoot) {
        JSONObject result = original == null ? new JSONObject() : JSON.parseObject(original.toJSONString());
        if (patch == null) return result;
        for (String key : patch.keySet()) {
            Object value = patch.get(key);
            if (!(runtimeRoot && PAGE_REF_FIELDS.contains(key)) && value instanceof JSONObject object && result.get(key) instanceof JSONObject existing) {
                result.put(key, merge(existing, object, false));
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
