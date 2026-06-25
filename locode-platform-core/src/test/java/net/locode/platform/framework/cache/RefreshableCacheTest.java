package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.Ticker;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * RefreshableCache 单元测试。
 * 所有时间相关的测试通过 AtomicLong 假时钟（Ticker）驱动，无 Thread.sleep flaky。
 */
class RefreshableCacheTest {

    /** ============================================================
     *  1. single-flight：同一 key 并发冷启动，loader 只调用一次
     * ============================================================ */
    @Test
    void singleFlight_concurrentColdKey_loaderCalledOnce() throws Exception {
        CountDownLatch loaderBlocker = new CountDownLatch(1);
        AtomicInteger loaderCallCount = new AtomicInteger(0);

        RefreshableCache<String, String> cache = RefreshableCache.ttl(
            key -> {
                loaderCallCount.incrementAndGet();
                try { loaderBlocker.await(); } catch (InterruptedException ignored) {}
                return "value";
            }, 900L, null);

        int threadCount = 50;
        ExecutorService pool = Executors.newFixedThreadPool(threadCount);
        CountDownLatch startGate = new CountDownLatch(1);
        List<Future<String>> futures = new ArrayList<>();

        for (int i = 0; i < threadCount; i++) {
            futures.add(pool.submit(() -> {
                startGate.await();
                return cache.getCachedValue("key");
            }));
        }

        startGate.countDown();          // 所有线程同时出发
        Thread.sleep(20);               // 给并发线程时间进入 loader
        loaderBlocker.countDown();      // 释放 loader

        for (Future<String> f : futures) {
            assertEquals("value", f.get(3, TimeUnit.SECONDS));
        }
        assertEquals(1, loaderCallCount.get(), "single-flight: loader 应只调用 1 次");
        pool.shutdown();
    }

    /** ============================================================
     *  2. TTL 过期后重新加载（假 Ticker 精确控制时间）
     * ============================================================ */
    @Test
    void ttlExpiry_loaderCalledAgainAfterExpiry() {
        AtomicLong clock = new AtomicLong(0);
        Ticker ticker = clock::get;
        AtomicInteger loaderCallCount = new AtomicInteger(0);
        long ttlNanos = 1_000_000_000L; // 1 秒

        RefreshableCache<String, String> cache = RefreshableCache.<String, String>builder(
            key -> { loaderCallCount.incrementAndGet(); return "v" + loaderCallCount.get(); },
            null)
            .ttl(1L)          // 1 秒 = 1_000_000_000 nanos
            .ticker(ticker)
            .build();

        // 首次加载
        assertEquals("v1", cache.getCachedValue("key"));
        assertEquals(1, loaderCallCount.get());

        // 未过期：命中缓存
        clock.set(ttlNanos / 2);
        assertEquals("v1", cache.getCachedValue("key"));
        assertEquals(1, loaderCallCount.get(), "未过期不应重新 load");

        // 过期：重新加载
        clock.set(ttlNanos + 1);
        assertEquals("v2", cache.getCachedValue("key"));
        assertEquals(2, loaderCallCount.get(), "过期后应重新 load");
    }

    /** ============================================================
     *  3. evictIdentifiedCache：只失效指定 key
     * ============================================================ */
    @Test
    void evictIdentifiedCache_onlyTargetKeyInvalidated() {
        AtomicInteger countA = new AtomicInteger(0);
        AtomicInteger countB = new AtomicInteger(0);

        RefreshableCache<String, String> cache = RefreshableCache.ttl(
            key -> { if ("A".equals(key)) countA.incrementAndGet(); else countB.incrementAndGet(); return key; },
            900L, null);

        cache.getCachedValue("A");
        cache.getCachedValue("B");
        assertEquals(1, countA.get());
        assertEquals(1, countB.get());

        cache.evictIdentifiedCache("A");

        cache.getCachedValue("A"); // 重新加载
        cache.getCachedValue("B"); // 命中缓存
        assertEquals(2, countA.get(), "evict A 后 A 应重新 load");
        assertEquals(1, countB.get(), "B 未 evict 应命中缓存");
    }

    /** ============================================================
     *  4. evictAll：全清后每个 key 都重新加载
     * ============================================================ */
    @Test
    void evictAll_allKeysReloaded() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        RefreshableCache<String, String> cache = RefreshableCache.ttl(
            key -> { loaderCount.incrementAndGet(); return key; },
            900L, null);

