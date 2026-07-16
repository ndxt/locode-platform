package net.locode.platform.system.sso;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.nimbusds.jose.JWSVerifier;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestTemplate;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Date;

/**
 * 通用 OAuth2 / OIDC 协议适配器：标准的"授权码 → access_token → userinfo"流程。
 * <p>
 * 通过 {@link net.locode.platform.system.po.TenantUserDirectory#getExtProps()} 配置端点和字段映射，
 * 一套实现既覆盖标准 OIDC IdP（Azure AD/Entra、Keycloak、Auth0、Google 等），也能容纳
 * 企业微信/钉钉的"企业登录"这类 OAuth2 风格 IdP（端点和字段名不同，靠配置差异适配）。
 * <p>
 * 与 CAS 适配器实现同一 {@link SsoProtocolAdapter} 接口，{@link #protocol()} 返回 "OIDC"，
 * 对应 directoryType=OIDC 的目录。
 * <p>
 * <b>extProps 配置项：</b>
 * <ul>
 *   <li>{@code authorizationEndpoint}（必填）</li>
 *   <li>{@code tokenEndpoint}（必填）</li>
 *   <li>{@code userInfoEndpoint}（必填，P5 通过 userinfo 端点取身份，不解析 id_token）</li>
 *   <li>{@code clientId}（必填）、{@code clientSecret}（必填）</li>
 *   <li>{@code scope}（可选，默认 "openid profile"）</li>
 *   <li>字段映射（可选，默认为 OIDC 标准字段名）：
 *     {@code subjectField}(sub)、{@code usernameField}(preferred_username)、
 *     {@code displayNameField}(name)、{@code emailField}(email)、{@code mobileField}(phone_number)。
 *     企业微信/钉钉等可改成 userid、unionId、nick 等</li>
 * </ul>
 * <p>
 * 说明：client_secret 以表单字段提交（最通用）；纯 OIDC 的 id_token 校验、JWKS 验签
 * 留待 P7 引入 nimbus-jose-jwt 后增强，P5 仅依赖 HTTPS + userinfo 端点。
 */
@Component
public class OidcProtocolAdapter implements SsoProtocolAdapter {

    private static final Logger logger = LoggerFactory.getLogger(OidcProtocolAdapter.class);

    private static final int HTTP_CONNECT_TIMEOUT = 5000;
    private static final int HTTP_READ_TIMEOUT = 10000;

