package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 单点登录(SSO)配置。
 */
@Data
@Component
@ConfigurationProperties(SsoProperties.PREFIX)
public class SsoProperties {

    public static final String PREFIX = "framework.auth.sso";

    /**
     * 平台回调地址前缀，用于构造 CAS service / OIDC redirect_uri。
     * 反向代理部署下必须显式配置（如 https://platform.example.com/apis），因为从 request 推导可能拿不到外网地址。
     * 留空时从 authUrl 请求自动推导（scheme+host+port+contextPath）。
     */
    private String callbackBaseUrl;

    /** state 有效期（秒），用于回调后找回前端回跳地址，默认 300 秒 */
    private int stateExpireSeconds = 300;

    /** 登录成功后默认回跳地址（state 中未带 redirect 时使用） */
    private String defaultRedirectUri = "/";
}
