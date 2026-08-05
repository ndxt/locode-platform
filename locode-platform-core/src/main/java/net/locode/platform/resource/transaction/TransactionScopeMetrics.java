package net.locode.platform.resource.transaction;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/** 事务 scope、部分提交和 in-doubt 的轻量级可观测数据。 */
public final class TransactionScopeMetrics {
    private static final AtomicLong scopeSequence = new AtomicLong();
    private static final AtomicLong active = new AtomicLong();
    private static final AtomicLong committed = new AtomicLong();
    private static final AtomicLong rolledBack = new AtomicLong();
    private static final AtomicLong rejectedDirtyEntry = new AtomicLong();
    private static final AtomicLong partialCommits = new AtomicLong();
    private static final AtomicLong inDoubtResources = new AtomicLong();
    private static final AtomicLong forcedCloses = new AtomicLong();
    private static final AtomicLong closeFailures = new AtomicLong();
    private static final Map<Long, MutableScopeStatus> activeScopes = new ConcurrentHashMap<>();

    private TransactionScopeMetrics() {
    }

    static long scopeOpened() {
        long scopeId = scopeSequence.incrementAndGet();
        Thread thread = Thread.currentThread();
        activeScopes.put(scopeId, new MutableScopeStatus(scopeId, thread.getId(),
            thread.getName(), System.currentTimeMillis()));
        active.incrementAndGet();
        return scopeId;
    }

    static void scopeResourceUsed(long scopeId, String resourceKey) {
        MutableScopeStatus status = activeScopes.get(scopeId);
        if (status != null && resourceKey != null) {
            status.resourceKeys.add(resourceKey);
        }
    }

    static void scopeCommitted(long scopeId) {
        committed.incrementAndGet();
        closeScope(scopeId);
    }

    static void scopeRolledBack(long scopeId) {
        rolledBack.incrementAndGet();
        closeScope(scopeId);
    }

    static void dirtyEntryRejected() {
        rejectedDirtyEntry.incrementAndGet();
    }

    static void transactionOutcome(TransactionOutcome outcome) {
        if (outcome == null) {
            return;
        }
        if ("PARTIALLY_COMMITTED".equals(outcome.getStatus())) {
            partialCommits.incrementAndGet();
        }
        inDoubtResources.addAndGet(outcome.getInDoubtResources().size());
    }

    static void forcedClose() {
        forcedCloses.incrementAndGet();
    }

    /** 资源（池或连接）物理关闭失败时递增；逻辑引用仍按已关闭清理，但失败不再被静默吞掉。 */
    static void closeFailure() {
        closeFailures.incrementAndGet();
    }

    public static Snapshot snapshot() {
        Map<Long, ScopeStatus> scopes = new LinkedHashMap<>();
        for (Map.Entry<Long, MutableScopeStatus> entry : activeScopes.entrySet()) {
            MutableScopeStatus value = entry.getValue();
            scopes.put(entry.getKey(), new ScopeStatus(value.scopeId, value.ownerThreadId,
                value.ownerThreadName, value.openedAt,
                Math.max(0L, System.currentTimeMillis() - value.openedAt),
                Set.copyOf(value.resourceKeys)));
        }
        return new Snapshot(active.get(), committed.get(), rolledBack.get(),
            rejectedDirtyEntry.get(), partialCommits.get(), inDoubtResources.get(),
            forcedCloses.get(), closeFailures.get(), Map.copyOf(scopes));
    }

    private static void closeScope(long scopeId) {
        if (activeScopes.remove(scopeId) != null) {
            active.decrementAndGet();
        }
    }

    public record Snapshot(long active, long committed, long rolledBack,
                           long rejectedDirtyEntry, long partialCommits,
                           long inDoubtResources, long forcedCloses, long closeFailures,
                           Map<Long, ScopeStatus> activeScopes) {
    }

    public record ScopeStatus(long scopeId, long ownerThreadId, String ownerThreadName,
                              long openedAt, long ageMillis, Set<String> resourceKeys) {
    }

    private static final class MutableScopeStatus {
        private final long scopeId;
        private final long ownerThreadId;
        private final String ownerThreadName;
        private final long openedAt;
        private final Set<String> resourceKeys = ConcurrentHashMap.newKeySet();

        private MutableScopeStatus(long scopeId, long ownerThreadId,
                                   String ownerThreadName, long openedAt) {
            this.scopeId = scopeId;
            this.ownerThreadId = ownerThreadId;
            this.ownerThreadName = ownerThreadName;
            this.openedAt = openedAt;
        }
    }
}
