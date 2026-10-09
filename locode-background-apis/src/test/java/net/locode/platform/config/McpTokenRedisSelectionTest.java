package net.locode.platform.config;

import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import net.locode.platform.framework.mcptoken.impl.RedisMcpAccessTokenStore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;

class McpTokenRedisSelectionTest {

    @Test
    void shippedConfigurationsKeepSessionsAndTokensInRedis() throws IOException {
        YamlPropertySourceLoader loader = new YamlPropertySourceLoader();
        for (String resource : new String[]{"application.yaml", "application-local-mysql.yaml",
                "application-local-h2.yaml"}) {
            boolean redisEnabled = false;
            for (PropertySource<?> source : loader.load(resource, new ClassPathResource(resource))) {
                if (Boolean.TRUE.equals(source.getProperty("framework.session-redis.enabled"))) {
                    redisEnabled = true;
                }
            }
            Assertions.assertTrue(redisEnabled, resource + " must not switch sessions or MCP tokens to H2");
        }
    }

    @Test
    void redisPatUsesSessionTemplateEvenWhenCacheRedisIsDisabled() {
        StringRedisTemplate sessionTemplate = Mockito.mock(StringRedisTemplate.class);
        StringRedisTemplate cacheTemplate = Mockito.mock(StringRedisTemplate.class);
        ApplicationContextRunner runner = new ApplicationContextRunner()
                .withUserConfiguration(RedisMcpAccessTokenStore.class)
                .withBean(AuthProperties.class, AuthProperties::new)
                .withBean("sessionRedisTemplate", StringRedisTemplate.class, () -> sessionTemplate)
                .withPropertyValues("auth.mcp-token.enabled=true", "framework.cache-redis.enabled=false");

        for (String[] properties : new String[][]{{}, {"framework.session-redis.enabled=true"}}) {
            runner.withPropertyValues(properties).run(context -> {
                Assertions.assertNull(context.getStartupFailure());
                McpAccessTokenStore store = context.getBean(McpAccessTokenStore.class);
                Assertions.assertSame(sessionTemplate, ReflectionTestUtils.getField(store, "redisTemplate"));
                Assertions.assertFalse(context.containsBean("cacheRedisTemplate"));
            });
        }
        runner.withBean("cacheRedisTemplate", StringRedisTemplate.class, () -> cacheTemplate).run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            Assertions.assertSame(sessionTemplate, ReflectionTestUtils.getField(
                    context.getBean(McpAccessTokenStore.class), "redisTemplate"));
        });
        runner.withPropertyValues("framework.session-redis.enabled=false").run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            Assertions.assertTrue(context.getBeansOfType(RedisMcpAccessTokenStore.class).isEmpty());
        });
        runner.withPropertyValues("auth.mcp-token.enabled=false").run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            Assertions.assertTrue(context.getBeansOfType(McpAccessTokenStore.class).isEmpty());
        });
    }

    @Test
    void sessionTemplateSharesSessionConnectionSettings() {
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.RedisConfig sessionRedis = new ApplicationProperties.RedisConfig();
        sessionRedis.setHost("session-host");
        sessionRedis.setPort(6379);
        sessionRedis.setDatabase(6);
        properties.setSessionRedis(sessionRedis);
        ApplicationProperties.RedisConfig cacheRedis = new ApplicationProperties.RedisConfig();
        cacheRedis.setHost("cache-host");
        cacheRedis.setPort(6380);
        cacheRedis.setDatabase(3);
        properties.setCacheRedis(cacheRedis);

        RedisSessionPersistenceConfig configuration = new RedisSessionPersistenceConfig();
        ReflectionTestUtils.setField(configuration, "applicationProperties", properties);
        LettuceConnectionFactory factory = (LettuceConnectionFactory) configuration.redisConnectionFactory();
        try {
            StringRedisTemplate template = configuration.sessionRedisTemplate(factory);
            Assertions.assertSame(factory, template.getConnectionFactory());
            Assertions.assertEquals("session-host", factory.getHostName());
            Assertions.assertEquals(6379, factory.getPort());
            Assertions.assertEquals(6, factory.getDatabase());
        } finally {
            factory.destroy();
        }
    }
}
