package net.locode.platform.framework.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.JwtTokenService;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.system.dto.ApiClientPrincipal;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.jetbrains.annotations.NotNull;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * 解析 M2M Bearer JWT，并将 API Client 身份写入请求作用域。
 */
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";

    private final JwtTokenService jwtTokenService;
    private final String resourcePathPrefix;

    public JwtAuthenticationFilter(JwtTokenService jwtTokenService, String resourcePathPrefix) {
        this.jwtTokenService = jwtTokenService;
        if (StringUtils.isBlank(resourcePathPrefix)) {
            throw new IllegalArgumentException("M2M resourcePathPrefix 不能为空");
        }
        this.resourcePathPrefix = Strings.CS.prependIfMissing(
                Strings.CS.removeEnd(resourcePathPrefix, "/"), "/");
    }

    @Override
    protected void doFilterInternal(@NotNull HttpServletRequest request, @NotNull HttpServletResponse response,
                                    @NotNull FilterChain filterChain) throws ServletException, IOException {
        if (McpAccessTokenAuthenticationContext.getPrincipal(request) != null) {
            filterChain.doFilter(request, response);
            return;
        }
        String authorization = request.getHeader("Authorization");
        if (StringUtils.isBlank(authorization)) {
            filterChain.doFilter(request, response);
            return;
        }
        if (!authorization.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length())) {
            filterChain.doFilter(request, response);
            return;
        }
        String path = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (StringUtils.isNotEmpty(contextPath) && path.startsWith(contextPath)) {
            path = path.substring(contextPath.length());
        }
        if (!path.equals(resourcePathPrefix) && !path.startsWith(resourcePathPrefix + "/")) {
            writeForbidden(response);
            return;
        }
        try {
            String token = authorization.substring(BEARER_PREFIX.length()).trim();
            if (StringUtils.isBlank(token)) {
                writeUnauthorized(response);
                return;
            }
            ApiClientPrincipal principal = jwtTokenService.validateToken(token);
            ApiClientAuthenticationContext.setPrincipal(request, principal);
            filterChain.doFilter(request, response);
        } catch (IllegalArgumentException e) {
            writeUnauthorized(response);
        }
    }

    private void writeUnauthorized(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setHeader("WWW-Authenticate", "Bearer error=\"invalid_token\"");
        writeError(response, "invalid_token", "Bearer token无效");
    }

    private void writeForbidden(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setHeader("WWW-Authenticate", "Bearer error=\"insufficient_scope\"");
        writeError(response, "insufficient_scope", "Bearer token不允许访问该路径");
    }

    private void writeError(HttpServletResponse response, String error, String description) throws IOException {
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"" + error + "\",\"error_description\":\""
                + description + "\"}");
    }
}
