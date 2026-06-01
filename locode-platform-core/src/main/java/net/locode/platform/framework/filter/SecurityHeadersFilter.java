package net.locode.platform.framework.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.config.ApplicationProperties;
import org.jetbrains.annotations.NotNull;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * 安全响应头过滤器
 * <p>
 * 为所有 HTTP 响应添加安全相关的 Header：
 * - X-Content-Type-Options: nosniff（防止 MIME 类型嗅探）
 * - X-Frame-Options: SAMEORIGIN（防止点击劫持）
 * - X-XSS-Protection: 1; mode=block（浏览器 XSS 过滤）
 * - Referrer-Policy: strict-origin-when-cross-origin（控制 Referer 泄漏）
 */
public class SecurityHeadersFilter extends OncePerRequestFilter {

    private final ApplicationProperties.SecurityHeadersConfig config;

    public SecurityHeadersFilter(ApplicationProperties.SecurityHeadersConfig config) {
        this.config = config;
    }

    @Override
    protected void doFilterInternal(@NotNull HttpServletRequest request, @NotNull HttpServletResponse response,
                                    @NotNull FilterChain filterChain) throws ServletException, IOException {
        if (config.isEnabled()) {
            if (config.getContentTypeOptions() != null) {
                response.setHeader("X-Content-Type-Options", config.getContentTypeOptions());
            }
            if (config.getFrameOptions() != null) {
                response.setHeader("X-Frame-Options", config.getFrameOptions());
            }
            if (config.getXssProtection() != null) {
                response.setHeader("X-XSS-Protection", config.getXssProtection());
            }
            if (config.getReferrerPolicy() != null) {
                response.setHeader("Referrer-Policy", config.getReferrerPolicy());
            }
        }
        filterChain.doFilter(request, response);
    }
}
