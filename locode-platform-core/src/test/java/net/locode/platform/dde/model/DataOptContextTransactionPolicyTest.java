package net.locode.platform.dde.model;

import org.junit.jupiter.api.Test;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DataOptContextTransactionPolicyTest {

    @Test
    void defaultsToCommitPartial() {
        DataOptContext context = new DataOptContext(Locale.CHINA);

        assertEquals(DataOptContext.TRANSACTION_POLICY_COMMIT_PARTIAL,
            context.getTransactionErrorPolicy());
        assertFalse(context.isRollbackOnError());
    }

    @Test
    void acceptsRollbackOnErrorCaseInsensitively() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setTransactionErrorPolicy(" ROLLBACKONERROR ");

        assertEquals(DataOptContext.TRANSACTION_POLICY_ROLLBACK_ON_ERROR,
            context.getTransactionErrorPolicy());
        assertTrue(context.isRollbackOnError());
    }

    @Test
    void unknownPolicyFallsBackToCompatibleCommitPartial() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setTransactionErrorPolicy("unknown-policy");

        assertEquals(DataOptContext.TRANSACTION_POLICY_COMMIT_PARTIAL,
            context.getTransactionErrorPolicy());
        assertFalse(context.isRollbackOnError());
    }
}
