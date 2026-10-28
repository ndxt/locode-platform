package net.locode.platform.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.RedisOperations;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.session.MapSession;
import org.springframework.session.data.redis.RedisSessionMapper;

import java.util.Collections;
import java.util.Map;
import java.util.function.BiFunction;

/** Treat incomplete Redis hashes as invalid sessions, never as authenticated sessions. */
final class SafeRedisSessionMapper implements BiFunction<String, Map<String, Object>, MapSession> {
    private static final Logger logger = LoggerFactory.getLogger(SafeRedisSessionMapper.class);
    private static final DefaultRedisScript<Long> REMOVE_INCOMPLETE = new DefaultRedisScript<>("""
            if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
            if redis.call('HEXISTS', KEYS[1], 'creationTime') == 0
                or redis.call('HEXISTS', KEYS[1], 'lastAccessedTime') == 0
                or redis.call('HEXISTS', KEYS[1], 'maxInactiveInterval') == 0 then
                return redis.call('DEL', KEYS[1])
            end
            return 0
            """, Long.class);

    private final RedisSessionMapper delegate = new RedisSessionMapper();
    private final RedisOperations<String, Object> redisOperations;
    private final String sessionKeyPrefix;

    SafeRedisSessionMapper(RedisOperations<String, Object> redisOperations, String namespace) {
        this.redisOperations = redisOperations;
        this.sessionKeyPrefix = namespace + ":sessions:";
    }

    @Override
    public MapSession apply(String sessionId, Map<String, Object> values) {
        try {
            return delegate.apply(sessionId, values);
        } catch (IllegalStateException ex) {
            // Do not call repository.deleteById: it invokes this mapper recursively.
            // Recheck atomically so a concurrently completed hash is not deleted.
            Long removed = redisOperations.execute(REMOVE_INCOMPLETE,
                    Collections.singletonList(sessionKeyPrefix + sessionId));
            // Session identifiers are credentials; do not put them or attributes in logs.
            logger.warn("Ignored incomplete Redis session; removed={}", Long.valueOf(1).equals(removed));
            return null;
        }
    }
}
