package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;

/** 仅连接明确指定的本机隔离 Redis，不访问部署环境。 */
@EnabledIfEnvironmentVariable(named = "LOCODE_TEST_REDIS_PORT", matches = "[0-9]+")
class PasswordChangeChallengeRedisTest {
    private static LettuceConnectionFactory factory;
    private static StringRedisTemplate redis;
    private CurrentUserPasswordManagerImpl manager;
    private final List<String> keys = new ArrayList<>();

    @BeforeAll
    static void connect() {
        factory = new LettuceConnectionFactory("127.0.0.1", Integer.parseInt(System.getenv("LOCODE_TEST_REDIS_PORT")));
        factory.afterPropertiesSet();
        redis = new StringRedisTemplate(factory);
    }

    @AfterAll
    static void disconnect() { factory.destroy(); }

    @BeforeEach
    void setUp() { manager = new CurrentUserPasswordManagerImpl(redis, null, null, true, Clock.systemUTC()); }

    @AfterEach
    void cleanup() { keys.forEach(redis::delete); }

    private String issue(MockHttpServletRequest request) {
        manager.issuePasswordChangeChallenge(request, "fixture-user");
        String key = "locode:auth:password-change:" + request.getSession().getAttribute("passwordChangeChallenge");
        keys.add(key);
        return key;
    }

    @Test
    void grantIsBoundToSessionAndContainsOnlyIdentityWithFiveMinuteExpiry() {
        var request = new MockHttpServletRequest();
        String key = issue(request);
        JSONObject value = JSONObject.parseObject(redis.opsForValue().get(key));
        assertEquals(2, value.size());
        assertEquals("fixture-user", value.getString("userCode"));
        assertEquals(request.getSession().getId(), value.getString("sessionId"));
        assertTrue(redis.getExpire(key) > 290 && redis.getExpire(key) <= 300);
        var other = new MockHttpServletRequest();
        other.getSession().setAttribute("passwordChangeChallenge", request.getSession().getAttribute("passwordChangeChallenge"));
        assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(other));
        assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(other, "fixture-user"));
        assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, "another-user"));
        assertEquals("fixture-user", manager.resolvePasswordChangeChallenge(request));
    }

    @Test
    void expiryAndReplacementInvalidateOldGrant() throws InterruptedException {
        var request = new MockHttpServletRequest();
        String first = issue(request);
        String second = issue(request);
        assertFalse(Boolean.TRUE.equals(redis.hasKey(first)));
        redis.expire(second, Duration.ofMillis(1));
        Thread.sleep(20);
        assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(request));
        assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, "fixture-user"));
        issue(request);
        manager.clearPasswordChangeChallenge(request);
        assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(request));
    }

    @Test
    void parallelRequestsAtomicallyConsumeExactlyOnceAndRejectReplay() throws Exception {
        var request = new MockHttpServletRequest();
        String key = issue(request);
        Object nonce = request.getSession().getAttribute("passwordChangeChallenge");
        var ready = new CountDownLatch(8);
        var start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Future<Boolean>> futures = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                futures.add(pool.submit(() -> {
                    var concurrent = new MockHttpServletRequest();
                    var session = new MockHttpSession(null, request.getSession().getId());
                    session.setAttribute("passwordChangeChallenge", nonce);
                    concurrent.setSession(session);
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    try { manager.consumePasswordChangeChallenge(concurrent, "fixture-user"); return true; }
                    catch (ObjectException expected) { return false; }
                }));
            }
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            int successes = 0;
            for (var future : futures) if (future.get(10, TimeUnit.SECONDS)) successes++;
            assertEquals(1, successes);
            assertFalse(Boolean.TRUE.equals(redis.hasKey(key)));
            assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, "fixture-user"));
        } finally { pool.shutdownNow(); }
    }
}
