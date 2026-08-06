package net.locode.platform.agent.service;

import com.centit.support.algorithm.DatetimeOpt;
import jakarta.annotation.PostConstruct;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.JobConfig;
import net.locode.platform.dde.engine.JobTriggerType;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * 数据中台作业执行器：把"一次 DDE API 调用"封装为"一个作业实例"异步执行，
 * 并联动 JobRun 状态机（PENDING → RUNNING → SUCCESS/FAILED）。
 *
 * <p>能力：</p>
 * <ul>
 *   <li>M0.2 异步执行 + 状态机（submit/executeRun + hasActive 并发控制）</li>
 *   <li>M0.3 失败重试（scheduleRetry，triggerType=RETRY，retryAttempt 递增）；
 *       断点续跑依赖 progress_json + jobContext 算子（M0.6）</li>
 *   <li>M0.4 DAG 依赖触发（triggerDownstream，推模式，成功后触发下游）+ 补数据（submitBackfill）</li>
 * </ul>
 *
 * <p>失败告警（M0.5）在 {@link #scheduleRetry} 重试耗尽处扩展。</p>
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

    private ThreadPoolExecutor executorService;
    private ScheduledExecutorService retryScheduler;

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
        retryScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "dde-job-retry");
            t.setDaemon(true);
            return t;
        });
        logger.info("JobExecutor 初始化：core={}, max={}, queue={}", core, max, queue);
    }

    /**
     * 提交作业：创建 PENDING 实例并异步执行。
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
        if (jobRunManager.hasActive(optApiId)) {
            logger.info("作业 {} 已有运行中/待执行实例，跳过本次触发", optApiId);
            return null;
        }
        JobRun run = jobRunManager.createJobRun(null, optApiId, api.getTopUnit(), api.getApplicationId(),
            businessDate, triggerType.name(), parentRunId, retryAttempt);
        String runId = run.getRunId();
        executorService.submit(() -> executeRun(runId, optApiId));
        logger.info("作业已提交：optApiId={}, runId={}, trigger={}, businessDate={}",
            optApiId, runId, triggerType, businessDate);
        return runId;
    }

    /**
     * 补数据（M0.4）：按 businessDate 区间逐日提交作业（BACKFILL）。
     * businessDateExpr 的复杂解析（如 T-1）后续阶段补，M0.4 按日期本身逐日。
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
        logger.info("补数据提交：optApiId={}, 区间={}~{}, 共 {} 天", optApiId, startDate, endDate, count);
    }

    private void executeRun(String runId, String optApiId) {
        try {
            jobRunManager.markRunning(runId);
            DataOptResult result = runOptApi.callApiForJob(optApiId, runId, null);
            if (result != null && result.hasErrors()) {
                String msg = safeErrorMsg(result);
                logger.warn("作业运行失败：runId={}, msg={}", runId, msg);
                jobRunManager.markFailed(runId, msg);
                scheduleRetry(optApiId, runId);
            } else {
                jobRunManager.markSuccess(runId);
                logger.info("作业运行成功：runId={}", runId);
                // M0.4 DAG 依赖触发下游（推模式）
                JobRun run = jobRunManager.getJobRun(runId);
                Date businessDate = run == null ? null : run.getBusinessDate();
                triggerDownstream(optApiId, runId, businessDate);
            }
        } catch (Exception e) {
            logger.error("作业运行异常：runId={}", runId, e);
            jobRunManager.markFailed(runId, e.getMessage());
            scheduleRetry(optApiId, runId);
        }
    }

    /**
     * DAG 依赖触发（推模式，M0.4）：查找以 optApiId 为上游的下游作业，逐个触发。
     * MVP 全扫描 taskType=T 作业解析 upstreamDeps（作业数有限可接受）；
     * 不检测循环依赖（由作业配置保证无环），后续可加反向索引与环检测优化。
     * 多 agent 分片时，下游 submit 受 hasActive 控制，不会重复执行。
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
            if (config.getUpstreamDeps().contains(upstreamApiId)) {
                // 下游：UPSTREAM 触发，parentRunId 关联上游，businessDate 对齐
                submit(job.getOptApiId(), JobTriggerType.UPSTREAM, businessDate, upstreamRunId, 0);
            }
        }
    }

    /**
     * 失败重试（M0.3）：读取 JobConfig.retryCount，未超限则延迟创建重试实例并执行。
     */
    private void scheduleRetry(String optApiId, String failedRunId) {
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null) {
            return;
        }
        JobConfig config = JobConfig.fromExtProps(api.getExtProps());
        if (config.getRetryCount() <= 0) {
            // 未配置重试；M0.5 告警在此扩展
            return;
        }
        JobRun failedRun = jobRunManager.getJobRun(failedRunId);
        int nextAttempt = (failedRun == null ? 0 : failedRun.getRetryAttempt()) + 1;
        if (nextAttempt > config.getRetryCount()) {
            logger.warn("作业 {} 重试耗尽（{} 次），最终失败；lastFailedRunId={}",
                optApiId, config.getRetryCount(), failedRunId);
            // M0.5 最终失败告警在此扩展
            return;
        }
        long delay = config.getRetryIntervalSeconds();
        String topUnit = api.getTopUnit();
        String applicationId = api.getApplicationId();
        Date businessDate = failedRun == null ? null : failedRun.getBusinessDate();
        logger.info("作业 {} 将在 {}s 后重试（第 {}/{} 次）", optApiId, delay, nextAttempt, config.getRetryCount());
        retryScheduler.schedule(() -> {
            try {
                // 重试实例：triggerType=RETRY，parentRunId 关联上次失败实例（重试链），retryAttempt 递增
                JobRun retryRun = jobRunManager.createJobRun(null, optApiId, topUnit, applicationId,
                    businessDate, JobTriggerType.RETRY.name(), failedRunId, nextAttempt);
                executorService.submit(() -> executeRun(retryRun.getRunId(), optApiId));
            } catch (Exception e) {
                logger.error("调度作业重试失败：optApiId={}, failedRunId={}", optApiId, failedRunId, e);
            }
        }, delay, TimeUnit.SECONDS);
    }

    private static String safeErrorMsg(DataOptResult result) {
        try {
            ResponseData err = result.makeErrorResponse();
            return err == null ? "unknown error" : err.getMessage();
        } catch (Exception e) {
            return "error: " + e.getMessage();
        }
    }
}
