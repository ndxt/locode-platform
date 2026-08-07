package net.locode.platform.agent.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.agent.dto.JobExecutorStatus;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.engine.JobConfig;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.engine.JobTriggerType;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptCancellationToken;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 数据中台作业执行器（PENDING 队列模式，单 agent 前提）。
 *
 * <p>设计前提（P6 不过度设计）：相关联任务有意分配到同一个 agent，不考虑多 agent 协同。
 * 所有触发（CRON/MANUAL/BACKFILL/UPSTREAM/RETRY）都只创建 PENDING JobRun；
 * 由 {@link JobRunPoller} 轮询已到点的 PENDING → markRunning 抢占 → 调用 {@link #execute} 异步执行。</p>
 *
 * <p>能力：异步执行 + 状态机（M0.2）、失败重试（M0.3）、DAG 依赖触发 + 补数据（M0.4）。
 * 重试持久化为带 NEXT_RETRY_TIME 的 RETRY PENDING（P0-4，agent 重启不丢）；
 * 取消/超时/崩溃接管（P0-5）：doExecute 绑定取消令牌，scanCancellation 桥接控制面取消，
 * scanStaleRunning 回收 agent 重启遗留的 RUNNING。</p>
 */
@Service
public class JobExecutor {

    private static final Logger logger = LoggerFactory.getLogger(JobExecutor.class);

    @Autowired
    private RunOptApi runOptApi;

    @Autowired
    private JobRunManager jobRunManager;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private AgentConfig agentConfig;

    @Autowired
    private BusinessDateResolver businessDateResolver;

    @Autowired
    private NotificationCenter notificationCenter;

    private ThreadPoolExecutor executorService;

    /** 当前正在执行的作业取消令牌（runId → token），供 scanCancellation 桥接控制面取消。 */
    private final Map<String, DataOptCancellationToken> activeTokens = new ConcurrentHashMap<>();
    private final AtomicLong lastClaimLatencyMs = new AtomicLong();
    private final AtomicLong maxClaimLatencyMs = new AtomicLong();
    private final AtomicLong retryEnqueueCount = new AtomicLong();
    private final AtomicLong alertFailureCount = new AtomicLong();
    private volatile int staleCandidateCount;
    private volatile String lastStatusError;

    @PostConstruct
    void init() {
        int core = Math.max(1, agentConfig.getJobCorePoolSize());
        int max = Math.max(core, agentConfig.getJobMaxPoolSize());
        int queue = Math.max(16, agentConfig.getJobQueueCapacity());
        executorService = new ThreadPoolExecutor(core, max, 60L, TimeUnit.SECONDS,
            new LinkedBlockingQueue<>(queue),
            r -> {
                Thread t = new Thread(r, "dde-job-executor");
                t.setDaemon(true);
                return t;
            },
            new ThreadPoolExecutor.CallerRunsPolicy());
        logger.info("JobExecutor 初始化：core={}, max={}, queue={}", core, max, queue);
    }

    @PreDestroy
    void destroy() {
        if (executorService != null) {
            executorService.shutdown();
        }
    }

    /**
     * 提交作业：创建 PENDING 实例（立即可消费，由 {@link JobRunPoller} 轮询消费）。
     *
     * @return 作业运行实例ID；不可运行或已有运行中实例时返回 null。
     */
    public String submit(String optApiId, JobTriggerType triggerType, Date businessDate,
                         String parentRunId, int retryAttempt) {
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null || !api.canRunAsNormal()) {
            logger.warn("作业 {} 不可运行（不存在或已禁用），跳过提交", optApiId);
            return null;
        }
        JobConfig jobConfig = JobConfig.fromExtProps(api.getExtProps());
        Date effectiveBusinessDate = businessDate;
        if (effectiveBusinessDate == null
            && triggerType != JobTriggerType.BACKFILL
            && triggerType != JobTriggerType.UPSTREAM
            && triggerType != JobTriggerType.RETRY) {
            effectiveBusinessDate = businessDateResolver.resolve(jobConfig, DatetimeOpt.currentUtilDate(), agentTimeZone());
        }
        JobRun run = jobRunManager.createJobRun(null, optApiId, api.getTopUnit(), api.getApplicationId(),
            effectiveBusinessDate, triggerType.name(), parentRunId, retryAttempt, null, null);
        logger.info("作业已入队（PENDING）：optApiId={}, runId={}, trigger={}, businessDate={}",
            optApiId, run.getRunId(), triggerType, effectiveBusinessDate);
        return run.getRunId();
    }

    /**
     * 补数据（M0.4）：按 businessDate 区间逐日创建 BACKFILL 作业（PENDING）。
     * 每个日期通过 dedupeKey 原子入队；同一日期的重复 backfill 请求返回同一实例。
     */
    public void submitBackfill(String optApiId, Date startDate, Date endDate) {
        if (startDate == null || endDate == null) {
            return;
        }
        Date day = DatetimeOpt.truncateToDay(startDate);
        Date end = DatetimeOpt.truncateToDay(endDate);
        int count = 0;
        while (!day.after(end)) {
            submit(optApiId, JobTriggerType.BACKFILL, day, null, 0);
            day = DatetimeOpt.addDays(day, 1);
            count++;
        }
        logger.info("补数据已入队：optApiId={}, 区间={}~{}, 共 {} 天", optApiId, startDate, endDate, count);
    }

    /**
     * 供 {@link JobRunPoller} 抢占成功后调用：提交执行池异步执行。
     */
    public void execute(String runId, String optApiId) {
        executorService.submit(() -> doExecute(runId, optApiId));
    }

    private void doExecute(String runId, String optApiId) {
        // P0-5：创建并注册取消令牌，供 scanCancellation 桥接控制面取消（控制面改 DB CANCELLED → 本 agent 扫描触发）
        DataOptCancellationToken token = new DataOptCancellationToken();
        activeTokens.put(runId, token);
        try {
            // markRunning 已由 JobRunPoller 抢占时完成
            DataOptResult result = runOptApi.callApiForJob(optApiId, runId, token, null);
            if (token.isCancelled()) {
                // 已被取消：状态已由控制面 markCancelled，不计失败、不重试
                logger.info("作业已取消：runId={}", runId);
                return;
            }
            if (result == null) {
                // P1-3：空结果视为失败（防御 callApiForJob 异常返回 null），不能当成功
                logger.warn("作业运行返回空结果：runId={}", runId);
                jobRunManager.markFailed(runId, "作业执行返回空结果");
                scheduleRetry(optApiId, runId);
            } else if (result.hasErrors()) {
                String msg = safeErrorMsg(result);
                logger.warn("作业运行失败：runId={}, msg={}", runId, msg);
                jobRunManager.markFailed(runId, msg);
                scheduleRetry(optApiId, runId);
            } else {
                jobRunManager.markSuccess(runId);
                logger.info("作业运行成功：runId={}", runId);
                // M0.4 DAG 依赖触发下游（推模式，下游 submit 创建 PENDING，轮询器消费）
                JobRun run = jobRunManager.getJobRun(runId);
                Date businessDate = run == null ? null : run.getBusinessDate();
                triggerDownstream(optApiId, runId, businessDate);
            }
        } catch (Exception e) {
            if (token.isCancelled()) {
                logger.info("作业已取消（异常路径）：runId={}", runId);
                return;
            }
            logger.error("作业运行异常：runId={}", runId, e);
            jobRunManager.markFailed(runId, e.getMessage());
            scheduleRetry(optApiId, runId);
        } finally {
            activeTokens.remove(runId, token);
        }
    }

    /**
     * DAG 依赖触发（推模式，M0.4）：查找以 optApiId 为上游的下游作业。
     * 多上游 barrier（P0-3）：仅当该下游在当前 businessDate 下的所有上游均 SUCCESS 才提交，
     * 避免"A+B→C 时 A 先成功就误触发 C"。hasActive 仍负责并发去重。
     * MVP 全扫描 taskType=T 作业解析 upstreamDeps（作业数有限可接受）；不检测循环依赖（由作业配置保证无环）。
     */
    private void triggerDownstream(String upstreamApiId, String upstreamRunId, Date businessDate) {
        Map<String, Object> filter = new HashMap<>(4);
        filter.put("taskType", ConstantValue.TASK_TYPE_TIMER);
        filter.put("deleted", false);
        List<OptApiInfo> timerJobs = optApiInfoDao.listObjectsByProperties(filter);
        if (timerJobs == null || timerJobs.isEmpty()) {
            return;
        }
        for (OptApiInfo job : timerJobs) {
            if (upstreamApiId.equals(job.getOptApiId())) {
                continue;
            }
            JobConfig config = JobConfig.fromExtProps(job.getExtProps());
            List<String> deps = config.getUpstreamDeps();
            String upstreamTopUnit = findApiTopUnit(upstreamApiId);
            if (StringUtils.isBlank(job.getTopUnit()) || StringUtils.isBlank(upstreamTopUnit)
                || !StringUtils.equals(job.getTopUnit(), upstreamTopUnit)) {
                logger.warn("跳过跨租户 DAG 依赖：upstreamApiId={}, downstreamApiId={}",
                    upstreamApiId, job.getOptApiId());
                continue;
            }
            // barrier：上游之一是刚成功的 upstreamApiId，且该下游全部上游在当前 businessDate 下都 SUCCESS
            if (deps.contains(upstreamApiId)
                && deps.stream().allMatch(dep -> jobRunManager.hasSuccessRun(dep, businessDate, job.getTopUnit()))) {
                submit(job.getOptApiId(), JobTriggerType.UPSTREAM, businessDate, upstreamRunId, 0);
            }
        }
    }

    /**
     * 失败重试（M0.3 + P0-4）：读取 JobConfig.retryCount，未超限则创建带 NEXT_RETRY_TIME 的 RETRY PENDING
     * （持久化到 DB，agent 重启后由 JobRunPoller 继续消费，不丢），并复制失败实例的 progressJson 作为断点，
     * 使重试从断点继续而非从空进度开始。
     */
    private void scheduleRetry(String optApiId, String failedRunId) {
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null) {
            return;
        }
        JobConfig config = JobConfig.fromExtProps(api.getExtProps());
        if (config.getRetryCount() <= 0) {
            alertFailure(api, config, failedRunId); // 未配置重试，失败即告警
            return;
        }
        JobRun failedRun = jobRunManager.getJobRun(failedRunId);
        int nextAttempt = (failedRun == null ? 0 : failedRun.getRetryAttempt()) + 1;
        if (nextAttempt > config.getRetryCount()) {
            logger.warn("作业 {} 重试耗尽（{} 次），最终失败；lastFailedRunId={}",
                optApiId, config.getRetryCount(), failedRunId);
            alertFailure(api, config, failedRunId); // 重试耗尽告警
            return;
        }
        long delay = config.getRetryIntervalSeconds();
        Date nextRetryTime = new Date(System.currentTimeMillis() + delay * 1000L);
        Date businessDate = failedRun == null ? null : failedRun.getBusinessDate();
        JSONObject progress = jobRunManager.getProgress(failedRunId);
        String rootDedupe = failedRun == null ? failedRunId : failedRun.getDedupeKey();
        String retryDedupe = (rootDedupe == null ? failedRunId : rootDedupe) + "|attempt=" + nextAttempt;
        JobRun retryRun = jobRunManager.createJobRun(null, optApiId, api.getTopUnit(), api.getApplicationId(),
            businessDate, JobTriggerType.RETRY.name(), failedRunId, nextAttempt, nextRetryTime,
            retryDedupe, progress);
        retryEnqueueCount.incrementAndGet();
        logger.info("作业 {} 重试已入队（PENDING，{}s 后到点）：第 {}/{} 次，retryRunId={}",
            optApiId, delay, nextAttempt, config.getRetryCount(), retryRun.getRunId());
    }

    /**
     * 取消桥接（P0-5）：周期扫描正在执行的作业，若控制面已将其置为 CANCELLED，则触发取消令牌，
     * 引擎在下一个算子检查点（checkExecutionAllowed）抛异常停止。单 agent 前提下无需跨进程消息。
     */
    @Scheduled(fixedDelayString = "${agent.jobCancelScanMs:5000}")
    public void scanCancellation() {
        if (activeTokens.isEmpty()) {
            return;
        }
        for (Map.Entry<String, DataOptCancellationToken> entry : activeTokens.entrySet()) {
            try {
                JobRun run = jobRunManager.getJobRun(entry.getKey());
                if (run != null && JobRunState.CANCELLED.name().equals(run.getJobState())) {
                    entry.getValue().cancel("用户取消");
                }
            } catch (Exception e) {
                logger.error("扫描取消状态失败：runId={}", entry.getKey(), e);
            }
        }
    }

    /**
     * stale RUNNING 回收（P0-5）：agent 重启/崩溃后，遗留的 RUNNING 实例（无活跃执行线程）按 BEGIN_TIME
     * 超过阈值回收为 FAILED 并触发重试。复用现有 BEGIN_TIME，不引入 lease/workerId（P6 简洁）；
     * 本 agent 正在执行（在 activeTokens 中）的不回收。
     */
    @Scheduled(fixedDelayString = "${agent.jobStaleScanMs:30000}")
    public void scanStaleRunning() {
        try {
            List<JobRun> running = jobRunManager.listByState(JobRunState.RUNNING.name());
            if (running == null || running.isEmpty()) {
                staleCandidateCount = 0;
                return;
            }
            long now = System.currentTimeMillis();
            long staleMs = Math.max(60L, agentConfig.getJobStaleSeconds()) * 1000L;
            int candidates = 0;
            for (JobRun run : running) {
                if (run.getBeginTime() == null || activeTokens.containsKey(run.getRunId())) {
                    continue;
                }
                if (now - run.getBeginTime().getTime() > staleMs) {
                    candidates++;
                    logger.warn("回收 stale RUNNING：runId={}, optApiId={}, beginTime={}",
                        run.getRunId(), run.getOptApiId(), run.getBeginTime());
                    jobRunManager.markFailed(run.getRunId(), "agent 重启/超时回收 stale RUNNING");
                    scheduleRetry(run.getOptApiId(), run.getRunId());
                }
            }
            staleCandidateCount = candidates;
        } catch (Exception e) {
            lastStatusError = e.getMessage();
            logger.error("扫描 stale RUNNING 失败", e);
        }
    }

    /**
     * 失败告警（M0.5）：复用平台 NotificationCenter 向 alertTargets 发内部消息。
     */
    private void alertFailure(OptApiInfo api, JobConfig config, String failedRunId) {
        List<String> targets = config.getAlertTargets();
        if (targets == null || targets.isEmpty()) {
            return;
        }
        JobRun failedRun = jobRunManager.getJobRun(failedRunId);
        String errorMsg = failedRun == null ? "" : failedRun.getErrorMessage();
        NoticeMessage message = NoticeMessage.create()
            .subject("数据中台作业失败告警: " + api.getOptName())
            .content(String.format("作业 %s 运行失败（最终）。\nrunId: %s\n错误: %s",
                api.getOptApiId(), failedRunId, errorMsg))
            .topUnit(api.getTopUnit());
        for (String receiver : targets) {
            try {
                notificationCenter.sendMessageAppointedType(NotificationCenter.SEND_TYPE_INNER,
                    "taskAgent", receiver, message);
            } catch (Exception e) {
                alertFailureCount.incrementAndGet();
                lastStatusError = e.getMessage();
                logger.error("发送作业失败告警失败: receiver={}, runId={}", receiver, failedRunId, e);
            }
        }
    }

    private static String safeErrorMsg(DataOptResult result) {
        try {
            ResponseData err = result.makeErrorResponse();
            return err == null ? "unknown error" : err.getMessage();
        } catch (Exception e) {
            return "error: " + e.getMessage();
        }
    }

    private TimeZone agentTimeZone() {
        String configured = agentConfig.getTimeZone();
        if (configured == null || configured.isBlank()) {
            return TimeZone.getDefault();
        }
        return TimeZone.getTimeZone(configured);
    }

    /** 供 Poller 记录从入队到原子 claim 的延迟。 */
    void recordClaim(JobRun run) {
        long latency = run == null || run.getCreateTime() == null
            ? 0L : Math.max(0L, System.currentTimeMillis() - run.getCreateTime().getTime());
        lastClaimLatencyMs.set(latency);
        maxClaimLatencyMs.accumulateAndGet(latency, Math::max);
    }

    public JobExecutorStatus getStatus() {
        JobExecutorStatus status = new JobExecutorStatus();
        status.setObservedAt(new Date());
        status.setActiveExecutionCount(activeTokens.size());
        status.setStaleCandidateCount(staleCandidateCount);
        status.setLastClaimLatencyMs(lastClaimLatencyMs.get());
        status.setMaxClaimLatencyMs(maxClaimLatencyMs.get());
        status.setRetryEnqueueCount(retryEnqueueCount.get());
        status.setAlertFailureCount(alertFailureCount.get());
        status.setLastError(lastStatusError);
        try {
            List<JobRun> pending = jobRunManager.listPendingDue();
            List<JobRun> running = jobRunManager.listByState(JobRunState.RUNNING.name());
            status.setPendingDueCount(pending == null ? 0 : pending.size());
            status.setRunningCount(running == null ? 0 : running.size());
        } catch (Exception e) {
            status.setLastError(e.getMessage());
        }
        return status;
    }

    private String findApiTopUnit(String optApiId) {
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        return api == null ? null : api.getTopUnit();
    }
}
