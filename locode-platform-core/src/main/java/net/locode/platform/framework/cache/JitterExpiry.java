package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.Expiry;

import java.time.Duration;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

/**
 * Caffeine {@link Expiry} 实现：每个条目的 TTL = baseTtl ± jitterRatio 随机抖动。
 *
 * 用途：
 * <ul>
 *   <li>jitterRatio = 0：纯动态 TTL（支持运行时 setFreshPeriod 调整，
 *       替代 Caffeine 固定值的 expireAfterWrite，用于 {@link RefreshableCache} 的 ttl 模式）。</li>
 *   <li>jitterRatio &gt; 0：在动态 TTL 基础上叠加随机抖动，
 *       防止"批量同时写入的 key 同时过期"引发的缓存雪崩。<b>仅在确有批量同时写入风险时才用</b>，
 *       多数缓存 key 随请求分散写入，无需 jitter。</li>
 * </ul>
 *
 * 读不延长 TTL（expireAfterRead 返回 currentDuration），保持"读时检查、不滑动窗口"语义。
 */
public class JitterExpiry<K, V> implements Expiry<K, V> {

    private final Supplier<Duration> baseTtl;
    private final double jitterRatio;

    public JitterExpiry(Supplier<Duration> baseTtl, double jitterRatio) {
        this.baseTtl = baseTtl;
        this.jitterRatio = jitterRatio;
    }

    private long jitteredNanos() {
        long base = baseTtl.get().toNanos();
        if (base <= 0) {
            return 0;
        }
        if (jitterRatio <= 0) {
            return base;
        }
        double factor = 1.0 + ThreadLocalRandom.current().nextDouble(-jitterRatio, jitterRatio);
        return (long) (base * factor);
    }

    @Override
    public long expireAfterCreate(K key, V value, long currentTime) {
        return jitteredNanos();
    }

    @Override
    public long expireAfterUpdate(K key, V value, long currentTime, long currentDuration) {
        return jitteredNanos();
    }

    @Override
    public long expireAfterRead(K key, V value, long currentTime, long currentDuration) {
        // 读不续期，保持旧 CachedMap "读时检查、不滑动窗口" 语义
        return currentDuration;
    }
}
