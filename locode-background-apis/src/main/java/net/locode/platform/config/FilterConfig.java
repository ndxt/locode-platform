package net.locode.platform.config;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.filter.CharacterEncodingFilter;
import org.springframework.web.filter.FormContentFilter;
import org.springframework.web.filter.HiddenHttpMethodFilter;

import java.util.HashMap;
import java.util.Map;

/**
 * 过滤器bean配置类
 */
@Configuration
public class FilterConfig {
    @Bean("encodingFilter")
    public FilterRegistrationBean<CharacterEncodingFilter> encodingFilter(){
        FilterRegistrationBean<CharacterEncodingFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new CharacterEncodingFilter());
        bean.setAsyncSupported(true);
        bean.addUrlPatterns("/*");
        Map<String, String> params = new HashMap<>();
        params.put("encoding", "UTF-8");
        params.put("forceEncoding", "true");
        bean.setInitParameters(params);
        return bean;
    }

    @Bean("hiddenHttpMethodFilter")
    public FilterRegistrationBean<HiddenHttpMethodFilter> hiddenHttpMethodFilter(){
        FilterRegistrationBean<HiddenHttpMethodFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new HiddenHttpMethodFilter());
        bean.setAsyncSupported(true);
        bean.addUrlPatterns("/*");
        return bean;
    }

    /*@Bean("requestThreadLocalFilter")
    public FilterRegistrationBean<RequestThreadLocalFilter> requestThreadLocalFilter(){
        FilterRegistrationBean<RequestThreadLocalFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new RequestThreadLocalFilter());
        bean.setAsyncSupported(true);
        bean.addUrlPatterns("/*");
        return bean;
    }*/

    @Bean("httpPutFormContentFilter")
    public FilterRegistrationBean<FormContentFilter> httpPutFormContentFilter(){
        FilterRegistrationBean<FormContentFilter> bean = new FilterRegistrationBean<>();
        bean.setFilter(new FormContentFilter());
        bean.setAsyncSupported(true);
        bean.addUrlPatterns("/*");
        return bean;
    }

  /*  @Bean
    public CorsFilter corsFilter() {
        CorsConfiguration config = new CorsConfiguration();

        // 允许的域名，可以使用通配符模式
        config.addAllowedOriginPattern("*");
        // 允许的请求头
        config.addAllowedHeader("*");
        // 允许的请求方法
        config.addAllowedMethod("*");
        // 允许携带凭证信息（cookies等）
        config.setAllowCredentials(true);
        // 预检请求的有效期，单位为秒
        config.setMaxAge(86400L); // 24小时

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);

        return new CorsFilter(source);
    }*/
}
