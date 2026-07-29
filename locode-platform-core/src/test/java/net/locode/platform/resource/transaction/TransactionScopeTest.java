package net.locode.platform.resource.transaction;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
}
