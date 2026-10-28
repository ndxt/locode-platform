package net.locode.platform.agent.integration;

import com.alibaba.fastjson2.support.spring6.data.redis.GenericFastJsonRedisSerializer;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.config.RedisSessionPersistenceConfig;
import net.locode.platform.config.SessionPersistenceConfig;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.framework.session.SmartHttpSessionResolver;
import net.locode.platform.framework.session.impl.SessionDataManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.beans.factory.support.AbstractBeanDefinition;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;
import org.springframework.session.data.redis.config.ConfigureRedisAction;

import java.time.Duration;

/** The task service must obtain indexed Redis sessions from its shared core dependency. */
class AgentRedisSessionConfigurationTest {

    @ParameterizedTest
    @ValueSource(strings = {"default", "true"})
    void sharedCoreSuppliesIndexedSessionsWithDefaultOrExplicitRedis(String enabled) {
        RedisConnectionFactory connectionFactory = Mockito.mock(RedisConnectionFactory.class);
        Mockito.when(connectionFactory.getConnection()).thenReturn(Mockito.mock(RedisConnection.class));
        WebApplicationContextRunner runner = new WebApplicationContextRunner()
                .withUserConfiguration(RedisSessionPersistenceConfig.class, SessionPersistenceConfig.class,
                        SessionDataManagerImpl.class)
                .withBean(ApplicationProperties.class, this::properties)
                .withBean(ConfigureRedisAction.class, () -> ConfigureRedisAction.NO_OP)
                .withBean("offlineSessionListeners", BeanPostProcessor.class, () -> new BeanPostProcessor() {
                    @Override
                    public Object postProcessBeforeInitialization(Object bean, String beanName) {
                        // Only the repository wiring is under test; never subscribe to a real Redis.
                        return bean instanceof RedisMessageListenerContainer
                                ? Mockito.mock(RedisMessageListenerContainer.class) : bean;
                    }
                })
                .withInitializer(context -> context.addBeanFactoryPostProcessor(beanFactory ->
                        ((AbstractBeanDefinition) beanFactory.getBeanDefinition("redisConnectionFactory"))
                                .setInstanceSupplier(() -> connectionFactory)));
        if (!"default".equals(enabled)) {
            runner = runner.withPropertyValues("framework.session-redis.enabled=" + enabled);
        }
        runner.run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            RedisIndexedSessionRepository repository = context.getBean(RedisIndexedSessionRepository.class);
            Assertions.assertSame(repository, context.getBean(FindByIndexNameSessionRepository.class));
            Assertions.assertNotNull(context.getBean(SessionDataManager.class));
            Assertions.assertNotNull(context.getBean(SmartHttpSessionResolver.class));
            Assertions.assertInstanceOf(GenericFastJsonRedisSerializer.class,
                    context.getBean("springSessionDefaultRedisSerializer"));
            Assertions.assertEquals(Duration.ofSeconds(7200), repository.createSession().getMaxInactiveInterval());
        });
    }

    private ApplicationProperties properties() {
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.RedisConfig redis = new ApplicationProperties.RedisConfig();
        redis.setHost("unused.invalid");
        redis.setPort(6379);
        redis.setDatabase(0);
        properties.setSessionRedis(redis);
        properties.setSession(new ApplicationProperties.SessionConfig());
        return properties;
    }
}
