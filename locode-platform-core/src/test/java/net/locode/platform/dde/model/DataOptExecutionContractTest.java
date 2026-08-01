package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.Locale;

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
}
