package net.locode.platform.dde.engine;

/**
 * 数据中台作业运行实例的状态机。
 *
 * <p>流转：{@code PENDING → RUNNING → SUCCESS / FAILED / CANCELLED}。</p>
 */
public enum JobRunState {
    /** 已提交，等待执行。 */
    PENDING,
    /** 执行中。 */
    RUNNING,
    /** 成功（终态）。 */
    SUCCESS,
    /** 失败，重试耗尽（终态）。 */
    FAILED,
    /** 取消（终态）。 */
    CANCELLED;

    public boolean isTerminal() {
        return this == SUCCESS || this == FAILED || this == CANCELLED;
    }

    public boolean isRunningOrPending() {
        return this == PENDING || this == RUNNING;
    }
}