    private static final String DEFAULT_SCOPE = "openid profile";
    private static final String DEFAULT_SUBJECT_FIELD = "sub";
    private static final String DEFAULT_USERNAME_FIELD = "preferred_username";
    private static final String DEFAULT_DISPLAYNAME_FIELD = "name";
    private static final String DEFAULT_EMAIL_FIELD = "email";
    private static final String DEFAULT_MOBILE_FIELD = "phone_number";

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
        return "OIDC";
    }

    @Override
    public String buildAuthUrl(JSONObject protocolConfig, String callbackServiceUrl, String state) {
        String authorizationEndpoint = SsoUrlValidator.requireEndpoint(protocolConfig, "authorizationEndpoint");
        String clientId = requireConfig(protocolConfig, "clientId");
        String scope = StringUtils.defaultIfBlank(protocolConfig.getString("scope"), DEFAULT_SCOPE);

        return authorizationEndpoint
                + "?response_type=code"
                + "&client_id=" + URLEncoder.encode(clientId, StandardCharsets.UTF_8)
                // state 已作为 OAuth 参数单独传递，redirect_uri 必须保持稳定，
                // 否则严格 IdP 会因回调地址与注册值不一致而拒绝请求。
                + "&redirect_uri=" + URLEncoder.encode(stripState(callbackServiceUrl), StandardCharsets.UTF_8)
                + "&scope=" + URLEncoder.encode(scope, StandardCharsets.UTF_8)
                + "&state=" + URLEncoder.encode(state, StandardCharsets.UTF_8);
    }

    @Override
    public SsoUserPrincipal handleCallback(JSONObject protocolConfig, String callbackServiceUrl,
                                           HttpServletRequest request) {
        // IdP 直接返回错误（用户拒绝授权等）
        String error = request.getParameter("error");
        if (StringUtils.isNotBlank(error)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_token_failed"));
        }
        String code = request.getParameter("code");
        if (StringUtils.isBlank(code)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_code_missing"));
        }

        String state = request.getParameter("state");
        String accessToken = exchangeCodeForToken(protocolConfig, code, callbackServiceUrl, state);
        String userInfoJson = fetchUserInfo(protocolConfig, accessToken);
        return parseUserInfo(userInfoJson, protocolConfig);
    }

    private String exchangeCodeForToken(JSONObject protocolConfig, String code, String callbackServiceUrl,
                                       String state) {
        String tokenEndpoint = SsoUrlValidator.requireEndpoint(protocolConfig, "tokenEndpoint");
        String clientId = requireConfig(protocolConfig, "clientId");
        String clientSecret = requireConfig(protocolConfig, "clientSecret");

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("code", code);
        form.add("redirect_uri", stripState(callbackServiceUrl));
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);

        try {
            ResponseEntity<String> response = restTemplate.postForEntity(
                    tokenEndpoint, new HttpEntity<>(form, headers), String.class);
            String body = response.getBody();
            if (StringUtils.isBlank(body)) {
                throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_token_failed"));
            }
            validateIdTokenIfPresent(body, protocolConfig, state);
            String accessToken = extractAccessToken(body);
            if (StringUtils.isBlank(accessToken)) {
                logger.error("OIDC token 响应中无 access_token");
                throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_token_failed"));
            }
            return accessToken;
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("用授权码换取 access_token 失败", e);
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_token_failed"));
        }
    }

    private String fetchUserInfo(JSONObject protocolConfig, String accessToken) {
        String userInfoEndpoint = SsoUrlValidator.requireEndpoint(protocolConfig, "userInfoEndpoint");
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        try {
            ResponseEntity<String> response = restTemplate.exchange(
                    userInfoEndpoint, HttpMethod.GET, new HttpEntity<>(headers), String.class);
            String body = response.getBody();
            if (StringUtils.isBlank(body)) {
                throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_userinfo_failed"));
            }
            return body;
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("获取 OIDC 用户信息失败", e);
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_userinfo_failed"));
        }
    }

    private String requireConfig(JSONObject protocolConfig, String key) {
        String value = protocolConfig == null ? null : protocolConfig.getString(key);
        if (StringUtils.isBlank(value)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_config_missing", key));
        }
        return value;
    }

    private void validateIdTokenIfPresent(String tokenJson, JSONObject protocolConfig, String state) {
        JSONObject json = JSON.parseObject(tokenJson);
        String idToken = json.getString("id_token");
        boolean required = protocolConfig == null
                || !Boolean.FALSE.equals(protocolConfig.getBoolean("requireIdToken"));
        if (StringUtils.isBlank(idToken)) {
            if (required) {
                throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_token_failed"));
            }
            return;
        }
        try {
            String jwksUri = SsoUrlValidator.requireEndpoint(protocolConfig, "jwksUri");
            String issuer = requireConfig(protocolConfig, "issuer");
            SignedJWT jwt = SignedJWT.parse(idToken);
            String keyId = jwt.getHeader().getKeyID();
            String jwksJson = restTemplate.getForObject(jwksUri, String.class);
            JWKSet jwkSet = JWKSet.parse(jwksJson);
            JWK jwk = StringUtils.isBlank(keyId) ? null : jwkSet.getKeyByKeyId(keyId);
            if (jwk == null) {
                throw new IllegalArgumentException("OIDC signing key not found");
            }
            JWSVerifier verifier;
            if (jwk instanceof RSAKey rsaKey) {
                verifier = new RSASSAVerifier(rsaKey.toRSAPublicKey());
            } else if (jwk instanceof ECKey ecKey) {
                verifier = new ECDSAVerifier(ecKey.toECPublicKey());
            } else {
                throw new IllegalArgumentException("Unsupported OIDC signing key");
            }
            if (!jwt.verify(verifier)) {
                throw new IllegalArgumentException("OIDC id_token signature invalid");
            }
            JWTClaimsSet claims = jwt.getJWTClaimsSet();
            Date now = new Date();
            if (!Strings.CS.equals(issuer, claims.getIssuer())
                    || !claims.getAudience().contains(requireConfig(protocolConfig, "clientId"))
                    || claims.getExpirationTime() == null
                    || !claims.getExpirationTime().after(now)
                    || (StringUtils.isNotBlank(state)
                    && !Strings.CS.equals(state, claims.getStringClaim("nonce")))) {
                throw new IllegalArgumentException("OIDC id_token claims invalid");
            }
        } catch (Exception e) {
            logger.warn("OIDC id_token 校验失败");
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_token_failed"));
        }
    }

    /**
     * 从 token 端点响应中提取 access_token。提为静态方法便于单测。
     */
    public static String extractAccessToken(String tokenJson) {
        JSONObject json = JSON.parseObject(tokenJson);
        return json.getString("access_token");
    }

    /**
     * 按 extProps 中的字段映射，从 userinfo 响应解析出统一用户身份。提为静态方法便于单测。
     */
    public static SsoUserPrincipal parseUserInfo(String userInfoJson, JSONObject protocolConfig) {
        JSONObject json = JSON.parseObject(userInfoJson);
        String subjectField = configOrDefault(protocolConfig, "subjectField", DEFAULT_SUBJECT_FIELD);
        String subject = json.getString(subjectField);
        if (StringUtils.isBlank(subject)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_oidc_subject_missing", subjectField));
        }

        SsoUserPrincipal principal = new SsoUserPrincipal();
        principal.setSubject(subject);
        principal.setUsername(firstNonBlank(json,
                configOrDefault(protocolConfig, "usernameField", DEFAULT_USERNAME_FIELD), subjectField));
        principal.setDisplayName(json.getString(configOrDefault(protocolConfig, "displayNameField", DEFAULT_DISPLAYNAME_FIELD)));
        principal.setEmail(json.getString(configOrDefault(protocolConfig, "emailField", DEFAULT_EMAIL_FIELD)));
        principal.setMobile(json.getString(configOrDefault(protocolConfig, "mobileField", DEFAULT_MOBILE_FIELD)));

        java.util.Map<String, Object> raw = new java.util.HashMap<>();
        for (String key : json.keySet()) {
            raw.put(key, json.get(key));
        }
        principal.setRawAttributes(raw);
        return principal;
    }

    private static String configOrDefault(JSONObject protocolConfig, String key, String defaultValue) {
        String value = protocolConfig == null ? null : protocolConfig.getString(key);
        return StringUtils.defaultIfBlank(value, defaultValue);
    }

    private static String firstNonBlank(JSONObject json, String... keys) {
        for (String key : keys) {
            String val = json.getString(key);
            if (StringUtils.isNotBlank(val)) {
                return val;
            }
        }
        return null;
    }

    private static String stripState(String callbackServiceUrl) {
        if (callbackServiceUrl == null) {
            return null;
        }
        int stateIndex = callbackServiceUrl.indexOf("?state=");
        if (stateIndex >= 0) {
            return callbackServiceUrl.substring(0, stateIndex);
        }
        return callbackServiceUrl;
    }
}
