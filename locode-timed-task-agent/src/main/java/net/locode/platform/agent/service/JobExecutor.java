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
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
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
 * 数据中台作业执行器（PENDING 队列模式）。
 *
 * <p>所有触发（CRON/MANUAL/BACKFILL/UPSTREAM/RETRY）都只创建 PENDING JobRun；
 * 由 {@link JobRunPoller} 轮询 PENDING → markRunning 抢占（CAS，多 agent 竞争）→ 调用 {@link #execute} 异步执行。</p>
 *
 * <p>能力：异步执行 + 状态机（M0.2）、失败重试（M0.3）、DAG 依赖触发 + 补数据（M0.4）。
 * 失败告警（M0.5）在 {@link #scheduleRetry} 重试耗尽处扩展。</p>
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
    private NotificationCenter notificationCenter;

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
     * 提交作业：创建 PENDING 实例（不直接执行，由 {@link JobRunPoller} 轮询消费）。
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
        logger.info("作业已入队（PENDING）：optApiId={}, runId={}, trigger={}, businessDate={}",
            optApiId, run.getRunId(), triggerType, businessDate);
        return run.getRunId();
    }

    /**
     * 补数据（M0.4）：按 businessDate 区间逐日创建 BACKFILL 作业（PENDING）。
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
        logger.info("补数据已入队：optApiId={}, 区间={}~{}, 共 {} 天", optApiId, startDate, endDate, count);
    }

    /**
     * 供 {@link JobRunPoller} 抢占成功后调用：提交执行池异步执行。
     */
    public void execute(String runId, String optApiId) {
        executorService.submit(() -> doExecute(runId, optApiId));
    }

    private void doExecute(String runId, String optApiId) {
        try {
            // markRunning 已由 JobRunPoller 抢占时完成
            DataOptResult result = runOptApi.callApiForJob(optApiId, runId, null);
            if (result != null && result.hasErrors()) {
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
            logger.error("作业运行异常：runId={}", runId, e);
            jobRunManager.markFailed(runId, e.getMessage());
            scheduleRetry(optApiId, runId);
        }
    }

    /**
     * DAG 依赖触发（推模式，M0.4）：查找以 optApiId 为上游的下游作业，逐个 submit（创建 PENDING）。
     * MVP 全扫描 taskType=T 作业解析 upstreamDeps（作业数有限可接受）；
     * 不检测循环依赖（由作业配置保证无环），后续可加反向索引与环检测优化。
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
                submit(job.getOptApiId(), JobTriggerType.UPSTREAM, businessDate, upstreamRunId, 0);
            }
        }
    }

    /**
     * 失败重试（M0.3）：读取 JobConfig.retryCount，未超限则延迟创建 RETRY 作业（PENDING，由轮询器消费）。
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
        String topUnit = api.getTopUnit();
        String applicationId = api.getApplicationId();
        Date businessDate = failedRun == null ? null : failedRun.getBusinessDate();
        logger.info("作业 {} 将在 {}s 后创建重试实例（第 {}/{} 次）", optApiId, delay, nextAttempt, config.getRetryCount());
        retryScheduler.schedule(() -> {
            try {
                // 重试 PENDING：triggerType=RETRY，parentRunId 关联上次失败（重试链），retryAttempt 递增
                // 由 JobRunPoller 轮询消费
                jobRunManager.createJobRun(null, optApiId, topUnit, applicationId,
                    businessDate, JobTriggerType.RETRY.name(), failedRunId, nextAttempt);
            } catch (Exception e) {
                logger.error("创建重试作业失败：optApiId={}, failedRunId={}", optApiId, failedRunId, e);
            }
        }, delay, TimeUnit.SECONDS);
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
}
