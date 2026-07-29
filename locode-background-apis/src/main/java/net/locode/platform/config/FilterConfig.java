package net.locode.platform.config;

import net.locode.platform.framework.certification.JwtTokenService;
import net.locode.platform.framework.filter.CsrfFilter;
import net.locode.platform.framework.filter.JwtAuthenticationFilter;
import net.locode.platform.framework.filter.McpAccessTokenAuthenticationFilter;
import net.locode.platform.framework.filter.RateLimitFilter;
import net.locode.platform.framework.filter.SecurityHeadersFilter;
import net.locode.platform.framework.filter.XssFilter;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.filter.FormContentFilter;

/**
 * 过滤器配置类
 * <p>
 * 注册顺序（Filter 执行顺序由 order 决定）：
 * 0. CsrfFilter             — CSRF 来源校验（最先执行，最早拦截非法跨站请求）
 * 1. SecurityHeadersFilter  — 添加安全响应头
 * 2. McpAccessTokenFilter   — MCP PAT 旁路身份解析
 * 3. JwtAuthenticationFilter— M2M Bearer JWT 身份解析
 * 4. XssFilter              — XSS 防护
 * 5. RateLimitFilter        — 请求速率限制
 * 6. FormContentFilter      — PUT 表单内容处理
 * <p>
 * 注意：CharacterEncodingFilter 和 HiddenHttpMethodFilter 已由 Spring Boot 自动配置，
 * 无需手动注册。
 */
@Configuration
public class FilterConfig {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    @Qualifier("cacheRedisTemplate")
    private StringRedisTemplate cacheRedisTemplate;

    /**
     * CSRF 来源校验过滤器（仅当 framework.csrf.enabled=true 时注册）
     * 合法来源白名单复用 cors.allowed-origins
     */
    @Bean
    @ConditionalOnProperty(name = "framework.csrf.enabled", havingValue = "true", matchIfMissing = true)
    public FilterRegistrationBean<CsrfFilter> csrfFilter() {
        ApplicationProperties.CsrfConfig csrfConfig = applicationProperties.getCsrf();
        ApplicationProperties.CorsConfig corsConfig = applicationProperties.getCors();
        FilterRegistrationBean<CsrfFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new CsrfFilter(corsConfig.getAllowedOrigins(), csrfConfig.getExcludePaths()));
        bean.addUrlPatterns("/*");
        bean.setOrder(0);
        bean.setAsyncSupported(true);
        return bean;
    }

    /**
     * MCP PAT 请求作用域身份解析（仅当 auth.mcp-token.enabled=true 时注册）。
     */
    @Bean
    @ConditionalOnProperty(name = "auth.mcp-token.enabled", havingValue = "true")
    public FilterRegistrationBean<McpAccessTokenAuthenticationFilter> mcpAccessTokenAuthenticationFilter(
            McpAccessTokenManager mcpAccessTokenManager) {
        FilterRegistrationBean<McpAccessTokenAuthenticationFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new McpAccessTokenAuthenticationFilter(mcpAccessTokenManager));
        bean.addUrlPatterns("/*");
        bean.setOrder(2);
        bean.setAsyncSupported(true);
        return bean;
    }

    /**
     * 安全响应头过滤器
     */
    @Bean
    public FilterRegistrationBean<SecurityHeadersFilter> securityHeadersFilter() {
        FilterRegistrationBean<SecurityHeadersFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new SecurityHeadersFilter(applicationProperties.getSecurityHeaders()));
        bean.addUrlPatterns("/*");
        bean.setOrder(1);
        bean.setAsyncSupported(true);
        return bean;
    }

    /**
     * M2M Bearer JWT 身份解析（仅当 auth.m2m.enabled=true 时注册）。
     */
    @Bean
    @ConditionalOnProperty(name = "auth.m2m.enabled", havingValue = "true")
    public FilterRegistrationBean<JwtAuthenticationFilter> jwtAuthenticationFilter(
            JwtTokenService jwtTokenService, AuthProperties authProperties) {
        FilterRegistrationBean<JwtAuthenticationFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new JwtAuthenticationFilter(
                jwtTokenService, authProperties.getM2m().getResourcePathPrefix()));
        bean.addUrlPatterns("/*");
        bean.setOrder(3);
        bean.setAsyncSupported(true);
        return bean;
    }

    /**
     * XSS 防护过滤器（仅当 framework.xss.enabled=true 时注册）
     */
    @Bean
    @ConditionalOnProperty(name = "framework.xss.enabled", havingValue = "true", matchIfMissing = true)
    public FilterRegistrationBean<XssFilter> xssFilter() {
        ApplicationProperties.XssConfig xssConfig = applicationProperties.getXss();
        FilterRegistrationBean<XssFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new XssFilter(xssConfig.getExcludePaths()));
        bean.addUrlPatterns("/*");
        bean.setOrder(4);
        bean.setAsyncSupported(true);
        return bean;
    }

    /**
     * 请求速率限制过滤器（仅当 framework.rate-limit.enabled=true 时注册）
     */
    @Bean
    @ConditionalOnProperty(name = "framework.rate-limit.enabled", havingValue = "true", matchIfMissing = true)
    public FilterRegistrationBean<RateLimitFilter> rateLimitFilter() {
        ApplicationProperties.RateLimitConfig rlConfig = applicationProperties.getRateLimit();
        FilterRegistrationBean<RateLimitFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new RateLimitFilter(rlConfig.getDefaultLimit(),
                rlConfig.getLoginLimit(), rlConfig.getSmsLimit(), cacheRedisTemplate,
                rlConfig.isTrustForwardedHeaders()));
        bean.addUrlPatterns("/*");
        bean.setOrder(5);
        bean.setAsyncSupported(true);
        return bean;
    }

    /**
     * PUT 表单内容过滤器
     */
    @Bean("httpPutFormContentFilter")
    public FilterRegistrationBean<FormContentFilter> httpPutFormContentFilter() {
        FilterRegistrationBean<FormContentFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new FormContentFilter());
        bean.setAsyncSupported(true);
        bean.addUrlPatterns("/*");
        bean.setOrder(6);
        return bean;
    }
}
