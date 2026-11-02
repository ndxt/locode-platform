package net.locode.platform.agent.config;

import com.alibaba.fastjson2.support.spring6.data.redis.GenericFastJsonRedisSerializer;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.config.ApplicationProperties;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.serializer.RedisSerializer;
import org.springframework.session.data.redis.config.annotation.web.http.EnableRedisIndexedHttpSession;

/** Shared core managers require the same indexed session store as the API process. */
@Configuration
@ConditionalOnProperty(prefix = "framework.session-redis", name = "enabled", havingValue = "true", matchIfMissing = true)
@EnableRedisIndexedHttpSession(maxInactiveIntervalInSeconds = 7200)
public class TaskSessionConfig {
    @Bean
    public RedisConnectionFactory redisConnectionFactory(ApplicationProperties properties) {
        var config = properties.getSessionRedis();
        var redis = new RedisStandaloneConfiguration(config.getHost(), config.getPort());
        redis.setDatabase(config.getDatabase());
        if (StringUtils.isNotBlank(config.getPassword()))
            redis.setPassword(RedisPassword.of(SecurityOptUtils.decodeSecurityString(config.getPassword())));
        return new LettuceConnectionFactory(redis);
    }

    @Bean("sessionRedisTemplate")
    public StringRedisTemplate sessionRedisTemplate(@Qualifier("redisConnectionFactory") RedisConnectionFactory factory) {
        return new StringRedisTemplate(factory);
    }

    @Bean("springSessionDefaultRedisSerializer")
    public RedisSerializer<Object> redisSerializer() { return new GenericFastJsonRedisSerializer(); }
}
