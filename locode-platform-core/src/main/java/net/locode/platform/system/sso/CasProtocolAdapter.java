package net.locode.platform.system.sso;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * CAS 3.0 协议适配器。打样实现，验证 {@link SsoProtocolAdapter} 抽象是否好用。
 * <p>
 * 流程：
 * <ol>
 *   <li>buildAuthUrl: 构造 {@code {casServerUrl}/login?service={回调地址}} 跳转到 CAS</li>
 *   <li>CAS 登录成功后带 ticket 重定向回回调地址</li>
 *   <li>handleCallback: 调用 {@code {casServerUrl}/p3/serviceValidate?service=...&ticket=...&format=JSON}
 *       校验票据（CAS 票据绑定 service，回调地址必须与 buildAuthUrl 时精确一致），解析 JSON 得到用户</li>
 * </ol>
 * <p>
 * extProps 配置项：
 * <ul>
 *   <li>{@code casServerUrl}（必填）：CAS 服务器地址，如 https://cas.example.com/cas</li>
 * </ul>
 */
@Component
public class CasProtocolAdapter implements SsoProtocolAdapter {

    private static final int HTTP_CONNECT_TIMEOUT = 5000;
    private static final int HTTP_READ_TIMEOUT = 10000;

    private RestTemplate restTemplate;

    @PostConstruct
    public void init() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(HTTP_CONNECT_TIMEOUT);
        factory.setReadTimeout(HTTP_READ_TIMEOUT);
        this.restTemplate = new RestTemplate(factory);
    }

    @Override
    public String protocol() {
        return "CAS";
    }

    @Override
    public String buildAuthUrl(JSONObject protocolConfig, String callbackServiceUrl, String state) {
        // state 已由调用方拼进 callbackServiceUrl（作为 service 的查询参数），CAS 会原样回传
        String casServerUrl = requireCasServerUrl(protocolConfig);
        return casServerUrl + "/login?service=" + URLEncoder.encode(callbackServiceUrl, StandardCharsets.UTF_8);
    }

    @Override
    public SsoUserPrincipal handleCallback(JSONObject protocolConfig, String callbackServiceUrl,
                                           HttpServletRequest request) {
        String ticket = request.getParameter("ticket");
        if (StringUtils.isBlank(ticket)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_ticket_missing"));
        }
        String casServerUrl = requireCasServerUrl(protocolConfig);
        String validateUrl = casServerUrl + "/p3/serviceValidate?service="
                + URLEncoder.encode(callbackServiceUrl, StandardCharsets.UTF_8)
                + "&ticket=" + URLEncoder.encode(ticket, StandardCharsets.UTF_8)
                + "&format=JSON";

        ResponseEntity<String> response = restTemplate.getForEntity(validateUrl, String.class);
        String body = response.getBody();
        if (StringUtils.isBlank(body)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_validate_failed"));
        }
        return parsePrincipal(body);
    }

    private String requireCasServerUrl(JSONObject protocolConfig) {
        String casServerUrl = protocolConfig == null ? null : protocolConfig.getString("casServerUrl");
        if (StringUtils.isBlank(casServerUrl)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_cas_server_url_missing"));
        }
        // 去掉末尾斜杠，保证拼路径一致
        return StringUtils.removeEnd(casServerUrl, "/");
    }

    /**
     * 解析 CAS p3/serviceValidate 的 JSON 响应。提为静态方法便于单测（无需真实 CAS 服务器）。
     */
    public static SsoUserPrincipal parsePrincipal(String json) {
        JSONObject root = JSON.parseObject(json);
        JSONObject serviceResponse = root.getJSONObject("serviceResponse");
        if (serviceResponse == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_validate_failed"));
        }
        if (serviceResponse.containsKey("authenticationFailure")) {
            JSONObject failure = serviceResponse.getJSONObject("authenticationFailure");
            String desc = failure != null ? failure.getString("description") : null;
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_validate_failed_with_reason",
                    StringUtils.defaultIfBlank(desc, "unknown")));
        }
        JSONObject success = serviceResponse.getJSONObject("authenticationSuccess");
        if (success == null || StringUtils.isBlank(success.getString("user"))) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_validate_failed"));
        }

        SsoUserPrincipal principal = new SsoUserPrincipal();
        String user = success.getString("user");
        principal.setSubject(user);
        principal.setUsername(user);

        JSONObject attrs = success.getJSONObject("attributes");
        if (attrs != null) {
            principal.setEmail(firstNonBlank(attrs, "mail", "email"));
            principal.setDisplayName(firstNonBlank(attrs, "displayName", "cn", "name"));
            principal.setMobile(firstNonBlank(attrs, "mobile", "phoneNumber", "phone"));
            java.util.Map<String, Object> raw = new java.util.HashMap<>();
            for (String key : attrs.keySet()) {
                raw.put(key, attrs.get(key));
            }
            principal.setRawAttributes(raw);
        }
        return principal;
    }

    private static String firstNonBlank(JSONObject attrs, String... keys) {
        for (String key : keys) {
            String val = attrs.getString(key);
            if (StringUtils.isNotBlank(val)) {
                return val;
            }
        }
        return null;
    }
}
