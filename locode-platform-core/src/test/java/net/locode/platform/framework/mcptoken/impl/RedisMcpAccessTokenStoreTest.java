package net.locode.platform.framework.mcptoken.impl;

import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.mcptoken.McpAccessTokenRecord;
import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.concurrent.TimeUnit;

class RedisMcpAccessTokenStoreTest {

    @Test
    void rejectsBlankRedisPrefixBeforeExecutingAStoreOperation() {
        CapturingRedisTemplate redis = new CapturingRedisTemplate();
        RedisMcpAccessTokenStore store = store(redis);
        AuthProperties properties =
                (AuthProperties) ReflectionTestUtils.getField(store, "authProperties");
        Assertions.assertNotNull(properties);
        properties.getMcpToken().setRedisKeyPrefix(" ");

        Assertions.assertThrows(DataAccessResourceFailureException.class,
                () -> store.create(token(), 10, 50, 365, 30));
        Assertions.assertNull(redis.script);
    }

    @Test
    void createUsesAtomicHashAndIndexesWithExpectedRetention() {
        CapturingRedisTemplate redis = new CapturingRedisTemplate();
        redis.result = 1L;
        RedisMcpAccessTokenStore store = store(redis);
        McpAccessTokenRecord token = token();

        McpAccessTokenStore.CreateResult result = store.create(token, 10, 50, 365, 30);

        Assertions.assertEquals(McpAccessTokenStore.CreateResult.CREATED, result);
        Assertions.assertEquals(List.of(
                "locode:test:pat:token:token-1",
                "locode:test:pat:active:user-1",
                "locode:test:pat:history:user-1"), redis.keys);
        Assertions.assertEquals(token.getTokenSecretHash(), redis.args[3]);
        Assertions.assertFalse(Arrays.asList(redis.args).contains("plaintext-secret"));
        Assertions.assertEquals(
                token.getExpireTime().getTime() + TimeUnit.DAYS.toMillis(30),
                Long.parseLong(String.valueOf(redis.args[12])));

        String script = redis.script.getScriptAsString();
        Assertions.assertTrue(script.contains("ZREMRANGEBYSCORE"));
        Assertions.assertTrue(script.contains("ZCARD"));
        Assertions.assertTrue(script.contains("HSET"));
        Assertions.assertTrue(script.contains("PEXPIREAT"));
        Assertions.assertTrue(script.contains("ZADD"));
        Assertions.assertTrue(script.contains("maxRetained"));
    }

    @Test
    void mapsAtomicCreateAndRevokeResults() {
        CapturingRedisTemplate redis = new CapturingRedisTemplate();
        RedisMcpAccessTokenStore store = store(redis);
        McpAccessTokenRecord token = token();

        redis.result = -1L;
        Assertions.assertEquals(
                McpAccessTokenStore.CreateResult.ACTIVE_LIMIT_REACHED,
                store.create(token, 10, 50, 365, 30));
        redis.result = -2L;
        Assertions.assertEquals(
                McpAccessTokenStore.CreateResult.TOKEN_ID_CONFLICT,
                store.create(token, 10, 50, 365, 30));

        redis.result = 1L;
        Assertions.assertEquals(
                McpAccessTokenStore.RevokeResult.REVOKED,
                store.revoke("user-1", "token-1", new Date()));
        Assertions.assertTrue(redis.script.getScriptAsString().contains("ZREM"));
        redis.result = 0L;
        Assertions.assertEquals(
                McpAccessTokenStore.RevokeResult.NOT_FOUND,
                store.revoke("user-1", "token-1", new Date()));
        redis.result = -1L;
        Assertions.assertEquals(
                McpAccessTokenStore.RevokeResult.OWNER_MISMATCH,
                store.revoke("user-2", "token-1", new Date()));
    }

    @Test
    void lastUsedUpdateIsDelegatedToThrottledAtomicScript() {
        CapturingRedisTemplate redis = new CapturingRedisTemplate();
        redis.result = 1L;
        RedisMcpAccessTokenStore store = store(redis);

        store.updateLastUsedIfDue(
                "token-1", new Date(123456L), "127.0.0.1", TimeUnit.MINUTES.toMillis(5));

        Assertions.assertEquals(List.of("locode:test:pat:token:token-1"), redis.keys);
        Assertions.assertEquals("123456", redis.args[0]);
        Assertions.assertEquals(
                String.valueOf(TimeUnit.MINUTES.toMillis(5)), redis.args[1]);
        Assertions.assertTrue(redis.script.getScriptAsString().contains("lastUsedTime"));
        Assertions.assertTrue(redis.script.getScriptAsString().contains("expireTime <= now"));
    }

    private static RedisMcpAccessTokenStore store(CapturingRedisTemplate redis) {
        RedisMcpAccessTokenStore store = new RedisMcpAccessTokenStore();
        AuthProperties properties = new AuthProperties();
        properties.getMcpToken().setRedisKeyPrefix("locode:test:pat");
        ReflectionTestUtils.setField(store, "redisTemplate", redis);
        ReflectionTestUtils.setField(store, "authProperties", properties);
        return store;
    }

    private static McpAccessTokenRecord token() {
        McpAccessTokenRecord token = new McpAccessTokenRecord();
        token.setTokenId("token-1");
        token.setTokenSecretHash("8e9916c5340c43fa003d4f5f8b551da74d8a24473a852c466abe916a4e1c1581");
        token.setUserCode("user-1");
        token.setTokenName("Codex");
        token.setClientName("Codex");
        token.setScopes("locode:mcp");
        token.setStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        token.setCreateTime(new Date());
        token.setExpireTime(new Date(
                token.getCreateTime().getTime() + TimeUnit.DAYS.toMillis(90)));
        token.setCreateIp("127.0.0.1");
        return token;
    }

    private static class CapturingRedisTemplate extends StringRedisTemplate {

        private Long result;
        private RedisScript<?> script;
        private List<String> keys;
        private Object[] args;

        @Override
        @SuppressWarnings("unchecked")
        public <T> T execute(RedisScript<T> script, List<String> keys, Object... args) {
            this.script = script;
            this.keys = keys;
            this.args = args;
            return (T) result;
        }
    }
}
