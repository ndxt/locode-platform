package net.locode.platform.system.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.LlmServiceConfig;
import org.apache.commons.lang3.StringUtils;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** 大模型服务配置的字段校验。错误信息走 i18n，不在这里写死中文。 */
public final class LlmServiceConfigRules {
    private static final Pattern PROVIDER = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,63}");
    private static final int MAX_MODELS = 32;
    private static final int MAX_MODEL_LENGTH = 128;

    private LlmServiceConfigRules() {
    }

    public static String requireTenantId(String topUnit) {
        String text = StringUtils.trimToNull(topUnit);
        if (text == null) {
            throw invalid("error.611.llm_tenant_required");
        }
        if (text.length() > 32 || containsControl(text) || LlmServiceConfig.PLATFORM_OWNER.equals(text)) {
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

    public static String modelsJson(List<String> models) {
        if (models == null || models.isEmpty()) {
            return null;
        }
        if (models.size() > MAX_MODELS) {
            throw invalid("error.611.llm_model_invalid");
        }
        List<String> cleaned = new ArrayList<>();
        for (String model : models) {
            String text = optionalModel(model);
            if (text == null) {
                throw invalid("error.611.llm_model_invalid");
            }
            if (!cleaned.contains(text)) {
                cleaned.add(text);
            }
        }
        return cleaned.isEmpty() ? null : JSON.toJSONString(cleaned);
    }

    public static List<String> readModels(String modelsJson) {
        if (StringUtils.isBlank(modelsJson)) {
            return null;
        }
        JSONArray array = JSON.parseArray(modelsJson);
        if (array == null || array.isEmpty()) {
            return null;
        }
        List<String> models = new ArrayList<>();
        for (int i = 0; i < array.size(); i++) {
            String model = array.getString(i);
            if (StringUtils.isNotBlank(model)) {
                models.add(model);
            }
        }
        return models.isEmpty() ? null : models;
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
