package net.locode.platform.framework.idempotent;

import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.Part;
import org.apache.commons.lang3.StringUtils;
import org.jetbrains.annotations.NotNull;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.Set;

/**
 * 幂等性拦截器
 * 自动拦截所有 POST/PUT/DELETE 请求，防止重复提交
 */
//@Component
public class IdempotentInterceptor implements HandlerInterceptor {

    @Resource
    private IdempotentHelper idempotentHelper;

    private static final Set<String> IDEMPOTENT_METHODS = Set.of("POST", "PUT", "DELETE");
    private static final String DEFAULT_MESSAGE = "请勿重复提交，请稍后再试";

    @Override
    public boolean preHandle(HttpServletRequest request, @NotNull HttpServletResponse response,
                             @NotNull Object handler) throws Exception {
        // 只处理 POST/PUT/DELETE
        if (!IDEMPOTENT_METHODS.contains(request.getMethod())) {
            return true;
        }

        if (!(handler instanceof HandlerMethod handlerMethod)) {
            return true;
        }

        // 检查是否跳过幂等检查
        if (handlerMethod.hasMethodAnnotation(SkipIdempotent.class)) {
            return true;
        }

        // 获取注解配置
        Idempotent idempotent = handlerMethod.getMethodAnnotation(Idempotent.class);
        int expireSeconds = idempotent != null ? idempotent.expireSeconds() : 5;

        // 构建幂等 Key
        String identifier = idempotentHelper.getRequestIdentifier(request);
        String uri = request.getRequestURI();
        String bodyHash = idempotentHelper.hashBody(getRequestBody(request));

        // 尝试获取锁
        if (!idempotentHelper.tryLock(identifier, uri, bodyHash, expireSeconds)) {
            String message = (idempotent != null && StringUtils.isNotBlank(idempotent.message()))
                ? idempotent.message()
                : DEFAULT_MESSAGE;
            writeErrorResponse(response, message);
            return false;
        }
        return true;
    }

    /**
     * 获取请求体内容用于 hash 计算
     * 普通请求：从 CachedBodyRequestWrapper 获取缓存的 body
     * multipart 请求：用文件名+大小+query string 作为标识
     */
    private String getRequestBody(HttpServletRequest request) throws IOException {
        // 普通请求：从 CachedBodyRequestWrapper 获取
        if (request instanceof CachedBodyRequestWrapper wrapper) {
            byte[] body = wrapper.getCachedBody();
            if (body.length > 0) {
                return new String(body, StandardCharsets.UTF_8);
            }
            return "";
        }

        // multipart 请求：用文件元信息生成标识
        if (isMultipart(request)) {
            return buildMultipartIdentifier(request);
        }

        return "";
    }

    /**
     * 从 multipart 请求中提取文件元信息作为幂等标识
     */
    private String buildMultipartIdentifier(HttpServletRequest request) {
        StringBuilder sb = new StringBuilder();
        String queryString = request.getQueryString();
        if (StringUtils.isNotBlank(queryString)) {
            sb.append("q=").append(queryString).append(";");
        }
        try {
            Collection<Part> parts = request.getParts();
            for (Part part : parts) {
                sb.append(part.getName()).append(":");
                if (part.getSubmittedFileName() != null) {
                    sb.append(part.getSubmittedFileName()).append(",").append(part.getSize());
                } else {
                    // 普通表单字段，取值（限制长度避免过大）
                    if (part.getSize() <= 1024) {
                        byte[] bytes = part.getInputStream().readAllBytes();
                        sb.append(new String(bytes, StandardCharsets.UTF_8));
                    } else {
                        sb.append("size=").append(part.getSize());
                    }
                }
                sb.append(";");
            }
        } catch (Exception e) {
            // 无法解析 parts 时回退到仅用 URI + identifier
            return "";
        }
        return sb.toString();
    }

    private boolean isMultipart(HttpServletRequest request) {
        String contentType = request.getContentType();
        return contentType != null && contentType.toLowerCase().startsWith("multipart/");
    }

    /**
     * 写入错误响应
     */
    private void writeErrorResponse(HttpServletResponse response, String message) throws IOException {
        response.setContentType("application/json;charset=UTF-8");
        response.setStatus(HttpServletResponse.SC_OK);
        response.getWriter().write(
            "{\"code\":801,\"message\":\"" + message + "\"}");
    }
}
