package net.locode.platform.resource.transaction;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TransactionScopeTest {

    @Test
    void nestedScopeDoesNotOwnCommitAndPropagatesRollbackOnly() throws Exception {
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();
        TransactionScope outer = AbstractSourceConnectThreadHolder.beginScope();
        assertTrue(outer.isOwner());
        try {
            TransactionScope nested = AbstractSourceConnectThreadHolder.beginScope();
            assertFalse(nested.isOwner());
            try {
                nested.rollback(new IllegalStateException("nested failure"));
            } finally {
                nested.close();
            }
            outer.commit();
        } finally {
            outer.close();
        }

        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
        TransactionScopeMetrics.Snapshot after = TransactionScopeMetrics.snapshot();
        assertTrue(after.rolledBack() > before.rolledBack());
        assertTrue(after.active() == before.active());
    }

    @Test
    void scopeCannotBeCompletedFromAnotherThread() throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        java.util.concurrent.ExecutorService executor = java.util.concurrent.Executors.newSingleThreadExecutor();
        try {
            java.util.concurrent.Future<?> future = executor
                .submit(() -> assertThrows(IllegalStateException.class, () -> scope.rollback(null)));
            future.get();
        } finally {
            executor.shutdownNow();
            scope.rollback(null);
            scope.close();
        }
    }

    @Test
    void ownerWaitsForRegisteredAsyncTaskBeforeCommit() throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        java.util.concurrent.CompletableFuture<Void> task = new java.util.concurrent.CompletableFuture<>();
        scope.registerAsyncTask(task);
        task.complete(null);
        scope.commit();
        scope.close();
        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
    }

    @Test
    void activeScopeSnapshotReportsAge() throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            Thread.sleep(5L);
            TransactionScopeMetrics.Snapshot snapshot = TransactionScopeMetrics.snapshot();
            assertFalse(snapshot.activeScopes().isEmpty());
            assertTrue(snapshot.activeScopes().values().iterator().next().ageMillis() >= 0);
        } finally {
            scope.rollback(null);
            scope.close();
        }
    }

    @Test
    void failedRegisteredAsyncTaskCausesCommitToFailAndScopeCanRollback() {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        java.util.concurrent.CompletableFuture<Void> task = new java.util.concurrent.CompletableFuture<>();
        scope.registerAsyncTask(task);
        task.completeExceptionally(new IllegalStateException("async failure"));
        assertThrows(IllegalStateException.class, scope::commit);
        scope.rollback(null);
        scope.close();
        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
    }
}
