package net.locode.platform.framework.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.jetbrains.annotations.NotNull;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * CSRF 防护过滤器（Origin / Referer 来源校验）
 * <p>
 * 作为 SameSite=Lax Cookie 之外的第二道 CSRF 防线，防止不支持 SameSite 的老浏览器。
 * 仅对状态修改请求（POST/PUT/DELETE/PATCH）校验请求来源；GET/HEAD/OPTIONS 直接放行。
 * <p>
 * 合法来源白名单复用 CORS 配置 framework.cors.allowed-origins（生产环境需配置实际前端域名，
 * 如 https://app.example.com），保证"允许跨域的来源"与"允许发起写请求的来源"一致。
 * <p>
 * 校验规则（取 Origin 优先，Referer 降级）：
 * <ul>
 *   <li>来源缺失 → 放行。非浏览器客户端（移动端 x-auth-token、服务端调用）通常不带 Origin；
 *       而基于 Cookie 的 CSRF 攻击请求浏览器必带 Origin，故缺失放行是安全的权衡。</li>
 *   <li>来源非空 → 必须匹配 allowed-origins 白名单（支持 * 通配符），否则拒绝（403）。</li>
 * </ul>
 * 可通过 framework.csrf.exclude-paths 排除登录等公开接口（无有效 session，CSRF 攻击无意义）。
 */
public class CsrfFilter extends OncePerRequestFilter {

    private static final Set<String> MODIFIED_METHODS = Set.of("POST", "PUT", "DELETE", "PATCH");

    private final Set<String> allowedOriginPatterns;
    private final Set<String> excludePaths;

    public CsrfFilter(Set<String> allowedOriginPatterns, Set<String> excludePaths) {
        this.allowedOriginPatterns = allowedOriginPatterns;
        this.excludePaths = excludePaths;
    }

    @Override
    protected void doFilterInternal(@NotNull HttpServletRequest request, @NotNull HttpServletResponse response,
                                    @NotNull FilterChain filterChain) throws ServletException, IOException {
        if (MODIFIED_METHODS.contains(request.getMethod().toUpperCase()) && !isExcluded(request)) {
            String source = resolveSource(request);
            // 来源缺失：非浏览器客户端，放行
            if (source != null && !source.isEmpty() && !isOriginAllowed(source)) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"code\":403,\"message\":\"跨站请求被拒绝（CSRF 来源校验失败）\"}");
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private boolean isExcluded(HttpServletRequest request) {
        if (excludePaths == null || excludePaths.isEmpty()) {
            return false;
        }
        String path = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (path.startsWith(contextPath)) {
            path = path.substring(contextPath.length());
        }
        for (String excludePath : excludePaths) {
            if (path.startsWith(excludePath)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Origin 优先，Referer 降级。两者均无返回 null。
     * 注意：Referer 可能是完整 URL 路径（含 query），仅取 scheme://host[:port] 部分匹配。
     */
    private String resolveSource(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin != null && !origin.isEmpty()) {
            return origin;
        }
        String referer = request.getHeader("Referer");
        if (referer != null && !referer.isEmpty()) {
            int idx = referer.indexOf('/', referer.indexOf("://") + 3);
            return idx > 0 ? referer.substring(0, idx) : referer;
        }
        return null;
    }

    /**
     * 来源是否匹配 allowed-origins 白名单（支持 * 通配符，如 http://localhost:*）。
     */
    private boolean isOriginAllowed(String origin) {
        if (allowedOriginPatterns == null || allowedOriginPatterns.isEmpty()) {
            return false;
        }
        for (String pattern : allowedOriginPatterns) {
            if (matchesOriginPattern(origin, pattern)) {
                return true;
            }
        }
        return false;
    }

    /**
     * 将 CORS origin pattern 转为正则匹配。
     * 规则：字面 '.' 转义，'*' 转为 '.*'，其余原样。
     * 如 http://localhost:* → ^http://localhost:.*$，匹配 http://localhost:3000。
     */
    private static boolean matchesOriginPattern(String origin, String pattern) {
        String regex = "^" + pattern.replace(".", "\\.").replace("*", ".*") + "$";
        return Pattern.compile(regex).matcher(origin).matches();
    }
}
