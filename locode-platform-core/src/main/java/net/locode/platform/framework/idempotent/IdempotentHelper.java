package net.locode.platform.framework.idempotent;

import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import org.springframework.util.DigestUtils;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 幂等性检查工具类
 * 支持本地内存和 Redis 两种模式，通过配置切换
 */
//@Component
public class IdempotentHelper {

    @Resource
    private StringRedisTemplate stringRedisTemplate;

    /**
     * 是否使用 Redis，默认 false 使用本地内存（性能更好）
     * 多实例部署时建议设置为 true
     */
    @Value("${framework.idempotent.use-redis:false}")
    private boolean useRedis;

    private static final String KEY_PREFIX = "idempotent:";
    private static final int DEFAULT_EXPIRE_SECONDS = 5;

    /**
     * 本地缓存：key -> 过期时间戳
     */
    private static final ConcurrentHashMap<String, Long> LOCAL_CACHE = new ConcurrentHashMap<>();

    /**
     * 尝试获取幂等锁
     *
     * @param identifier    请求标识（用户ID/SessionID/IP）
     * @param uri           请求 URI
     * @param bodyHash      请求体哈希
     * @param expireSeconds 过期时间（秒）
     * @return true=首次请求，false=重复请求
     */
    public boolean tryLock(String identifier, String uri, String bodyHash, int expireSeconds) {
        String key = KEY_PREFIX + identifier + ":" + uri + ":" + bodyHash;
        int expire = expireSeconds > 0 ? expireSeconds : DEFAULT_EXPIRE_SECONDS;

        if (useRedis) {
            return tryLockWithRedis(key, expire);
        } else {
            return tryLockWithLocalCache(key, expire);
        }
    }

    /**
     * 使用 Redis 获取锁（适合分布式部署）
     */
    private boolean tryLockWithRedis(String key, int expireSeconds) {
        Boolean success = stringRedisTemplate.opsForValue()
            .setIfAbsent(key, "1", Duration.ofSeconds(expireSeconds));
        return Boolean.TRUE.equals(success);
    }

    /**
     * 使用本地缓存获取锁（性能更好，适合单机部署）
     */
    private boolean tryLockWithLocalCache(String key, int expireSeconds) {
        long now = System.currentTimeMillis();
        long expireAt = now + expireSeconds * 1000L;

        // 清理过期的 key（惰性清理，每次操作时清理一部分）
        cleanExpiredKeys(now);

        // 尝试插入，如果已存在且未过期则返回 false
        Long existingExpireAt = LOCAL_CACHE.putIfAbsent(key, expireAt);
        if (existingExpireAt == null) {
            // 插入成功，首次请求
            return true;
        }
        // 检查是否已过期
        if (existingExpireAt < now) {
            // 已过期，更新过期时间
            LOCAL_CACHE.put(key, expireAt);
            return true;
        }
        // 未过期，重复请求
        return false;
    }

    /**
     * 惰性清理过期的 key，每次最多清理 100 个
     */
    private void cleanExpiredKeys(long now) {
        int count = 0;
        Iterator<Map.Entry<String, Long>> iterator = LOCAL_CACHE.entrySet().iterator();
        while (iterator.hasNext() && count < 100) {
            Map.Entry<String, Long> entry = iterator.next();
            if (entry.getValue() < now) {
                iterator.remove();
                count++;
            }
        }
    }

    /**
     * 获取请求标识
     * 优先级：用户ID > SessionID > IP地址
     *
     * @param request HTTP 请求
     * @return 请求标识
     */
    public String getRequestIdentifier(HttpServletRequest request) {
        // 1. 优先使用用户ID
        UserInfo user = SessionDataUtils.getSessionUser(request);
        if (user != null && StringUtils.isNotBlank(user.getUserCode())) {
            return "u:" + user.getUserCode();
        }
        // 2. 其次使用 SessionID
        HttpSession session = request.getSession(false);
        if (session != null) {
            return "s:" + session.getId();
        }
        // 3. 最后使用 IP 地址
        return "ip:" + WebOptUtils.getRequestAddr(request);
    }

    /**
     * 计算请求体哈希
     *
     * @param body 请求体内容
     * @return MD5 哈希值
     */
    public String hashBody(String body) {
        if (StringUtils.isBlank(body)) {
            return "empty";
        }
        return DigestUtils.md5DigestAsHex(body.getBytes(StandardCharsets.UTF_8));
    }

}
