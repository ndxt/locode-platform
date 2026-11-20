package net.locode.platform.system.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** 大模型服务配置的字段校验。错误信息走 i18n，不在这里写死中文。 */
public final class LlmServiceConfigRules {
    public static final String PLATFORM_STORAGE_SCOPE = "!locode-platform";
    private static final Pattern PROVIDER = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,63}");
    private static final int MAX_MODELS = 32;
    private static final int MAX_MODEL_LENGTH = 128;
    private static final int MAX_MODEL_NAME_LENGTH = 160;
    private static final int MAX_MODELS_JSON_LENGTH = 4000;

    public record Models(List<String> ids, Map<String, String> labels) {}

    private LlmServiceConfigRules() {
    }

    public static String requireTenantId(String topUnit) {
        String text = StringUtils.trimToNull(topUnit);
        if (text == null) {
            throw invalid("error.611.llm_tenant_required");
        }
        if (text.length() > 32 || containsControl(text) || PLATFORM_STORAGE_SCOPE.equalsIgnoreCase(text)) {
            throw invalid("error.611.llm_tenant_invalid");
        }
        return text;
    }

    public static String provider(String value) {
        String text = StringUtils.trimToNull(value);
        if (text == null || !PROVIDER.matcher(text).matches()) {
            throw invalid("error.611.llm_provider_invalid");
        }
        return text;
    }

    public static String baseUrl(String value) {
        String text = StringUtils.trimToNull(value);
        if (text == null || text.length() > 512 || containsControl(text)) {
            throw invalid("error.611.llm_base_url_invalid");
        }
        URI uri;
        try {
            uri = new URI(text);
        } catch (URISyntaxException exception) {
            throw invalid("error.611.llm_base_url_invalid");
        }
        String scheme = uri.getScheme();
        if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))
                || StringUtils.isNotBlank(uri.getUserInfo())
                || StringUtils.isBlank(uri.getHost())
                || uri.getFragment() != null) {
            throw invalid("error.611.llm_base_url_invalid");
        }
        return text;
    }

    public static String apiFormat(String value) {
        String text = StringUtils.trimToNull(value);
        if (text == null) {
            return "openai";
        }
        text = text.toLowerCase(Locale.ROOT);
        if (!"openai".equals(text) && !"anthropic".equals(text)) {
            throw invalid("error.611.llm_api_format_invalid");
        }
        return text;
    }

    public static String optionalModel(String value) {
        String text = StringUtils.trimToNull(value);
        if (text == null) {
            return null;
        }
        if (text.length() > MAX_MODEL_LENGTH || containsControl(text)) {
            throw invalid("error.611.llm_model_invalid");
        }
        return text;
    }

    public static String modelsJson(List<String> models, Map<String, String> labels) {
        if (models == null || models.isEmpty()) {
            return null;
        }
        if (models.size() > MAX_MODELS) {
            throw invalid("error.611.llm_model_invalid");
        }
        var ids = new LinkedHashSet<String>();
        for (String model : models) {
            String text = optionalModel(model);
            if (text == null) {
                throw invalid("error.611.llm_model_invalid");
            }
            ids.add(text);
        }
        List<Object> entries = new ArrayList<>(ids.size());
        for (String id : ids) {
            String label = labels == null ? null : StringUtils.trimToNull(labels.get(id));
            if (label != null && (label.length() > MAX_MODEL_NAME_LENGTH || containsControl(label))) {
                throw invalid("error.611.llm_model_invalid");
            }
            entries.add(label == null || label.equals(id) ? id : Map.of("id", id, "name", label));
        }
        String json = JSON.toJSONString(entries);
        if (json.length() > MAX_MODELS_JSON_LENGTH) {
            throw invalid("error.611.llm_model_invalid");
        }
        return json;
    }

    public static Models readModels(String modelsJson) {
        if (StringUtils.isBlank(modelsJson)) {
            return new Models(null, Map.of());
        }
        JSONArray array = JSON.parseArray(modelsJson);
        if (array == null || array.isEmpty()) {
            return new Models(null, Map.of());
        }
        var ids = new LinkedHashSet<String>();
        Map<String, String> labels = new LinkedHashMap<>();
        for (Object entry : array) {
            if (entry instanceof String id && StringUtils.isNotBlank(id)) {
                ids.add(id);
            } else if (entry instanceof JSONObject item) {
                String id = item.getString("id");
                String name = item.getString("name");
                if (StringUtils.isNotBlank(id)) {
                    ids.add(id);
                    if (StringUtils.isNotBlank(name)) {
                        labels.put(id, name);
                    }
                }
            }
        }
        return new Models(ids.isEmpty() ? null : new ArrayList<>(ids), labels);
    }

    public static ObjectException invalid(String messageKey) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(messageKey));
    }

    /** 已保存的密钥无法解密或密文损坏。这不是请求字段校验失败。 */
    public static ObjectException unavailable(String messageKey) {
        return new ObjectException(ResponseData.ERROR_SYSTEM_CONFIG, I18nSupport.getMessage(messageKey));
    }

    private static boolean containsControl(String value) {
        for (int i = 0; i < value.length(); i++) {
            if (Character.isISOControl(value.charAt(i))) {
                return true;
            }
        }
        return false;
    }
}
