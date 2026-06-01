package net.locode.platform.config;

import com.alibaba.fastjson2.support.spring6.data.redis.GenericFastJsonRedisSerializer;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.framework.session.SmartHttpSessionResolver;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.serializer.RedisSerializer;
import org.springframework.session.data.redis.config.annotation.web.http.EnableRedisIndexedHttpSession;

/**
 * Created by codefan@sina.com on 2017/6/14.
 */
@Configuration
@EnableRedisIndexedHttpSession(maxInactiveIntervalInSeconds = 7200)
public class RedisSessionPersistenceConfig {
    //private Logger logger = LoggerFactory.getLogger(RedisSessionPersistenceConfig.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Bean
    public SmartHttpSessionResolver smartHttpSessionStrategy(){
        ApplicationProperties.SessionConfig sessionConfig = applicationProperties.getSession();
        return new SmartHttpSessionResolver(
                sessionConfig.isCookieFist(),
                sessionConfig.getCookiePath(),
                sessionConfig.isAddAccessToken(),
                sessionConfig.isCookieHttpOnly(),
                sessionConfig.isCookieSecure(),
                sessionConfig.getCookieSameSite());
    }

    @Bean
    public RedisConnectionFactory redisConnectionFactory() {
        RedisStandaloneConfiguration configuration =
            new RedisStandaloneConfiguration(applicationProperties.getSessionRedis().getHost(),
                    applicationProperties.getSessionRedis().getPort());
        configuration.setDatabase(applicationProperties.getSessionRedis().getDatabase());
        if(StringUtils.isNotBlank(applicationProperties.getSessionRedis().getPassword())){
            configuration.setPassword(RedisPassword.of(
                    SecurityOptUtils.decodeSecurityString(applicationProperties.getSessionRedis().getPassword())));
        }
        return new LettuceConnectionFactory(configuration);
    }

    @Bean("springSessionDefaultRedisSerializer")
    public RedisSerializer<Object> redisSerializer() {
        return new GenericFastJsonRedisSerializer();
    }

    /**
     * 缓存用 StringRedisTemplate，连接 cache-redis（database:3）
     * 用于速率限制等缓存操作
     */
    @Bean
    public StringRedisTemplate stringRedisTemplate() {
        RedisStandaloneConfiguration configuration = new RedisStandaloneConfiguration(
                applicationProperties.getCacheRedis().getHost(),
                applicationProperties.getCacheRedis().getPort());
        configuration.setDatabase(applicationProperties.getCacheRedis().getDatabase());
        if (StringUtils.isNotBlank(applicationProperties.getCacheRedis().getPassword())) {
            configuration.setPassword(RedisPassword.of(
                    SecurityOptUtils.decodeSecurityString(applicationProperties.getCacheRedis().getPassword())));
        }
        LettuceConnectionFactory factory = new LettuceConnectionFactory(configuration);
        factory.afterPropertiesSet();
        return new StringRedisTemplate(factory);
    }

}
