package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.CacheLoader;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;
import com.github.benmanes.caffeine.cache.Ticker;
import com.github.benmanes.caffeine.cache.stats.CacheStats;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BiPredicate;
import java.util.function.Function;

/**
 * 基于 Caffeine 的可刷新缓存，兼容旧 {@code com.centit.support.common.CachedMap} 的对外方法名
 * （{@code getCachedValue} / {@code evictIdentifiedCache} / {@code evictCache} / {@code setFreshPeriod}），
 * 便于平滑替换、让 {@code CodeRepositoryUtil} 等调用方零改动。
 *
 * <p>对应方案"模式 A / B"：
 * <ul>
 *   <li><b>ttl</b>（模式 A）：expireAfterWrite（经 {@link JitterExpiry} 实现动态 TTL），过期后下次访问<b>阻塞重载</b>。
 *       适合鉴权等需要确定性、对"过期瞬间读到旧值"敏感的路径。</li>
 *   <li><b>refreshing</b>（模式 B）：refreshAfterWrite + expireAfterWrite 兜底，
 *       过期后<b>返回旧值 + 后台异步刷新</b>（读线程不阻塞）。适合字典/元数据/路由等高频读、可容忍瞬时旧值的路径。</li>
 * </ul>
 *
 * <p>特性：
 * <ul>
 *   <li><b>single-flight</b>：{@link LoadingCache} 天然对同一 key 的加载串行化（并发读者等同一结果），解决旧 CachedMap 冷启动击穿。</li>
 *   <li><b>maximumSize</b>：默认 10000，防泄漏 + 启用 W-TinyLFU 高命中率淘汰。</li>
 *   <li><b>recordStats</b>：标配，{@link #stats()} 可观测命中率/加载耗时。</li>
 *   <li><b>null 回退</b>：loader 返回 null 时用 {@code nullFallback} 占位（loader 返回 null 时 Caffeine 不缓存该 key，下次读再次触发 loader，复刻旧"延迟重试"语义）。</li>
 *   <li><b>可选 jitter</b>：仅在批量同时写入风险时通过 {@link Builder#jitter} 注入。</li>
 * </ul>
 */
public class RefreshableCache<K, V> {

    private final LoadingCache<K, V> cache;
    private final AtomicReference<Duration> freshPeriod;
    private final V nullFallback;

    private RefreshableCache(LoadingCache<K, V> cache, AtomicReference<Duration> freshPeriod, V nullFallback) {
        this.cache = cache;
        this.freshPeriod = freshPeriod;
        this.nullFallback = nullFallback;
    }

    /** 创建 Builder（必须提供 loader 和 null 时的占位值）。 */
    public static <K, V> Builder<K, V> builder(Function<K, V> loader, V nullFallback) {
        return new Builder<>(loader, nullFallback);
    }

    /** 便捷构造：ttl 模式，默认 maximumSize=10000、无 jitter。 */
    public static <K, V> RefreshableCache<K, V> ttl(Function<K, V> loader, long ttlSec, V nullFallback) {
        return builder(loader, nullFallback).ttl(ttlSec).build();
    }

    /** 便捷构造：refreshing 模式，默认 maximumSize=10000。 */
    public static <K, V> RefreshableCache<K, V> refreshing(Function<K, V> loader,
                                                           long refreshSec, long expireSec, V nullFallback) {
        return builder(loader, nullFallback).refreshing(refreshSec, expireSec).build();
    }

    /** 懒加载，过期按模式刷新（single-flight）。对应旧 CachedMap.getCachedValue。 */
    public V getCachedValue(K key) {
        // load 返回 null 时 Caffeine 不缓存条目（下次读仍触发 loader），getCachedValue 返回 nullFallback
        V v = cache.get(key);
        return v != null ? v : nullFallback;
    }

    /** 失效单 key，下次读重载。对应旧 CachedMap.evictIdentifiedCache。 */
    public void evictIdentifiedCache(K key) {
        cache.invalidate(key);
    }

