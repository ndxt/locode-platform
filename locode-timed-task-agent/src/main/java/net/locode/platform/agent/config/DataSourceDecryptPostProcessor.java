package net.locode.platform.agent.config;

import com.centit.support.security.SecurityOptUtils;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

import java.util.HashMap;
import java.util.Map;

/**
 * 在 Spring Boot 启动早期，将 framework.jdbc 中加密的 username/password 解密后
 * 注入到 spring.datasource.username / spring.datasource.password，
 * 使 Spring Boot 自动配置的 DataSource 能直接使用明文连接数据库。
 */
public class DataSourceDecryptPostProcessor implements EnvironmentPostProcessor {

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        String username = environment.getProperty("framework.jdbc.username");
        String password = environment.getProperty("framework.jdbc.password");

        Map<String, Object> decryptedProps = new HashMap<>();
        if (username != null) {
            decryptedProps.put("spring.datasource.username", SecurityOptUtils.decodeSecurityString(username));
        }
        if (password != null) {
            decryptedProps.put("spring.datasource.password", SecurityOptUtils.decodeSecurityString(password));
        }

        if (!decryptedProps.isEmpty()) {
            environment.getPropertySources().addFirst(
                new MapPropertySource("decryptedDatasourceProperties", decryptedProps)
            );
        }
    }
}
