package net.locode.platform.system.sso;

import com.alibaba.fastjson2.JSONObject;
import jakarta.servlet.http.HttpServletRequest;

/**
 * SSO 协议适配器：把每种企业单点登录协议（OIDC/CAS/SAML2）的差异收敛到统一接口，
 * 使 EnterpriseUserManager/SsoController 无需感知具体协议。
 * <p>
 * 协议特定的配置从 {@link net.locode.platform.system.po.TenantUserDirectory#getExtProps()} 取出
 * （JSONObject），由各实现自行解释（如 CAS 的 casServerUrl、OIDC 的 issuer/clientId）。
 */
public interface SsoProtocolAdapter {

    /**
     * 协议代码，对应 {@link net.locode.platform.system.po.TenantUserDirectory#getDirectoryType()}，
     * 如 "CAS"、"OIDC"、"SAML2"。
     */
    String protocol();

    /**
     * 构造跳转到 IdP 的登录 URL。
     *
     * @param protocolConfig   目录的 extProps
     * @param callbackServiceUrl 平台回调地址（CAS 即 service；OIDC 即 redirect_uri），已含 state 等公共参数
     * @param state            一次性 state，用于回调后找回前端回跳地址
     */
    String buildAuthUrl(JSONObject protocolConfig, String callbackServiceUrl, String state);

    /**
     * 处理 IdP 回调，校验票据并解析出统一用户身份。校验失败应抛 {@code ObjectException}。
     *
     * @param protocolConfig   目录的 extProps
     * @param callbackServiceUrl 与 buildAuthUrl 中完全一致的回调地址（CAS 票据绑定 service，必须精确匹配）
     * @param request          回调请求（含票据等协议参数）
     */
    SsoUserPrincipal handleCallback(JSONObject protocolConfig, String callbackServiceUrl, HttpServletRequest request);
}
