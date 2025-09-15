package net.locode.platform.config;

import com.alibaba.fastjson2.support.spring6.data.redis.GenericFastJsonRedisSerializer;
import com.centit.support.security.SecurityOptUtils;
import com.codefans.training.framework.session.CentitSessionRedisRepo;
import com.codefans.training.framework.session.CentitSessionRepo;
import com.codefans.training.framework.session.SmartHttpSessionResolver;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.serializer.RedisSerializer;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;
import org.springframework.session.data.redis.config.annotation.web.http.EnableRedisIndexedHttpSession;

/**
 * Created by zou_wy on 2017/6/14.
 */
@Configuration
@EnableRedisIndexedHttpSession(maxInactiveIntervalInSeconds = 7200)
public class RedisSessionPersistenceConfig {
    //private Logger logger = LoggerFactory.getLogger(RedisSessionPersistenceConfig.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Bean
    public SmartHttpSessionResolver smartHttpSessionStrategy(){
        return new SmartHttpSessionResolver(
                applicationProperties.getSession().isCookieFist(),
                applicationProperties.getSession().getCookiePath(),
                applicationProperties.getSession().isAddAccessToken());
    }

    @Bean
    public RedisConnectionFactory redisConnectionFactory() {
        RedisStandaloneConfiguration configuration =
            new RedisStandaloneConfiguration(applicationProperties.getRedis().getHost(), applicationProperties.getRedis().getPort());
        configuration.setDatabase(applicationProperties.getRedis().getDatabase());
        if(StringUtils.isNotBlank(applicationProperties.getRedis().getPassword())){
            configuration.setPassword(RedisPassword.of(
                    SecurityOptUtils.decodeSecurityString(applicationProperties.getRedis().getPassword())));
        }
        return new LettuceConnectionFactory(configuration);
    }

    @Bean
    public CentitSessionRepo centitSessionRepo(
            @Autowired RedisIndexedSessionRepository sessionRepository){
        return new CentitSessionRedisRepo(sessionRepository);
    }

    @Bean("springSessionDefaultRedisSerializer")
    public RedisSerializer<Object> redisSerializer() {
        return new GenericFastJsonRedisSerializer();
    }

}
