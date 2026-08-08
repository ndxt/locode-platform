package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.po.JobRun;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * 作业运行实例管理：创建/查询、状态机流转、进度（水位/断点）读写、DAG 关系查询。
 *
 * <p>状态流转方法（markRunning/markSuccess/markFailed/markCancelled）以 SQL 原子更新，
 * 避免并发覆盖 PROGRESS_JSON；已 CANCELLED 的实例不再流转。</p>
 */
public interface JobRunManager {

    /**
     * 创建一条 PENDING 作业运行实例。
     *
     * @param runId         实例ID（= CallApiLog.runId）；为空时自动生成
     * @param optApiId      作业API ID
     * @param topUnit       所属租户
     * @param applicationId 关联应用ID
     * @param businessDate  业务日期（补数据/依赖对齐）
     * @param triggerType   触发类型（见 JobTriggerType）
     * @param parentRunId   触发本作业的上游运行实例ID（DAG 依赖链；可为空）
     * @param retryAttempt  重试次数（首次为 0）
     * @param nextRetryTime 下次重试到点时间（RETRY PENDING 用；null=立即可消费）
     */
    JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                        Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                        Date nextRetryTime);

    /** 原子 insert-if-absent 版本；dedupeKey 非空时由平台库唯一约束保证并发幂等。 */
    JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                        Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                        Date nextRetryTime, String dedupeKey);

    /** 创建带初始断点的运行实例，避免 RETRY 先插入再复制进度的窗口。 */
    JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                        Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                        Date nextRetryTime, String dedupeKey, JSONObject initialProgress);

    JobRun getJobRun(String runId);

    /** 状态机：PENDING → RUNNING，记录 beginTime。返回是否抢占成功（CAS，供多 agent 轮询抢占）。 */
    boolean markRunning(String runId);

    /** 状态机：→ SUCCESS，记录 endTime。 */
    void markSuccess(String runId);

    /** 状态机：→ FAILED，记录 endTime 与错误信息。 */
    void markFailed(String runId, String errorMessage);

    /** 状态机：→ CANCELLED，记录 endTime。 */
    void markCancelled(String runId);

    /** 更新进度/水位/自定义变量（PROGRESS_JSON），供 jobContext 算子与断点续跑使用。 */
    void updateProgress(String runId, JSONObject progress);

    /** 对一个进度键做带版本的原子更新，供 jobContext 并发写入使用。 */
    void updateProgressValue(String runId, String key, String value);

    /** 读取 PROGRESS_JSON 为 JSONObject；无则 null。 */
    JSONObject getProgress(String runId);

    /** 查询某作业的全部运行实例。 */
    List<JobRun> listByOptApiId(String optApiId);

    /** 查询由指定上游运行实例触发的下游实例（DAG 推模式：parent_run_id = parentRunId）。 */
    List<JobRun> listDownstream(String parentRunId);

    /** 按租户+状态查询（监控/调度用）。 */
    List<JobRun> listByTopUnitAndState(String topUnit, String state);

    /** 按状态查询所有租户的实例。 */
    List<JobRun> listByState(String state);

    /** 查询已到点的 PENDING 实例（next_retry_time 为空或已到期），供 JobRunPoller 抢占消费。 */
    List<JobRun> listPendingDue();

    void deleteJobRun(String runId);

    /** 是否存在运行中或待执行的实例（PENDING/RUNNING），用于作业并发控制。 */
    boolean hasActive(String optApiId);

    /**
     * 某作业是否存在 SUCCESS 的运行实例（DAG 多上游 barrier 用）。
     * businessDate 非 null 时按业务日期匹配；为 null 时不限日期（存在 SUCCESS 即可）。
     */
    boolean hasSuccessRun(String optApiId, Date businessDate);

    /** 按租户隔离的 DAG barrier 查询。 */
    boolean hasSuccessRun(String optApiId, Date businessDate, String topUnit);

    /** 按租户/应用隔离判断是否存在活动实例。 */
    boolean hasActive(String optApiId, String topUnit, String applicationId);

    /**
     * 在同一数据库事务中锁定源终态实例，检查活动实例并创建 rerun PENDING。
     * 返回 null 表示已有活动实例；用于跨 JVM 消除 rerun 的 TOCTOU 窗口。
     */
    JobRun createRerunIfNoActive(String optApiId, String topUnit, String applicationId,
                                 Date businessDate, String sourceRunId, String runId,
                                 String dedupeKey);

    /** 读取指定作业在租户/应用下的最新运行实例；businessDate 为 null 时不限日期。 */
    JobRun findLatestRun(String optApiId, Date businessDate, String topUnit, String applicationId);

    /** 分页查询作业运行实例（监控页用）。 */
    List<JobRun> listJobRuns(Map<String, Object> filter, PageDesc pageDesc);
}
