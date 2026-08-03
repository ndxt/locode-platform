package net.locode.platform.system.service;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 单点登录(SSO)编排服务：生成跳转到 IdP 的登录 URL、处理 IdP 回调完成登录。
 * 具体协议由 {@link net.locode.platform.system.sso.SsoProtocolAdapter} 实现，本接口协议无关。
 */
public interface SsoManager {

    /**
     * 构造跳转到 IdP 的登录 URL。前端拿到后跳转过去。
     *
     * @param directoryId     租户用户目录ID（directoryType 决定协议）
     * @param frontRedirectUri 登录成功后最终回跳的前端地址（存入 state，回调时取出）
     * @param request         authUrl 请求（用于推导回调地址前缀）
     */
    String generateAuthUrl(String directoryId, String frontRedirectUri, HttpServletRequest request);

    /**
     * 处理 IdP 回调：校验票据、JIT 建号（首次）、写入 Session 完成登录，返回前端回跳地址。
     *
     * @return 前端回跳地址（state 中带的 frontRedirectUri，无则用配置默认值）
     */
    String handleCallback(String directoryId, HttpServletRequest request);
}
