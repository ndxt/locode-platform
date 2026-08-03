package net.locode.platform.system.sso;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.net.URI;
import java.net.URISyntaxException;

/** 基础 IdP endpoint 校验，避免把任意 URI 直接交给服务端 HTTP 客户端。 */
final class SsoUrlValidator {

    private SsoUrlValidator() {
    }

    static String requireEndpoint(JSONObject config, String key) {
        String value = config == null ? null : config.getString(key);
        if (StringUtils.isBlank(value)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_config_missing", key));
        }
        try {
            URI uri = new URI(value.trim());
            boolean allowHttp = config != null && Boolean.TRUE.equals(config.getBoolean("allowHttp"));
            if (!uri.isAbsolute() || uri.getHost() == null || uri.getUserInfo() != null
                    || uri.getFragment() != null
                    || !("https".equalsIgnoreCase(uri.getScheme())
                    || (allowHttp && "http".equalsIgnoreCase(uri.getScheme())))) {
                throw new IllegalArgumentException("unsupported endpoint URI");
            }
            return Strings.CS.removeEnd(value.trim(), "/");
        } catch (URISyntaxException | IllegalArgumentException e) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_endpoint_invalid", key));
        }
    }
}
