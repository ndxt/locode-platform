package net.locode.platform.config;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;

class RedisCacheConfigurationTest {
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(SystemBeanConfig.class, FilterConfig.class)
            .withBean(ApplicationProperties.class, () -> {
                ApplicationProperties properties = new ApplicationProperties();
                var redis = new ApplicationProperties.RedisConfig();
                redis.setHost("localhost");
                redis.setPort(65534);
                redis.setDatabase(0);
                properties.setCacheRedis(redis);
                return properties;
            })
            .withPropertyValues("framework.csrf.enabled=false", "framework.xss.enabled=false",
                    "framework.rate-limit.enabled=false", "auth.mcp-token.enabled=false")
            .withInitializer(context -> context.addBeanFactoryPostProcessor(factory -> {
                var registry = (DefaultListableBeanFactory) factory;
                for (String name : new String[]{"passwordEncoder", "emailMessageSender", "dataSource",
                        "transactionManager", "fileStore", "messageSource"}) {
                    registry.removeBeanDefinition(name);
                }
            }));

    @Test
    void disabledCacheAndLimiterStartWithoutRedisBean() {
        runner.withPropertyValues("framework.cache-redis.enabled=false").run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            Assertions.assertFalse(context.containsBean("cacheRedisTemplate"));
            Assertions.assertFalse(context.containsBean("rateLimitFilter"));
            Assertions.assertTrue(context.containsBean("securityHeadersFilter"));
        });
    }

    @Test
    void cacheIsEnabledByDefaultAndWhenExplicitlyEnabled() {
        for (String[] properties : new String[][]{{}, {"framework.cache-redis.enabled=true"}}) {
            runner.withPropertyValues(properties).run(context -> {
                Assertions.assertNull(context.getStartupFailure());
                var template = context.getBean("cacheRedisTemplate", StringRedisTemplate.class);
                Assertions.assertNotNull(template.getConnectionFactory());
                Assertions.assertFalse(context.containsBean("rateLimitFilter"));
                ((LettuceConnectionFactory) template.getConnectionFactory()).destroy();
            });
        }
    }

    @Test
    void disabledCacheAlsoDisablesEnabledLimiter() {
        runner.withPropertyValues("framework.cache-redis.enabled=false", "framework.rate-limit.enabled=true")
                .run(context -> {
                    Assertions.assertNull(context.getStartupFailure());
                    Assertions.assertFalse(context.containsBean("cacheRedisTemplate"));
                    Assertions.assertFalse(context.containsBean("rateLimitFilter"));
                    Assertions.assertTrue(context.containsBean("securityHeadersFilter"));
                });
    }

    @Test
    void enabledCacheAndLimiterRegisterRedisBackedLimiter() {
        runner.withPropertyValues("framework.cache-redis.enabled=true", "framework.rate-limit.enabled=true")
                .run(context -> {
                    Assertions.assertNull(context.getStartupFailure());
                    Assertions.assertTrue(context.containsBean("rateLimitFilter"));
                    var template = context.getBean("cacheRedisTemplate", StringRedisTemplate.class);
                    Assertions.assertNotNull(template.getConnectionFactory());
                    ((LettuceConnectionFactory) template.getConnectionFactory()).destroy();
                });
    }
}
