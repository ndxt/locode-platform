package net.locode.platform.agent.service;

import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.po.OptApiInfo;
import org.apache.commons.lang3.StringUtils;
import org.quartz.JobDataMap;
import org.quartz.Job;
import org.quartz.JobExecutionContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * @author zhf
 */
public class RunTaskJob implements Job {
    public static final String TASK_API_ID = "taskApiId";
    private static final String LEGACY_TASK_EXCHANGE = "taskExchange";

    private static final ConcurrentHashMap<String, AtomicBoolean> runningTask
            = new ConcurrentHashMap<>(128);
    private static final Logger logger = LoggerFactory.getLogger(RunTaskJob.class);

    private final RunOptApi runOptApi;

    public RunTaskJob(RunOptApi runOptApi) {
        this.runOptApi = runOptApi;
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
            runOptApi.callApiFromAgent(apiId);
        } catch (RuntimeException e) {
            logger.error("执行定时任务失败，taskId: {}", apiId, e);
        } finally {
            runningTask.remove(apiId, taskLock);
        }
    }
}
