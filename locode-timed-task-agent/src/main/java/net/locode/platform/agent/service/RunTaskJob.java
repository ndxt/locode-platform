package net.locode.platform.agent.service;

import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.dde.engine.JobTriggerType;
import net.locode.platform.dde.po.OptApiInfo;
import org.apache.commons.lang3.StringUtils;
import org.quartz.Job;
import org.quartz.JobDataMap;
import org.quartz.JobExecutionContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Quartz 定时任务入口：将定时触发的 API 提交为作业异步执行（由 {@link JobExecutor} 创建 JobRun、
 * 线程池执行并联动状态机）。
 *
 * <p>本类只负责" Quartz 触发 → 提交作业"，不再同步执行 API；作业级并发由 JobExecutor.hasActive 控制，
 * Quartz 触发层的瞬时去重由 runningTask 锁控制。</p>
 *
 * @author zhf
 */
public class RunTaskJob implements Job {
    public static final String TASK_API_ID = "taskApiId";
    private static final String LEGACY_TASK_EXCHANGE = "taskExchange";

    private static final ConcurrentHashMap<String, AtomicBoolean> runningTask
            = new ConcurrentHashMap<>(128);
    private static final Logger logger = LoggerFactory.getLogger(RunTaskJob.class);

    private final JobExecutor jobExecutor;

    public RunTaskJob(JobExecutor jobExecutor) {
        this.jobExecutor = jobExecutor;
    }

    @Override
    public void execute(JobExecutionContext context) {
        JobDataMap paramMap = context.getMergedJobDataMap();
        String apiId = paramMap.getString(TASK_API_ID);
        if (StringUtils.isBlank(apiId)) {
            Object legacyTask = paramMap.get(LEGACY_TASK_EXCHANGE);
            if (legacyTask instanceof OptApiInfo apiInfo) {
                apiId = apiInfo.getOptApiId();
            }
        }
        if (StringUtils.isBlank(apiId)) {
            logger.error("定时任务参数缺失，无法确定任务ID");
            return;
        }

        AtomicBoolean taskLock = runningTask.computeIfAbsent(apiId, ignored -> new AtomicBoolean());
        if (!taskLock.compareAndSet(false, true)) {
            logger.info("任务：{} 仍在执行中，忽略当前执行周期", apiId);
            return;
        }
        try {
            logger.info("execute scheduled task, taskId:{}, scheduledTime:{}, nextFireTime:{}",
                apiId, context.getScheduledFireTime(), context.getNextFireTime());
            // 提交为作业异步执行：JobExecutor 创建 JobRun + 线程池执行 + 状态机联动
            // P1-2：业务日期取当天（截断到日），使多上游 DAG barrier 能按业务日期对齐（T-1 等表达式解析留后续）
            jobExecutor.submit(apiId, JobTriggerType.CRON,
                DatetimeOpt.truncateToDay(DatetimeOpt.currentUtilDate()), null, 0);
        } catch (RuntimeException e) {
            logger.error("提交定时作业失败，taskId: {}", apiId, e);
        } finally {
            runningTask.remove(apiId, taskLock);
        }
    }
}
