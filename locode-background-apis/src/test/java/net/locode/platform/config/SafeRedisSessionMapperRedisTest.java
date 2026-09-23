package net.locode.platform.config;

import com.alibaba.fastjson2.support.spring6.data.redis.GenericFastJsonRedisSerializer;
import com.centit.support.security.SecurityOptUtils;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.FileSystemResource;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.data.redis.serializer.RedisSerializer;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;

/** Opt-in real Redis checks, using only a random namespace and no existing login sessions. */
@EnabledIfSystemProperty(named = "locode.test.redis.config", matches = ".+")
class SafeRedisSessionMapperRedisTest {
    private static LettuceConnectionFactory factory;
    private static RedisTemplate<String, Object> redis;
    private static final String NAMESPACE = "locode:test:session-mapper:" + UUID.randomUUID();

    @BeforeAll
    static void connect() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new FileSystemResource(System.getProperty("locode.test.redis.config")));
        Properties properties = yaml.getObject();
        Assertions.assertNotNull(properties);
        String prefix = "framework.session-redis.";
        RedisStandaloneConfiguration config = new RedisStandaloneConfiguration(
                properties.getProperty(prefix + "host"), Integer.parseInt(properties.getProperty(prefix + "port")));
        config.setDatabase(Integer.parseInt(properties.getProperty(prefix + "database")));
        String password = properties.getProperty(prefix + "password");
        if (password != null && !password.isBlank()) {
            config.setPassword(RedisPassword.of(SecurityOptUtils.decodeSecurityString(password)));
        }
        factory = new LettuceConnectionFactory(config);
        factory.afterPropertiesSet();
        redis = new RedisTemplate<>();
        redis.setConnectionFactory(factory);
        redis.setKeySerializer(RedisSerializer.string());
        redis.setHashKeySerializer(RedisSerializer.string());
        redis.setValueSerializer(new GenericFastJsonRedisSerializer());
        redis.setHashValueSerializer(new GenericFastJsonRedisSerializer());
        redis.afterPropertiesSet();
    }

    @AfterAll
    static void cleanup() {
        try {
            if (redis != null) {
                ArrayList<String> keys = new ArrayList<>();
                try (var cursor = redis.scan(ScanOptions.scanOptions().match(NAMESPACE + ":*").count(100).build())) {
                    cursor.forEachRemaining(keys::add);
                }
                if (!keys.isEmpty()) redis.delete(keys);
            }
        } finally {
            if (factory != null) factory.destroy();
        }
    }

    @Test
    void brokenIndexedSessionDoesNotBlockOtherSessionsAndConcurrentRepairIsPreserved() {
        RedisIndexedSessionRepository repository = new RedisIndexedSessionRepository(redis);
        repository.setRedisKeyNamespace(NAMESPACE);
        repository.setRedisSessionMapper(new SafeRedisSessionMapper(redis, NAMESPACE));
        var valid = repository.createSession();
        valid.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, "acceptance-user");
        repository.save(valid);
        var broken = repository.createSession();
        broken.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, "acceptance-user");
        repository.save(broken);
        String brokenKey = NAMESPACE + ":sessions:" + broken.getId();
        redis.opsForHash().delete(brokenKey, "creationTime");
        Assertions.assertThrows(IllegalStateException.class, () -> new org.springframework.session.data.redis.RedisSessionMapper()
                .apply(broken.getId(), (Map) redis.opsForHash().entries(brokenKey)));
        var sessions = repository.findByPrincipalName("acceptance-user");
        Assertions.assertEquals(Set.of(valid.getId()), sessions.keySet());
        Assertions.assertFalse(redis.hasKey(brokenKey));
        Assertions.assertNotNull(repository.findById(valid.getId()));

        String validKey = NAMESPACE + ":sessions:" + valid.getId();
        var validHash = redis.opsForHash().entries(validKey);
        HashMap<String, Object> staleIncomplete = new HashMap<>();
        validHash.forEach((key, value) -> staleIncomplete.put(key.toString(), value));
        staleIncomplete.remove("creationTime");
        Assertions.assertNull(new SafeRedisSessionMapper(redis, NAMESPACE).apply(valid.getId(), staleIncomplete));
        Assertions.assertEquals(validHash, redis.opsForHash().entries(validKey));
    }
}
