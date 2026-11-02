package net.locode.platform.config;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.RedisOperations;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.session.MapSession;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

class SafeRedisSessionMapperTest {
    private Map<String, Object> valid() {
        Map<String, Object> values = new HashMap<>();
        values.put("creationTime", 1L);
        values.put("lastAccessedTime", 2L);
        values.put("maxInactiveInterval", 7200);
        values.put("sessionAttr:principal", "owner");
        return values;
    }

    @Test
    void preservesValidSessionWithoutRedisMutation() {
        RedisOperations<String, Object> redis = Mockito.mock(RedisOperations.class);
        MapSession session = new SafeRedisSessionMapper(redis, "test:sessions").apply("valid", valid());
        Assertions.assertEquals("owner", session.getAttribute("principal"));
        Assertions.assertEquals(1L, session.getCreationTime().toEpochMilli());
        Mockito.verifyNoInteractions(redis);
    }

    @ParameterizedTest
    @ValueSource(strings = {"creationTime", "lastAccessedTime", "maxInactiveInterval"})
    void missingRequiredFieldInvalidatesOnlyThatSession(String missing) {
        RedisOperations<String, Object> redis = Mockito.mock(RedisOperations.class);
        Map<String, Object> values = valid();
        values.remove(missing);
        Assertions.assertNull(new SafeRedisSessionMapper(redis, "isolated").apply("broken", values));
        Mockito.verify(redis).execute(ArgumentMatchers.any(RedisScript.class),
                ArgumentMatchers.eq(List.of("isolated:sessions:broken")));
        Mockito.verifyNoMoreInteractions(redis);
    }

    @Test
    void redisFailureIsNotMistakenForAnInvalidOrAuthenticatedSession() {
        RedisOperations<String, Object> redis = Mockito.mock(RedisOperations.class);
        Mockito.when(redis.execute(ArgumentMatchers.any(RedisScript.class), ArgumentMatchers.anyList()))
                .thenThrow(new RedisConnectionFailureException("unavailable"));
        Map<String, Object> values = valid();
        values.remove("creationTime");
        Assertions.assertThrows(RedisConnectionFailureException.class,
                () -> new SafeRedisSessionMapper(redis, "isolated").apply("broken", values));
    }
}
