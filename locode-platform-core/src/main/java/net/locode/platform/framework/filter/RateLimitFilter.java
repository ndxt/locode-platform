package net.locode.platform.framework.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.session.SessionDataUtils;
import org.jetbrains.annotations.NotNull;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;

/**
 * 基于 Redis 的请求速率限制过滤器
 * <p>
 * 通过 Redis Lua 原子执行 INCR + EXPIRE，实现固定窗口限流并修复无过期时间的计数。
 * 支持按用户和 IP 进行限制，对不同接口配置不同阈值：
 * - 默认接口：defaultLimit 次/分钟
 * - 登录接口：loginLimit 次/分钟
 * - 短信接口：smsLimit 次/分钟
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private static final String KEY_PREFIX = "rate_limit:";
    private static final int WINDOW_SECONDS = 60;
    private static final DefaultRedisScript<Long> INCREMENT_SCRIPT = new DefaultRedisScript<>("""
            local count = redis.call('INCR', KEYS[1])
            if redis.call('TTL', KEYS[1]) < 0 then
                redis.call('EXPIRE', KEYS[1], ARGV[1])
            end
            return count
            """, Long.class);

    private final int defaultLimit;
    private final int loginLimit;
    private final int smsLimit;
    private final StringRedisTemplate redisTemplate;
    private final boolean trustForwardedHeaders;

    public RateLimitFilter(int defaultLimit, int loginLimit, int smsLimit,
                           StringRedisTemplate redisTemplate) {
        this(defaultLimit, loginLimit, smsLimit, redisTemplate, false);
    }

    public RateLimitFilter(int defaultLimit, int loginLimit, int smsLimit,
                           StringRedisTemplate redisTemplate, boolean trustForwardedHeaders) {
        this.defaultLimit = defaultLimit;
        this.loginLimit = loginLimit;
        this.smsLimit = smsLimit;
        this.redisTemplate = redisTemplate;
        this.trustForwardedHeaders = trustForwardedHeaders;
    }

    @Override
    protected void doFilterInternal(@NotNull HttpServletRequest request, @NotNull HttpServletResponse response,
                                    @NotNull FilterChain filterChain) throws ServletException, IOException {
        String identity = resolveIdentity(request);
        String path = request.getRequestURI();
        int limit = resolveLimit(path);

        String key = KEY_PREFIX + identity + ":" + path;
        Long count = redisTemplate.execute(INCREMENT_SCRIPT,
                Collections.singletonList(key), String.valueOf(WINDOW_SECONDS));

        if (count != null && count > limit) {
            response.setStatus(429);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"code\":429,\"message\":\"请求过于频繁，请稍后再试\"}");
            return;
        }

        filterChain.doFilter(request, response);
    }

    private String resolveIdentity(HttpServletRequest request) {
        // 优先使用用户标识，未登录则使用 IP
        try {
            String userCode = SessionDataUtils.getSessionUserCode(request);
            if (userCode != null && !userCode.isEmpty()) {
                return "u:" + userCode;
            }
        } catch (Exception ignored) {
            // 未登录用户，使用 IP
        }
        return "ip:" + (trustForwardedHeaders
                ? WebOptUtils.getRequestAddr(request)
                : request.getRemoteAddr());
    }

    private int resolveLimit(String path) {
        // 登录接口
        if (path.contains("/sys/auth/login") || path.contains("/sys/auth/usbkey/")
                || path.contains("/sys/m2m/token") || path.contains("/sys/mcp/tokens")
                || path.contains("/sys/third/")) {
            return loginLimit;
        }
        // 短信接口
        if (path.contains("/sms/") || path.contains("/smsCode") || path.contains("/sendSms")) {
            return smsLimit;
        }
        return defaultLimit;
    }

}
