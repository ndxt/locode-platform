package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import com.github.benmanes.caffeine.cache.stats.CacheStats;

import java.util.function.BiPredicate;
import java.util.function.Function;

/**
 * 版本号校验缓存（read-through with version check）。对应方案"模式 C"。
 *
 * <p>每次读都向 {@link VersionSource} 查询 DB 当前版本号（如 {@code publish_time}）：
 * <ul>
 *   <li>版本号一致 → 返回缓存的<b>预处理结果</b>（缓存省去重复的 JSON 解析等预处理开销）。</li>
 *   <li>版本号不一致或无缓存 → 经 {@code cache.asMap().compute} 重载（single-flight，避免并发重复预处理）。</li>
 *   <li>版本号查不到（DB 无此 key）→ invalidate 并返回 null。</li>
 * </ul>
 *
 * <p>适用：必须与 DB <b>强一致</b>、且 value 是预处理结果的场景（如 {@code optApiCachedMap}）。
 * <b>不配 TTL</b> —— 失效完全由版本号驱动；{@code maximumSize} 兜底防泄漏。
 *
 * <p>这是项目中唯一不靠 TTL、靠"每次版本校验"保证一致性的缓存模式。
 */
public class VersionedCache<K, V> {

    /** 版本号来源：查 DB 当前版本。返回 null 表示 key 在 DB 中不存在。 */
    @FunctionalInterface
    public interface VersionSource<K> {
        Object currentVersion(K key);
    }

    private final Cache<K, V> cache;
    private final VersionSource<K> versionSource;
    private final Function<K, V> loader;
    private final BiPredicate<V, Object> versionMatch;

    public VersionedCache(VersionSource<K> versionSource, Function<K, V> loader,
                          BiPredicate<V, Object> versionMatch) {
        this(versionSource, loader, versionMatch, 10_000L, null);
    }

    public VersionedCache(VersionSource<K> versionSource, Function<K, V> loader,
                          BiPredicate<V, Object> versionMatch, long maximumSize, Ticker ticker) {
        this.versionSource = versionSource;
        this.loader = loader;
        this.versionMatch = versionMatch;
        Caffeine<Object, Object> builder = Caffeine.newBuilder()
                .maximumSize(maximumSize)
                .recordStats();
        if (ticker != null) {
            builder.ticker(ticker);
        }
        this.cache = builder.build();
    }

    /**
     * 读取：每次查 DB 版本号校验，命中且版本一致走快路径（不持锁）；
     * 不一致走慢路径重载（{@code compute} 串行化，single-flight）。
     */
    public V get(K key) {
        Object dbVersion = versionSource.currentVersion(key);
        if (dbVersion == null) {
            cache.invalidate(key);
            return null;
        }
        V cached = cache.getIfPresent(key);
        if (cached != null && versionMatch.test(cached, dbVersion)) {
            return cached;                       // 快路径：版本一致，返回预处理结果
        }
        // 慢路径：重载，Caffeine compute 对同一 key 串行化（single-flight）
        return cache.asMap().compute(key, (k, cur) -> {
            if (cur != null && versionMatch.test(cur, dbVersion)) {
                return cur;                       // double-check：并发场景下可能已被其他线程重载
            }
            return loader.apply(k);               // 含预处理
        });
    }

    /** 主动失效（用于不更新版本号的写操作，如改 fakeData 但不改 publish_time）。 */
    public void evict(K key) {
        cache.invalidate(key);
    }

    public void evictAll() {
        cache.invalidateAll();
    }

    public CacheStats stats() {
        return cache.stats();
    }
}
