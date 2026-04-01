package net.locode.platform.framework.idempotent;

import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.commons.lang3.StringUtils;
import org.jetbrains.annotations.NotNull;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.util.ContentCachingRequestWrapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/**
 * 幂等性拦截器
 * 自动拦截所有 POST/PUT/DELETE 请求，防止重复提交
 */
@Component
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
     * 获取请求体内容 TODO 这个函数永远返回 空字符串，需要修复
     */
    private String getRequestBody(HttpServletRequest request) throws IOException {
        if (request instanceof ContentCachingRequestWrapper wrapper) {
            byte[] content = wrapper.getContentAsByteArray();
            if (content.length > 0) {
                return new String(content, StandardCharsets.UTF_8);
            }
        }
        return "";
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
