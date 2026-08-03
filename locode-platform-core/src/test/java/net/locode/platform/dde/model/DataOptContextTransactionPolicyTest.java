package net.locode.platform.dde.model;

import org.junit.jupiter.api.Test;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

class DataOptContextTransactionPolicyTest {

    @Test
    void defaultsToExitWhenError() {
        DataOptContext context = new DataOptContext(Locale.CHINA);

        assertTrue(context.getExitWhenError());
    }

    @Test
    void preservesExplicitContinueOnError() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setExitWhenError(false);

        assertFalse(context.getExitWhenError());
    }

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
