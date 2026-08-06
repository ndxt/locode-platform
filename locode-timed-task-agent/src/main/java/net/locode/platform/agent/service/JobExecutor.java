package net.locode.platform.agent.service;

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
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * 数据中台作业执行器：把"一次 DDE API 调用"封装为"一个作业实例"异步执行，
 * 并联动 JobRun 状态机（PENDING → RUNNING → SUCCESS/FAILED）。
 *
 * <p>提交后立即返回 runId，不阻塞调用方；执行在线程池中异步进行。
 * 同一 optApiId 已有 PENDING/RUNNING 实例时跳过（并发控制）。</p>
 *
 * <p>失败重试（M0.3）：按 {@link JobConfig#getRetryCount()} 延迟重试，重试实例 triggerType=RETRY、
 * parentRunId 关联上次失败实例、retryAttempt 递增；重试耗尽则终态 FAILED。
 * 断点续跑依赖 progress_json（M0.1 {@link JobRunManager#updateProgress}）+
 * jobContext 算子（M0.6）读 progress 跳过已完成批次。</p>
 *
 * <p>依赖触发下游（M0.4）、失败告警（M0.5）在 {@link #executeRun} 扩展。</p>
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
                // M0.4 依赖触发下游 在此扩展
            }
        } catch (Exception e) {
            logger.error("作业运行异常：runId={}", runId, e);
            jobRunManager.markFailed(runId, e.getMessage());
            scheduleRetry(optApiId, runId);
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