    /** 清空全部。对应旧 CachedMap.evictCache。 */
    public void evictCache() {
        cache.invalidateAll();
    }

    /** 按已有缓存值失效，不为定位待失效对象触发加载。 */
    public void evictMatchingCache(BiPredicate<K, V> predicate) {
        cache.asMap().entrySet().removeIf(entry -> predicate.test(entry.getKey(), entry.getValue()));
    }

    /** 运行时调整 TTL。注：仅 ttl 模式生效（经 JitterExpiry 动态读取）；refreshing 模式的 refreshAfterWrite 为固定值。 */
    public void setFreshPeriod(long ttlSec) {
        freshPeriod.set(Duration.ofSeconds(ttlSec));
    }

    /** 触发 Caffeine 内部维护（驱逐超限条目、清理过期条目），供测试和管理使用。 */
    public void cleanUp() {
        cache.cleanUp();
    }

    public CacheStats stats() {
        return cache.stats();
    }

    public static class Builder<K, V> {
        private final Function<K, V> loader;
        private final V nullFallback;
        private long maximumSize = 10_000L;
        private Ticker ticker;
        private Duration ttl;            // ttl 模式
        private Duration refreshAfter;   // refreshing 模式
        private Duration expireAfter;    // refreshing 兜底
        private double jitter = 0.0;

        private Builder(Function<K, V> loader, V nullFallback) {
            this.loader = loader;
            this.nullFallback = nullFallback;
        }

        /** 模式 A：TTL（秒），过期阻塞重载。 */
        public Builder<K, V> ttl(long ttlSec) {
            this.ttl = Duration.ofSeconds(ttlSec);
            return this;
        }

        /** 模式 B：refreshAfterWrite（秒）+ expireAfterWrite 兜底（秒），过期返回旧值 + 后台刷新。 */
        public Builder<K, V> refreshing(long refreshSec, long expireSec) {
            this.refreshAfter = Duration.ofSeconds(refreshSec);
            this.expireAfter = Duration.ofSeconds(expireSec);
            return this;
        }

        /** 可选：TTL 随机抖动比例（如 0.1 = ±10%），仅 ttl 模式生效，防批量雪崩。 */
        public Builder<K, V> jitter(double ratio) {
            this.jitter = ratio;
            return this;
        }

        public Builder<K, V> maximumSize(long n) {
            this.maximumSize = n;
            return this;
        }

        /** 测试用：注入假时钟。 */
        public Builder<K, V> ticker(Ticker t) {
            this.ticker = t;
            return this;
        }

        public RefreshableCache<K, V> build() {
            if (ttl == null && refreshAfter == null) {
                throw new IllegalStateException("必须指定 ttl 或 refreshing 模式");
            }
            Duration base = ttl != null ? ttl : refreshAfter;
            AtomicReference<Duration> freshPeriod = new AtomicReference<>(base);

            Caffeine<Object, Object> builder = Caffeine.newBuilder()
                    .maximumSize(maximumSize)
                    .recordStats();
            if (ticker != null) {
                builder.ticker(ticker);
            }
            if (ttl != null) {
                builder.expireAfter(new JitterExpiry<>(freshPeriod::get, jitter));
            } else {
                builder.refreshAfterWrite(refreshAfter);
                if (expireAfter != null) {
                    builder.expireAfterWrite(expireAfter);
                }
            }
            CacheLoader<K, V> cacheLoader = k -> {
                try {
                    // loader 返回 null → Caffeine 不缓存（下次读仍触发 loader，复刻旧"延迟重试"语义）
                    // nullFallback 只在 getCachedValue 层处理，不传给 Caffeine
                    return loader.apply(k);
                } catch (RuntimeException ignore) {
                    return null;  // 异常也不缓存，下次重试
                }
            };
            return new RefreshableCache<>(builder.build(cacheLoader), freshPeriod, this.nullFallback);
        }
    }
}
