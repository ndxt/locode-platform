package net.locode.platform.resource.transaction;

import java.util.concurrent.atomic.AtomicLong;

/** 轻量级事务 scope 计数，供日志、健康检查和后续监控适配器读取。 */
public final class TransactionScopeMetrics {
    private static final AtomicLong active = new AtomicLong();
    private static final AtomicLong committed = new AtomicLong();
    private static final AtomicLong rolledBack = new AtomicLong();
    private static final AtomicLong rejectedDirtyEntry = new AtomicLong();

    private TransactionScopeMetrics() {
    }

    static void scopeOpened() {
        active.incrementAndGet();
    }

    static void scopeCommitted() {
        committed.incrementAndGet();
        active.decrementAndGet();
    }

    static void scopeRolledBack() {
        rolledBack.incrementAndGet();
        active.decrementAndGet();
    }

    static void dirtyEntryRejected() {
        rejectedDirtyEntry.incrementAndGet();
    }

    public static Snapshot snapshot() {
        return new Snapshot(active.get(), committed.get(), rolledBack.get(), rejectedDirtyEntry.get());
    }

    public record Snapshot(long active, long committed, long rolledBack, long rejectedDirtyEntry) {
    }
}
