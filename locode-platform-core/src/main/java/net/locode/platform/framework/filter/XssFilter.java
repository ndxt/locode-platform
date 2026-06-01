package net.locode.platform.framework.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.jetbrains.annotations.NotNull;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * XSS 防护过滤器
 * <p>
 * 对请求参数进行 HTML 转义，防止反射型 XSS 攻击。
 * 可通过 framework.xss.exclude-paths 排除不需要过滤的路径（如富文本编辑器）。
 */
public class XssFilter extends OncePerRequestFilter {

    private final boolean enabled;
    private final Set<String> excludePaths;

    public XssFilter(boolean enabled, Set<String> excludePaths) {
        this.enabled = enabled;
        this.excludePaths = excludePaths;
    }

    @Override
    protected void doFilterInternal(@NotNull HttpServletRequest request, @NotNull HttpServletResponse response,
                                    @NotNull FilterChain filterChain) throws ServletException, IOException {
        if (!enabled || isExcluded(request)) {
            filterChain.doFilter(request, response);
            return;
        }
        filterChain.doFilter(new XssHttpServletRequestWrapper(request), response);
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
}
