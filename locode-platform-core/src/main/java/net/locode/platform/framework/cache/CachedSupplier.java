package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;
import com.github.benmanes.caffeine.cache.stats.CacheStats;

import java.time.Duration;
import java.util.function.Supplier;

/**
 * 单值带 TTL 缓存，替代 centit {@code CachedObject}。
 *
 * <p>适用于"一个值 + 按 TTL 定期刷新"的场景（如 SQL 字典、流程名映射等）。
 * 基于 Caffeine {@link LoadingCache} 实现，相比 {@code CachedObject} 增加：
 * <ul>
 *   <li><b>single-flight</b>：TTL 过期时并发调用方只触发一次 supplier，其余等结果。</li>
 *   <li><b>recordStats</b>：命中率/加载耗时可观测。</li>
 *   <li><b>异常容错</b>：supplier 抛异常时返回 nullFallback，不扩散到调用方。</li>
 * </ul>
 *
 * <p>特殊值：{@code ttlSec = 0} 表示永不自动过期（等价于静态永久缓存）。
 */
public class CachedSupplier<T> {

    /** 内部 LoadingCache 使用的虚拟 key（单值缓存不需要真正的 key）。 */
    private static final String KEY = "_";

    private final LoadingCache<String, T> cache;

    /**
     * @param supplier    数据加载函数
     * @param ttlSec      过期秒数；0 = 永不自动过期
     * @param nullFallback supplier 返回 null 或抛异常时的占位值（不缓存，下次重试）
     */
    public CachedSupplier(Supplier<T> supplier, long ttlSec, T nullFallback) {
        Caffeine<Object, Object> builder = Caffeine.newBuilder().recordStats();
        if (ttlSec > 0) {
            builder.expireAfterWrite(Duration.ofSeconds(ttlSec));
        }
        this.cache = builder.build(k -> {
            try {
                T v = supplier.get();
                return v != null ? v : nullFallback;
            } catch (RuntimeException e) {
                return nullFallback;
            }
        });
    }

    /**
     * 获取值（首次访问触发加载；TTL 过期后 single-flight 重载）。
     * 对应旧 {@code CachedObject.getCachedTarget()}。
     */
    public T get() {
        return cache.get(KEY);
    }

    /** 手动失效，下次 {@link #get()} 时重新加载。 */
    public void evict() {
        cache.invalidateAll();
    }

    public CacheStats stats() {
        return cache.stats();
    }
}
