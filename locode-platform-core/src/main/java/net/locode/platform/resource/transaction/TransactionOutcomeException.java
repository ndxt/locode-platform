package net.locode.platform.resource.transaction;

import java.io.Serial;
import java.sql.SQLException;

/** 携带结构化多资源事务结果的数据库事务异常。 */
public class TransactionOutcomeException extends SQLException {

    @Serial
    private static final long serialVersionUID = 1L;

    private final TransactionOutcome outcome;

    public TransactionOutcomeException(TransactionOutcome outcome) {
        super(outcome == null ? "多资源事务执行失败" : outcome.toSummary());
        this.outcome = outcome;
        TransactionScopeMetrics.transactionOutcome(outcome);
    }

    public TransactionOutcomeException(TransactionOutcome outcome, Throwable cause) {
        super(outcome == null ? "多资源事务执行失败" : outcome.toSummary(), cause);
        this.outcome = outcome;
        TransactionScopeMetrics.transactionOutcome(outcome);
    }

    public TransactionOutcome getOutcome() {
        return outcome;
    }
}
