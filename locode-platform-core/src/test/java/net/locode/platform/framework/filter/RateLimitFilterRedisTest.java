package net.locode.platform.framework.filter;

import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.FileSystemResource;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Duration;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** 显式传入 locode.test.redis.config 指向 application.yaml 后运行，使用独立随机用户键。 */
@EnabledIfSystemProperty(named = "locode.test.redis.config", matches = ".+")
class RateLimitFilterRedisTest {

    private static final String PATH = "/apis/flow/define/recycle";
    private static LettuceConnectionFactory connectionFactory;
    private static StringRedisTemplate redisTemplate;
    private String userCode;
    private String key;

    @BeforeAll
    static void connectRedis() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new FileSystemResource(System.getProperty("locode.test.redis.config")));
        Properties config = yaml.getObject();
        Assertions.assertNotNull(config);
        String prefix = "framework.cache-redis.";
        RedisStandaloneConfiguration redis = new RedisStandaloneConfiguration(
                config.getProperty(prefix + "host"),
                Integer.parseInt(config.getProperty(prefix + "port")));
        redis.setDatabase(Integer.parseInt(config.getProperty(prefix + "database", "0")));
        String password = config.getProperty(prefix + "password");
        if (password != null && !password.isBlank()) {
            redis.setPassword(RedisPassword.of(SecurityOptUtils.decodeSecurityString(password)));
        }
        connectionFactory = new LettuceConnectionFactory(redis);
        connectionFactory.afterPropertiesSet();
        redisTemplate = new StringRedisTemplate(connectionFactory);
    }

    @BeforeEach
    void createIsolatedIdentity() {
        userCode = "rate-limit-test-" + UUID.randomUUID();
        key = "rate_limit:u:" + userCode + ":" + PATH;
    }

    @AfterEach
    void removeTestCounter() {
        redisTemplate.delete(key);
    }

    @AfterAll
    static void disconnectRedis() {
        if (connectionFactory != null) connectionFactory.destroy();
    }

    @Test
    void firstRequestCreatesCounterWithExpiry() throws Exception {
        Assertions.assertEquals(200, request().getStatus());
        Assertions.assertEquals("1", redisTemplate.opsForValue().get(key));
        assertExpiryWithin(60);
    }

    @Test
    void repairsCounterWithoutExpiryWhileKeepingCurrentRateLimit() throws Exception {
        redisTemplate.opsForValue().set(key, "140");
        Assertions.assertEquals(-1L, redisTemplate.getExpire(key, TimeUnit.SECONDS));

        MockHttpServletResponse response = request();

        Assertions.assertEquals(429, response.getStatus());
        Assertions.assertTrue(response.getContentAsString().contains("请求过于频繁"));
        Assertions.assertEquals("141", redisTemplate.opsForValue().get(key));
        assertExpiryWithin(60);
    }

    @Test
    void laterRequestsDoNotExtendExistingWindow() throws Exception {
        redisTemplate.opsForValue().set(key, "5", Duration.ofSeconds(20));

        Assertions.assertEquals(200, request().getStatus());

        Assertions.assertEquals("6", redisTemplate.opsForValue().get(key));
        assertExpiryWithin(20);
    }

    @Test
    void readOnlyRequestsBypassLimitWithoutCounting() throws Exception {
        redisTemplate.opsForValue().set(key, "140");
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", PATH);
        request.getSession().setAttribute("userInfo", user);
        MockHttpServletResponse response = new MockHttpServletResponse();
        new RateLimitFilter(100, 10, 1, redisTemplate)
                .doFilter(request, response, new MockFilterChain());
        // 只读请求不计入限流：编辑器批量只读操作（发布后的结构刷新/diff 扫描）不得被 429 打断。
        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals("140", redisTemplate.opsForValue().get(key));
    }

    private MockHttpServletResponse request() throws Exception {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", PATH);
        request.getSession().setAttribute("userInfo", user);
        MockHttpServletResponse response = new MockHttpServletResponse();
        new RateLimitFilter(100, 10, 1, redisTemplate)
                .doFilter(request, response, new MockFilterChain());
        return response;
    }

    private void assertExpiryWithin(long seconds) {
        Long ttl = redisTemplate.getExpire(key, TimeUnit.SECONDS);
        Assertions.assertNotNull(ttl);
        Assertions.assertTrue(ttl > 0 && ttl <= seconds, "Unexpected counter TTL: " + ttl);
    }
}
