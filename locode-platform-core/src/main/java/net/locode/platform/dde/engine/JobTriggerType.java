package net.locode.platform.dde.engine;

/**
 * 作业运行实例的触发方式。
 */
public enum JobTriggerType {
    /** 定时触发（Quartz cron）。 */
    CRON,
    /** 手动触发。 */
    MANUAL,
    /** 上游作业成功后自动触发（DAG 推模式）。 */
    UPSTREAM,
    /** 补数据。 */
    BACKFILL,
    /** 失败重试触发（M0.3）。 */
    RETRY
}
