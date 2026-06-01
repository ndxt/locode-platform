package net.locode.platform.config;

import com.alibaba.fastjson2.JSONReader;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.support.config.FastJsonConfig;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import org.jetbrains.annotations.NotNull;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationContextAware;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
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
@Configuration
public class PlatformWebMvcConfigurer implements WebMvcConfigurer, ApplicationContextAware {

    @Autowired
    private ApplicationProperties applicationProperties;

    private FastJsonHttpMessageConverter jsonHttpMessageConverter;

    @Override
    public void addCorsMappings(@NotNull CorsRegistry registry) {
        ApplicationProperties.CorsConfig cors = applicationProperties.getCors();
        if (!cors.isEnabled()) {
            return;
        }
        String[] origins = cors.getAllowedOrigins().toArray(new String[0]);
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
        if (this.jsonHttpMessageConverter == null) {
            this.jsonHttpMessageConverter = createFastJsonHttpMessageConverter();
        }
        converters.add(0, jsonHttpMessageConverter);
    }

    @Override
    public void setApplicationContext(@NotNull ApplicationContext applicationContext) throws BeansException {
        if (this.jsonHttpMessageConverter == null) {
            this.jsonHttpMessageConverter = createFastJsonHttpMessageConverter();
        }

        RequestMappingHandlerAdapter requestMappingHandlerAdapter =
            applicationContext.getBean(RequestMappingHandlerAdapter.class);

        List<HandlerMethodReturnValueHandler> sortedHandlers = new ArrayList<>(20);
        List<HandlerMethodReturnValueHandler> defaultHandlers = requestMappingHandlerAdapter.getReturnValueHandlers();

        // 将 WrapUpResponseBodyReturnValueHandler 放在最前面，提高 @WrapUpResponseBody 注解的处理性能
        sortedHandlers.add(new WrapUpResponseBodyReturnValueHandler(this.jsonHttpMessageConverter));
        if (defaultHandlers != null) {
            sortedHandlers.addAll(defaultHandlers);
        }
        requestMappingHandlerAdapter.setReturnValueHandlers(sortedHandlers);
    }

    private static FastJsonHttpMessageConverter createFastJsonHttpMessageConverter() {
        FastJsonHttpMessageConverter converter = new FastJsonHttpMessageConverter();

        List<MediaType> supportedMediaTypes = new ArrayList<>();
        supportedMediaTypes.add(MediaType.APPLICATION_JSON);
        converter.setSupportedMediaTypes(supportedMediaTypes);

        FastJsonConfig config = new FastJsonConfig();
        config.setReaderFeatures(JSONReader.Feature.AllowUnQuotedFieldNames);
        config.setWriterFeatures(JSONWriter.Feature.WriteEnumsUsingName, JSONWriter.Feature.IgnoreNonFieldGetter);
        config.setDateFormat("yyyy-MM-dd HH:mm:ss");
        converter.setFastJsonConfig(config);

        return converter;
    }
}