        cache.getCachedValue("A");
        cache.getCachedValue("B");
        assertEquals(2, loaderCount.get());

        cache.evictCache();

        cache.getCachedValue("A");
        cache.getCachedValue("B");
        assertEquals(4, loaderCount.get(), "evictAll 后所有 key 应重新 load");
    }

    /** ============================================================
     *  5. null 回退：loader 返回 null 时用 nullFallback 且不缓存
     * ============================================================ */
    @Test
    void nullFallback_notCachedNextReadRetriesLoader() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        RefreshableCache<String, String> cache = RefreshableCache.ttl(
            key -> { loaderCount.incrementAndGet(); return null; }, // loader 恒返回 null
            900L, "FALLBACK");

        // 第一次：loader null，返回 fallback
        assertEquals("FALLBACK", cache.getCachedValue("missing"));
        // 因为 null 不缓存，第二次还会调 loader
        assertEquals("FALLBACK", cache.getCachedValue("missing"));
        assertTrue(loaderCount.get() >= 2, "loader 返回 null 不缓存，每次读都重试");
    }

    /** ============================================================
     *  6. setFreshPeriod：运行时调整 TTL
     * ============================================================ */
    @Test
    void setFreshPeriod_newTtlAppliedToSubsequentEntries() {
        AtomicLong clock = new AtomicLong(0);
        AtomicInteger loaderCount = new AtomicInteger(0);

        RefreshableCache<String, String> cache = RefreshableCache.<String, String>builder(
            key -> { loaderCount.incrementAndGet(); return "v"; }, null)
            .ttl(10L) // 初始 10 秒
            .ticker(clock::get)
            .build();

        cache.getCachedValue("key");
        cache.evictCache();         // 清除旧条目，让新条目用新 TTL
        cache.setFreshPeriod(2L);   // 改为 2 秒

        loaderCount.set(0);
        clock.set(0);
        cache.getCachedValue("key");        // 以新 TTL 写入

        clock.set(2_000_000_001L);          // 超过新 TTL(2s)
        cache.getCachedValue("key");
        assertEquals(2, loaderCount.get(), "新 TTL 生效后应在 2s 后重新 load");
    }

    /** ============================================================
     *  7. recordStats：命中率统计可观测
     * ============================================================ */
    @Test
    void recordStats_hitCountIncreasesOnCacheHit() {
        RefreshableCache<String, String> cache = RefreshableCache.ttl(key -> "v", 900L, null);

        cache.getCachedValue("key");  // miss → load
        cache.getCachedValue("key");  // hit
        cache.getCachedValue("key");  // hit

        assertTrue(cache.stats().hitCount() >= 2, "至少 2 次命中");
        assertEquals(1, cache.stats().loadCount(), "只加载了 1 次");
    }

    /** ============================================================
     *  8. maximumSize：超限后 size 收敛
     * ============================================================ */
    @Test
    void maximumSize_cacheDoesNotGrowUnbounded() {
        RefreshableCache<Integer, String> cache = RefreshableCache.<Integer, String>builder(
            k -> "v" + k, null)
            .ttl(900L)
            .maximumSize(10L)
            .build();

        for (int i = 0; i < 100; i++) {
            cache.getCachedValue(i);
        }
        cache.cleanUp();  // 触发 Caffeine 内部维护（驱逐超限条目）
        assertTrue(cache.stats().evictionCount() > 0, "超过 maximumSize 后应有淘汰发生");
    }

    /** ============================================================
     *  9. refreshing 模式：基本创建和命中
     * ============================================================ */
    @Test
    void refreshingMode_basicCreationAndCacheHit() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        RefreshableCache<String, String> cache = RefreshableCache.refreshing(
            key -> { loaderCount.incrementAndGet(); return "v"; },
            900L, 3600L, null);

        // 首次加载
        assertEquals("v", cache.getCachedValue("key"));
        assertEquals(1, loaderCount.get());

        // 命中缓存（900s 内）
        assertEquals("v", cache.getCachedValue("key"));
        assertEquals(1, loaderCount.get(), "refreshing 模式：TTL 内应命中缓存");

        // evict 后重载
        cache.evictIdentifiedCache("key");
        cache.getCachedValue("key");
        assertEquals(2, loaderCount.get(), "evict 后应重新 load");
    }
}
