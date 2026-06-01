package net.locode.platform.framework.filter.idempotent;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * 请求体缓存 Filter
 * 包装 HttpServletRequest 以支持重复读取请求体
 * 仅对 POST/PUT/DELETE 请求生效
 * multipart（文件上传）请求不缓存 body，避免大文件 OOM
 */
//@Component
//@Order(Ordered.HIGHEST_PRECEDENCE)
public class ContentCachingFilter extends OncePerRequestFilter {

    private static final Set<String> CACHEABLE_METHODS = Set.of("POST", "PUT", "DELETE");

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                   HttpServletResponse response,
                                   FilterChain filterChain) throws ServletException, IOException {
        if (CACHEABLE_METHODS.contains(request.getMethod()) && !isMultipart(request)) {
            CachedBodyRequestWrapper wrappedRequest = new CachedBodyRequestWrapper(request);
            filterChain.doFilter(wrappedRequest, response);
        } else {
            filterChain.doFilter(request, response);
        }
    }

    private boolean isMultipart(HttpServletRequest request) {
        String contentType = request.getContentType();
        return contentType != null && contentType.toLowerCase().startsWith("multipart/");
    }
}
