package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.system.service.SsoManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.io.IOException;

/**
 * 单点登录(SSO)接口：生成跳转到 IdP 的登录 URL、处理 IdP 回调。
 * 协议（CAS/OIDC/SAML2）由目录的 directoryType 决定，本 Controller 协议无关。
 *
 * <p><b>部署注意：</b>
 * <ul>
 *   <li>反向代理部署下必须配置 {@code framework.auth.sso.callback-base-url}（外网地址），
 *       因为 CAS 等协议的票据绑定回调地址(service/redirect_uri)，发起登录与回调校验时必须完全一致，
 *       从内网请求推导会拿到错误地址导致票据校验失败。</li>
 *   <li>{@code /sys/sso/callback/{directoryId}} 需在 IdP（如 CAS 服务端）注册为合法 service/回调地址，
 *       否则票据校验会被 IdP 拒绝。</li>
 * </ul>
 */
@Tag(name = "单点登录接口", description = "企业单点登录：跳转 IdP 登录、处理回调。协议由租户用户目录的 directoryType 决定")
@Controller
@RequestMapping("/sys/sso")
public class SsoController extends BaseController {

    @Autowired
    private SsoManager ssoManager;

    @Operation(summary = "获取单点登录跳转URL", description = "根据目录(directoryType)构造跳转到 IdP 的登录 URL，前端拿到后跳转")
    @GetMapping("/authUrl/{directoryId}")
    @WrapUpResponseBody
    public String authUrl(
            @Parameter(description = "租户用户目录ID") @PathVariable String directoryId,
            @Parameter(description = "登录成功后回跳的前端地址") @RequestParam(required = false) String redirect,
            HttpServletRequest request) {
        return ssoManager.generateAuthUrl(directoryId, redirect, request);
    }

    @Operation(summary = "单点登录回调", description = "IdP 登录成功后重定向回此地址，校验票据并完成登录，再跳转回前端")
    @GetMapping("/callback/{directoryId}")
    public void callback(
            @Parameter(description = "租户用户目录ID") @PathVariable String directoryId,
            HttpServletRequest request,
            HttpServletResponse response) throws IOException {
        String frontRedirectUri = ssoManager.handleCallback(directoryId, request);
        response.sendRedirect(frontRedirectUri);
    }
}
