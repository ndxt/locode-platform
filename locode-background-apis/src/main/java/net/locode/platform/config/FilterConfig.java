package net.locode.platform.config;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.filter.FormContentFilter;

/**
 * 过滤器bean配置类
 * <p>
 * 注意：CharacterEncodingFilter 和 HiddenHttpMethodFilter 已由 Spring Boot 自动配置，
 * 无需手动注册（通过 server.servlet.encoding 和 spring.mvc.hiddenmethod.filter 配置）。
 */
@Configuration
public class FilterConfig {

    @Bean("httpPutFormContentFilter")
    public FilterRegistrationBean<FormContentFilter> httpPutFormContentFilter(){
        FilterRegistrationBean<FormContentFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new FormContentFilter());
        bean.setAsyncSupported(true);
        bean.addUrlPatterns("/*");
        return bean;
    }
}
