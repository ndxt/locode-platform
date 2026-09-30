package net.locode.platform.config;

import com.alibaba.fastjson2.JSONReader;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.support.config.FastJsonConfig;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import org.jetbrains.annotations.NotNull;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.web.servlet.WebMvcRegistrations;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.stereotype.Component;
import org.springframework.web.method.support.HandlerMethodReturnValueHandler;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.util.ArrayList;
import java.util.List;

/**
 * 平台 WebMvc 配置
 * <p>
 * 合并了原 MvcConfigUtil、PlatformWebMvcConfigurer、SpringMvcApplicationConfig 的功能：
 * 1. 配置 FastJson 作为 JSON 消息转换器
 * 2. 注册 WrapUpResponseBodyReturnValueHandler 处理 @WrapUpResponseBody 注解
 * <p>
 * 注意：不再使用 @EnableWebMvc，保留 Spring Boot 的 WebMvc 自动配置
 */
@Component
public class PlatformWebMvcConfigurer implements WebMvcConfigurer, WebMvcRegistrations {

    @Autowired
    private ApplicationProperties applicationProperties;

    private FastJsonHttpMessageConverter jsonHttpMessageConverter;

    @Override
    public void addCorsMappings(@NotNull CorsRegistry registry) {
        ApplicationProperties.CorsConfig cors = applicationProperties.getCors();
        if (!cors.isEnabled()) {
            return;
        }
        String[] origins = cors.getAllowedOrigins().toArray(String[]::new);
        String[] methods = cors.getAllowedMethods().split(",");
        registry.addMapping("/**")
            .allowedOriginPatterns(origins)
            .allowedMethods(methods)
            .allowedHeaders(cors.getAllowedHeaders())
            .allowCredentials(cors.isAllowCredentials())
            .maxAge(cors.getMaxAge());
    }

    @Override
    public void configureMessageConverters(@NotNull List<HttpMessageConverter<?>> converters) {
        converters.add(0, getJsonHttpMessageConverter());
    }

    @Override
    public RequestMappingHandlerAdapter getRequestMappingHandlerAdapter() {
        return new RequestMappingHandlerAdapter() {
            @Override
            public void afterPropertiesSet() {
                super.afterPropertiesSet();
                prependWrapUpResponseBodyReturnValueHandler(this);
            }
        };
    }

    private void prependWrapUpResponseBodyReturnValueHandler(RequestMappingHandlerAdapter requestMappingHandlerAdapter) {
        List<HandlerMethodReturnValueHandler> defaultHandlers = requestMappingHandlerAdapter.getReturnValueHandlers();
        List<HandlerMethodReturnValueHandler> sortedHandlers =
            new ArrayList<>(defaultHandlers == null ? 1 : defaultHandlers.size() + 1);

        // 将 WrapUpResponseBodyReturnValueHandler 放在最前面，避免 String/Map 等返回值先被默认处理器消费
        sortedHandlers.add(new WrapUpResponseBodyReturnValueHandler(getJsonHttpMessageConverter()));
        if (defaultHandlers != null) {
            sortedHandlers.addAll(defaultHandlers);
        }
        requestMappingHandlerAdapter.setReturnValueHandlers(sortedHandlers);
    }

    private FastJsonHttpMessageConverter getJsonHttpMessageConverter() {
        if (this.jsonHttpMessageConverter == null) {
            this.jsonHttpMessageConverter = createFastJsonHttpMessageConverter();
        }
        return this.jsonHttpMessageConverter;
    }

    private static FastJsonHttpMessageConverter createFastJsonHttpMessageConverter() {
        FastJsonHttpMessageConverter converter = new FastJsonHttpMessageConverter();

        List<MediaType> supportedMediaTypes = new ArrayList<>();
        supportedMediaTypes.add(MediaType.APPLICATION_JSON);
        converter.setSupportedMediaTypes(supportedMediaTypes);

        FastJsonConfig config = new FastJsonConfig();
        config.setReaderFeatures(JSONReader.Feature.AllowUnQuotedFieldNames);
        config.setWriterFeatures(JSONWriter.Feature.WriteEnumsUsingName,
                JSONWriter.Feature.IgnoreNonFieldGetter, JSONWriter.Feature.WriteMapNullValue);
        config.setDateFormat("yyyy-MM-dd HH:mm:ss");
        converter.setFastJsonConfig(config);

        return converter;
    }
}
