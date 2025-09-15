package net.locode.platform.config;

import org.springframework.beans.BeansException;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationContextAware;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

/**
 * Created by codefan on 17-7-18.
 */
@Configuration
@EnableWebMvc
@ComponentScan(basePackages = "net.locode.platform")
public class SpringMvcApplicationConfig implements ApplicationContextAware {

    @Override
    public void setApplicationContext(@SuppressWarnings("NullableProblems") ApplicationContext applicationContext) throws BeansException {
        MvcConfigUtil.setApplicationContext(applicationContext, MvcConfigUtil.fastJsonHttpMessageConverter());
    }

}
