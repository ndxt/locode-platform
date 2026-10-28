package net.locode.platform.config;

import net.locode.platform.framework.session.SmartHttpSessionResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SessionPersistenceConfig {

    @Bean
    public SmartHttpSessionResolver smartHttpSessionStrategy(ApplicationProperties applicationProperties) {
        ApplicationProperties.SessionConfig sessionConfig = applicationProperties.getSession();
        return new SmartHttpSessionResolver(
                sessionConfig.isCookieFist(),
                sessionConfig.getCookiePath(),
                sessionConfig.isCookieHttpOnly(),
                sessionConfig.isCookieSecure(),
                sessionConfig.getCookieSameSite());
    }
}
