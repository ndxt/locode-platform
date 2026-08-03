package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.utils.DdeDeadlineInputStream;
import net.locode.platform.dde.utils.DdeJdbcTimeouts;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.intThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class DataOptExecutionContractTest {

    @Test
    void parsesExecutionLimitsWithoutChangingUnlimitedDefaults() {
        DataOptExecutionLimits limits = DataOptExecutionLimits.fromJson(
            JSONObject.of("maxOutputRows", 10, "timeoutMillis", 5000));

        Assertions.assertEquals(10, limits.getMaxOutputRows());
        Assertions.assertEquals(5000, limits.getTimeoutMillis());
        Assertions.assertEquals(DataOptExecutionLimits.UNLIMITED, limits.getMaxInputRows());
    }

    @Test
    void cancellationIsObservableBeforeNodeExecution() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.getCancellationToken().cancel("user request");

        Assertions.assertThrows(RuntimeException.class, context::checkExecutionAllowed);
    }

    @Test
    void candidateLimitProducesExecutionErrorCode() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        DataOptExecutionLimits limits = DataOptExecutionLimits.defaults();
        limits.setMaxCandidates(2);
        context.setExecutionLimits(limits);

        RuntimeException exception = Assertions.assertThrows(RuntimeException.class,
            () -> context.checkCandidateCount(3));

        Assertions.assertTrue(exception.getMessage().contains("候选"));
        Assertions.assertTrue(context.isLimitExceeded());
        Assertions.assertEquals(ResponseData.ERROR_PROCESS_FAILED,
            ((com.centit.support.common.ObjectException) exception).getExceptionCode());
    }

    @Test
    void deadlineIsAppliedOnlyWhenConfigured() {
        DataOptContext unlimited = new DataOptContext(Locale.CHINA);
        unlimited.checkExecutionAllowed();

        DataOptContext expired = new DataOptContext(Locale.CHINA);
        expired.setDeadlineEpochMillis(System.currentTimeMillis() - 1);
        Assertions.assertThrows(RuntimeException.class, expired::checkExecutionAllowed);
        Assertions.assertTrue(expired.isDeadlineExceeded());
    }

    @Test
    void nodeExecutionLimitCountsTheAttemptThatCrossesTheLimit() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        DataOptExecutionLimits limits = DataOptExecutionLimits.defaults();
        limits.setMaxNodeExecutions(1);
        context.setExecutionLimits(limits);

        Assertions.assertEquals(1, context.nextNodeExecution());
        Assertions.assertThrows(RuntimeException.class, context::nextNodeExecution);
        Assertions.assertEquals(2, context.getNodeExecutionCount());
        Assertions.assertTrue(context.isLimitExceeded());
    }

    @Test
    void aggregatesNodeCountersWithoutRetainingPerNodeObjects() {
        DataOptContext context = new DataOptContext(Locale.CHINA);

        context.recordNodeResult(true, 4, 0, 2);
        context.recordNodeResult(false, 0, 1, 0);

        Assertions.assertEquals(2, context.getNodeOutcomeCount());
        Assertions.assertEquals(1, context.getNodeSuccessCount());
        Assertions.assertEquals(1, context.getNodeErrorCount());
        Assertions.assertEquals(1, context.getNodeWarningCount());
        Assertions.assertEquals(4, context.getNodeSuccessPieces());
        Assertions.assertEquals(1, context.getNodeErrorPieces());
        Assertions.assertEquals(2, context.getWarningPieces());
    }

    @Test
    void effectiveTimeoutUsesMinimumOfResourceAndDeadline() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setDeadlineEpochMillis(System.currentTimeMillis() + 1500);
        Assertions.assertTrue(context.effectiveTimeoutMillis(5000) <= 1500);
        Assertions.assertEquals(200, context.effectiveTimeoutMillis(200, 5000));
    }

    @Test
    void jdbcStatementReceivesCeilingSecondsFromRemainingMillis() throws Exception {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setDeadlineEpochMillis(System.currentTimeMillis() + 1200);
        java.sql.PreparedStatement statement = mock(java.sql.PreparedStatement.class);

        DdeJdbcTimeouts.apply(statement, context);

        verify(statement).setQueryTimeout(intThat(seconds -> seconds >= 1 && seconds <= 2));
    }

    @Test
    void localFileDeadlineIsCooperativeAtReadBoundaries() throws Exception {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setDeadlineEpochMillis(System.currentTimeMillis() - 1);
        DdeDeadlineInputStream input = new DdeDeadlineInputStream(
            new ByteArrayInputStream(new byte[]{1}), context);

        assertThrows(java.io.IOException.class, input::read);
    }
}
