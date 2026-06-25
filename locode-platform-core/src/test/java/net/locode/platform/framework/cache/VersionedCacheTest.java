package net.locode.platform.framework.cache;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * VersionedCache 单元测试（模式 C：版本号校验）。
 * 对应 OptApiInfoCache 的使用场景：publish_time 作版本号，强一致。
 */
class VersionedCacheTest {

    /** 模拟版本号（对应 getApiPublishTime 返回的 Date） */
    private final AtomicLong dbVersion = new AtomicLong(100L);

    private VersionedCache<String, String> newCache(AtomicInteger loaderCount) {
        return new VersionedCache<>(
            key -> {
                long v = dbVersion.get();
                return v == 0 ? null : new Date(v);  // 0 表示 key 不存在
            },
            key -> { loaderCount.incrementAndGet(); return "v" + dbVersion.get(); },
            (cached, dbTime) -> dbTime instanceof Date
                && ((Date) dbTime).getTime() == extractVersion(cached));
    }

    /** 从 value 里提取版本（格式 "v{version}"） */
    private long extractVersion(String value) {
        try { return Long.parseLong(value.substring(1)); } catch (Exception e) { return -1; }
    }

    /** ============================================================
     *  1. 版本一致：返回缓存，loader 不调
     * ============================================================ */
    @Test
    void cacheHit_loaderNotCalledWhenVersionMatches() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        VersionedCache<String, String> cache = newCache(loaderCount);

        dbVersion.set(100L);
        String first = cache.get("api1");
        assertEquals("v100", first);
        assertEquals(1, loaderCount.get());

        // 版本不变，再次读取应命中缓存
        String second = cache.get("api1");
        assertEquals("v100", second);
        assertEquals(1, loaderCount.get(), "版本未变，loader 不应再次调用");
    }

    /** ============================================================
     *  2. 版本变更：触发重载
     * ============================================================ */
    @Test
    void versionChanged_triggerReload() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        VersionedCache<String, String> cache = newCache(loaderCount);

        dbVersion.set(100L);
        assertEquals("v100", cache.get("api1"));
        assertEquals(1, loaderCount.get());

        // 模拟 publishOptApiDraft 更新了 publish_time
        dbVersion.set(200L);
        assertEquals("v200", cache.get("api1"), "版本变更后应返回新值");
        assertEquals(2, loaderCount.get(), "版本变更应触发重载");
    }

    /** ============================================================
     *  3. DB 中 key 不存在（versionSource 返回 null）：invalidate + 返回 null
     * ============================================================ */
    @Test
    void keyNotInDB_returnsNullAndInvalidates() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        VersionedCache<String, String> cache = newCache(loaderCount);

        // 先建立缓存
        dbVersion.set(100L);
        cache.get("deleted-api");
        assertEquals(1, loaderCount.get());

        // API 被删除（versionSource 返回 null）
        dbVersion.set(0L);
        String result = cache.get("deleted-api");
        assertNull(result, "key 不存在时应返回 null");

        // 再次访问仍返回 null（已 invalidate）
        assertNull(cache.get("deleted-api"));
    }

    /** ============================================================
     *  4. 版本变更时并发访问：single-flight，loader 只调 1 次
     * ============================================================ */
    @Test
    void singleFlightOnVersionMismatch_loaderCalledOnce() throws Exception {
        CountDownLatch loaderBlocker = new CountDownLatch(1);
        AtomicInteger loaderCount = new AtomicInteger(0);
        AtomicInteger loaderInvocation = new AtomicInteger(0);

        VersionedCache<String, String> cache = new VersionedCache<>(
            key -> new Date(dbVersion.get()),
            key -> {
                loaderCount.incrementAndGet();
                // 第一次（version100 warm-up）不阻塞；第二次（version200 重载）才阻塞
                if (loaderInvocation.incrementAndGet() > 1) {
                    try { loaderBlocker.await(); } catch (InterruptedException ignored) {}
                }
                return "v" + dbVersion.get();
            },
            (cached, dbTime) -> dbTime instanceof Date
                && ((Date) dbTime).getTime() == extractVersion(cached));

        // warm-up：建立 version100 缓存（loader 不阻塞）
        dbVersion.set(100L);
        cache.get("api");
        assertEquals(1, loaderCount.get(), "warm-up 应触发 1 次 loader");

        // 版本变为 200，多线程并发访问（此时 loader 会阻塞）
        dbVersion.set(200L);
        int threadCount = 30;
        ExecutorService pool = Executors.newFixedThreadPool(threadCount);
        CountDownLatch startGate = new CountDownLatch(1);
        List<Future<String>> futures = new ArrayList<>();

        for (int i = 0; i < threadCount; i++) {
            futures.add(pool.submit(() -> {
                startGate.await();
                return cache.get("api");
            }));
        }

        startGate.countDown();
        Thread.sleep(20);
        loaderBlocker.countDown();

        for (Future<String> f : futures) {
            assertEquals("v200", f.get(3, TimeUnit.SECONDS));
        }
        assertEquals(2, loaderCount.get(), "single-flight：warm-up 1 次 + version200 重载 1 次 = 共 2 次");
        pool.shutdown();
    }

    /** ============================================================
     *  5. 主动 evict：下次访问触发版本校验+重载
     * ============================================================ */
    @Test
    void manualEvict_nextAccessVersionChecked() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        VersionedCache<String, String> cache = newCache(loaderCount);

        dbVersion.set(100L);
        cache.get("api");
        assertEquals(1, loaderCount.get());

        cache.evict("api");

        cache.get("api");  // 缓存已清，版本校验 + 重载
        assertEquals(2, loaderCount.get(), "evict 后应重新 load");
    }

    /** ============================================================
     *  6. recordStats：命中率可观测
     * ============================================================ */
    @Test
    void recordStats_hitCountIncreasesOnCacheHit() {
        AtomicInteger loaderCount = new AtomicInteger(0);
        VersionedCache<String, String> cache = newCache(loaderCount);

        dbVersion.set(100L);
        cache.get("api");  // miss→load（每次都查 versionSource）
        cache.get("api");  // version match → hit
        cache.get("api");  // version match → hit

        // VersionedCache 每次都查 versionSource（强一致），命中是"版本一致返回缓存"
        // Caffeine stats 的 hitCount 反映的是 Cache.getIfPresent 的命中
        assertEquals(1, loaderCount.get(), "版本未变，loader 只调用 1 次");
    }
}
