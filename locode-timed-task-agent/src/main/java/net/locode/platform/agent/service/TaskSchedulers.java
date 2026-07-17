package net.locode.platform.agent.service;

import jakarta.annotation.PostConstruct;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.agent.dto.ScheduledTaskStatus;
import net.locode.platform.agent.dto.TaskSchedulerStatus;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import org.apache.commons.lang3.StringUtils;
import org.quartz.CronExpression;
import org.quartz.CronScheduleBuilder;
import org.quartz.CronTrigger;
import org.quartz.JobBuilder;
import org.quartz.JobDataMap;
import org.quartz.JobDetail;
import org.quartz.JobExecutionContext;
import org.quartz.JobKey;
import org.quartz.Scheduler;
import org.quartz.SchedulerException;
import org.quartz.Trigger;
import org.quartz.TriggerBuilder;
import org.quartz.TriggerKey;
import org.quartz.impl.matchers.GroupMatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.text.ParseException;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Refreshes the tasks assigned to this agent and reconciles them with Quartz.
 *
 * <p>The agent owns one dedicated Quartz group. The database is the source of
 * truth for the expected task set, while Quartz is reconciled on every refresh.
 * This deliberately avoids a global configuration hash: a partial scheduler
 * failure must be retried during the next refresh even when the database has
 * not changed.</p>
 *
 * @author zhf
 */
@Service
public class TaskSchedulers {

    private static final Logger logger = LoggerFactory.getLogger(TaskSchedulers.class);

    /** All jobs in this group belong to this Agent instance. */
    static final String TASK_GROUP = "locode-timed-task-agent";

    private final OptApiInfoDao optApiInfoDao;
    private final Scheduler scheduler;
    private final OperationLogWriter operationLogWriter;
    private final Map<String, Object> queryParams = new HashMap<>(8);

    private volatile Date lastRefreshTime;
    private volatile Date lastSuccessfulRefreshTime;
    private volatile boolean lastRefreshSuccessful;
    private volatile String lastRefreshError;
    private volatile int configuredTaskCount;
    private volatile Map<String, TaskDefinition> validTaskDefinitions = Collections.emptyMap();

    public TaskSchedulers(OptApiInfoDao optApiInfoDao,
                          Scheduler scheduler,
                          OperationLogWriter operationLogWriter,
                          AgentConfig agentConfig) {
        this.optApiInfoDao = optApiInfoDao;
        this.scheduler = scheduler;
        this.operationLogWriter = operationLogWriter;
        queryParams.put("taskType", ConstantValue.TASK_TYPE_TIMER);
        queryParams.put("optStatus", "N");
        queryParams.put("deleted", false);
        if (agentConfig.getIncludeApps() != null && agentConfig.getIncludeApps().length > 0) {
            queryParams.put("applicationId_in", agentConfig.getIncludeApps());
        }
        if (agentConfig.getIncludeModules() != null && agentConfig.getIncludeModules().length > 0) {
            queryParams.put("moduleId_in", agentConfig.getIncludeModules());
        }
        if (agentConfig.getExcludeApps() != null && agentConfig.getExcludeApps().length > 0) {
            queryParams.put("applicationId_ni", agentConfig.getExcludeApps());
        }
        if (agentConfig.getExcludeModules() != null && agentConfig.getExcludeModules().length > 0) {
            queryParams.put("moduleId_ni", agentConfig.getExcludeModules());
        }
    }

    /**
     * Reconciles the database task set with the Agent-owned Quartz group.
     * Every task operation is isolated so one bad task does not prevent the
     * remaining tasks from being refreshed or retried on the next cycle.
     */
    private void refreshTask() {
        lastRefreshTime = new Date();
        final List<OptApiInfo> taskList;
        try {
            taskList = optApiInfoDao.listObjectsByProperties(queryParams);
        } catch (RuntimeException e) {
            lastRefreshSuccessful = false;
            lastRefreshError = errorMessage(e);
            logSchedulerError("loadTasks", queryParams, e);
            return;
        }

        Set<JobKey> expectedJobs = new HashSet<>();
        Map<String, TaskDefinition> definitions = new LinkedHashMap<>();
        if (taskList != null) {
            for (OptApiInfo apiInfo : taskList) {
                if (reconcileTask(apiInfo, expectedJobs)) {
                    definitions.put(apiInfo.getOptApiId(), new TaskDefinition(
                            apiInfo.getOptApiId(),
                            StringUtils.defaultIfBlank(apiInfo.getOptName(), apiInfo.getOptApiId()),
                            apiInfo.getTaskCron()));
                }
            }
        }
        removeObsoleteTasks(expectedJobs);
        configuredTaskCount = taskList == null ? 0 : taskList.size();
        validTaskDefinitions = Collections.unmodifiableMap(definitions);
        lastSuccessfulRefreshTime = new Date();
        lastRefreshSuccessful = true;
        lastRefreshError = null;
    }

    private boolean reconcileTask(OptApiInfo apiInfo, Set<JobKey> expectedJobs) {
        if (apiInfo == null || StringUtils.isBlank(apiInfo.getOptApiId())) {
            logger.error("跳过没有任务 ID 的定时任务配置");
            return false;
        }

        JobKey jobKey = taskJobKey(apiInfo.getOptApiId());
        if (StringUtils.isBlank(apiInfo.getTaskCron())) {
            deleteTask(jobKey, apiInfo, "empty cron expression");
            return false;
        }
        if (!isValidCron(apiInfo.getTaskCron())) {
            logger.error("任务 {} 的 Cron 表达式非法，将停用本地任务: {}",
                    apiInfo.getOptApiId(), apiInfo.getTaskCron());
            deleteTask(jobKey, apiInfo, "invalid cron expression");
            return false;
        }

        // A valid task remains expected even when its Quartz operation fails;
        // the next refresh must retry it rather than treating it as obsolete.
        expectedJobs.add(jobKey);
        try {
            JobDetail currentJob = scheduler.getJobDetail(jobKey);
            TriggerKey triggerKey = taskTriggerKey(apiInfo.getOptApiId());
            Trigger currentTrigger = scheduler.getTrigger(triggerKey);
            if (!isManagedTask(currentJob, currentTrigger, apiInfo.getOptApiId())) {
                replaceTask(jobKey, triggerKey, currentJob, currentTrigger, apiInfo.getTaskCron());
                return true;
            }

            CronTrigger cronTrigger = (CronTrigger) currentTrigger;
            if (!apiInfo.getTaskCron().equals(cronTrigger.getCronExpression())) {
                Date nextFireTime = scheduler.rescheduleJob(triggerKey,
                        buildTrigger(jobKey, triggerKey, apiInfo.getTaskCron()));
                if (nextFireTime == null) {
                    throw new SchedulerException("任务触发器不存在: " + triggerKey);
                }
                logger.info("updated scheduled task {}, cron: {}",
                        apiInfo.getOptApiId(), apiInfo.getTaskCron());
            }
        } catch (SchedulerException | RuntimeException e) {
            logSchedulerError("reconcileTask", apiInfo, e);
        }
        return true;
    }

    private boolean isManagedTask(JobDetail jobDetail, Trigger trigger, String taskApiId) {
        if (jobDetail == null || !RunTaskJob.class.equals(jobDetail.getJobClass())) {
            return false;
        }
        JobDataMap dataMap = jobDetail.getJobDataMap();
        if (!taskApiId.equals(dataMap.getString(RunTaskJob.TASK_API_ID))) {
            return false;
        }
        return trigger instanceof CronTrigger
                && taskJobKey(taskApiId).equals(trigger.getJobKey());
    }

    private void replaceTask(JobKey jobKey,
                             TriggerKey triggerKey,
                             JobDetail currentJob,
                             Trigger currentTrigger,
                             String cronExpression) throws SchedulerException {
        if (currentJob != null) {
            scheduler.deleteJob(jobKey);
        } else if (currentTrigger != null) {
            scheduler.unscheduleJob(triggerKey);
        }
        scheduler.scheduleJob(buildJobDetail(jobKey, jobKey.getName()),
                buildTrigger(jobKey, triggerKey, cronExpression));
        logger.info("created scheduled task {}, cron: {}", jobKey.getName(), cronExpression);
    }

    private void removeObsoleteTasks(Set<JobKey> expectedJobs) {
        try {
            Set<JobKey> actualJobs = scheduler.getJobKeys(GroupMatcher.jobGroupEquals(TASK_GROUP));
            for (JobKey actualJob : actualJobs) {
                if (!expectedJobs.contains(actualJob)) {
                    deleteTask(actualJob, null, "task no longer assigned to this agent");
                }
            }

            // A manually removed Job can leave an orphan Trigger in a persistent
            // store. Clean it up as well, while retaining triggers for tasks that
            // are expected and will be reconciled on the next pass.
            Set<TriggerKey> actualTriggers =
                    scheduler.getTriggerKeys(GroupMatcher.triggerGroupEquals(TASK_GROUP));
            for (TriggerKey triggerKey : actualTriggers) {
                JobKey expectedJob = JobKey.jobKey(triggerKey.getName(), TASK_GROUP);
                if (!expectedJobs.contains(expectedJob)) {
                    scheduler.unscheduleJob(triggerKey);
                }
            }
        } catch (SchedulerException | RuntimeException e) {
            logSchedulerError("removeObsoleteTasks", TASK_GROUP, e);
        }
    }

    private void deleteTask(JobKey jobKey, OptApiInfo apiInfo, String reason) {
        try {
            boolean deleted = scheduler.deleteJob(jobKey);
            if (deleted) {
                logger.info("deleted scheduled task {}, reason: {}", jobKey.getName(), reason);
            } else {
                TriggerKey triggerKey = taskTriggerKey(jobKey.getName());
                if (scheduler.checkExists(triggerKey)) {
                    scheduler.unscheduleJob(triggerKey);
                    logger.info("deleted orphan trigger {}, reason: {}",
                            triggerKey, reason);
                }
            }
        } catch (SchedulerException | RuntimeException e) {
            logSchedulerError("deleteTask", apiInfo == null ? jobKey : apiInfo, e);
        }
    }

    private JobDetail buildJobDetail(JobKey jobKey, String taskApiId) {
        return JobBuilder.newJob(RunTaskJob.class)
                .withIdentity(jobKey)
                .usingJobData(RunTaskJob.TASK_API_ID, taskApiId)
                .build();
    }

    private CronTrigger buildTrigger(JobKey jobKey,
                                     TriggerKey triggerKey,
                                     String cronExpression) {
        CronScheduleBuilder schedule = CronScheduleBuilder.cronSchedule(cronExpression)
                // A missed periodic execution should not be replayed after a restart.
                .withMisfireHandlingInstructionDoNothing();
        return TriggerBuilder.newTrigger()
                .withIdentity(triggerKey)
                .forJob(jobKey)
                .withSchedule(schedule)
                .build();
    }

    private TriggerKey taskTriggerKey(String taskApiId) {
        return TriggerKey.triggerKey(taskApiId, TASK_GROUP);
    }

    private JobKey taskJobKey(String taskApiId) {
        return JobKey.jobKey(taskApiId, TASK_GROUP);
    }

    private boolean isValidCron(String cronExpression) {
        if (StringUtils.isBlank(cronExpression) || !CronExpression.isValidExpression(cronExpression)) {
            return false;
        }
        try {
            CronExpression cron = new CronExpression(cronExpression);
            return cron.getNextValidTimeAfter(new Date()) != null;
        } catch (ParseException e) {
            return false;
        }
    }

    /**
     * Returns a point-in-time view of the Agent's task scheduler.
     *
     * <p>The database refresh snapshot describes the valid task definitions,
     * while the Quartz lookup describes which of those definitions are
     * actually scheduled. Keeping both values makes a failed reconciliation
     * visible instead of reporting the database count as if every task had
     * already been installed locally.</p>
     */
    public TaskSchedulerStatus getStatus() {
        TaskSchedulerStatus status = new TaskSchedulerStatus();
        status.setObservedAt(new Date());
        status.setLastRefreshTime(copyDate(lastRefreshTime));
        status.setLastSuccessfulRefreshTime(copyDate(lastSuccessfulRefreshTime));
        status.setLastRefreshSuccessful(lastRefreshSuccessful);
        status.setLastRefreshError(lastRefreshError);
        status.setConfiguredTaskCount(configuredTaskCount);

        Map<String, TaskDefinition> definitions = validTaskDefinitions;
        status.setValidTaskCount(definitions.size());

        Set<String> runningTaskIds = findRunningTaskIds(status);
        status.setRunningTaskCount(runningTaskIds.size());

        readSchedulerState(status);

        int scheduledTaskCount = 0;
        for (TaskDefinition definition : definitions.values()) {
            ScheduledTaskStatus taskStatus = readTaskStatus(definition, runningTaskIds, status);
            status.getTasks().add(taskStatus);
            if (taskStatus.isScheduled()) {
                scheduledTaskCount++;
            }
        }
        status.setScheduledTaskCount(scheduledTaskCount);
        return status;
    }

    private Set<String> findRunningTaskIds(TaskSchedulerStatus status) {
        Set<String> runningTaskIds = new HashSet<>();
        try {
            for (JobExecutionContext context : scheduler.getCurrentlyExecutingJobs()) {
                JobDetail jobDetail = context.getJobDetail();
                if (!TASK_GROUP.equals(jobDetail.getKey().getGroup())) {
                    continue;
                }
                String taskId = jobDetail.getJobDataMap().getString(RunTaskJob.TASK_API_ID);
                if (StringUtils.isNotBlank(taskId)) {
                    runningTaskIds.add(taskId);
                }
            }
        } catch (SchedulerException | RuntimeException e) {
            recordSchedulerError(status, e);
        }
        return runningTaskIds;
    }

    private void readSchedulerState(TaskSchedulerStatus status) {
        try {
            status.setSchedulerStarted(scheduler.isStarted());
            status.setSchedulerInStandbyMode(scheduler.isInStandbyMode());
            status.setSchedulerShutdown(scheduler.isShutdown());
        } catch (SchedulerException | RuntimeException e) {
            recordSchedulerError(status, e);
        }
    }

    private ScheduledTaskStatus readTaskStatus(TaskDefinition definition,
                                                Set<String> runningTaskIds,
                                                TaskSchedulerStatus status) {
        ScheduledTaskStatus taskStatus = new ScheduledTaskStatus();
        taskStatus.setTaskId(definition.taskId());
        taskStatus.setTaskName(definition.taskName());
        taskStatus.setConfiguredCron(definition.cronExpression());
        taskStatus.setRunning(runningTaskIds.contains(definition.taskId()));
        taskStatus.setTriggerState(Trigger.TriggerState.NONE.name());

        try {
            JobKey jobKey = taskJobKey(definition.taskId());
            TriggerKey triggerKey = taskTriggerKey(definition.taskId());
            JobDetail jobDetail = scheduler.getJobDetail(jobKey);
            Trigger trigger = scheduler.getTrigger(triggerKey);
            if (!isManagedTask(jobDetail, trigger, definition.taskId())) {
                return taskStatus;
            }

            CronTrigger cronTrigger = (CronTrigger) trigger;
            Trigger.TriggerState triggerState = scheduler.getTriggerState(triggerKey);
            taskStatus.setScheduledCron(cronTrigger.getCronExpression());
            taskStatus.setConfigurationSynchronized(
                    definition.cronExpression().equals(cronTrigger.getCronExpression()));
            taskStatus.setTriggerState(triggerState == null
                    ? Trigger.TriggerState.NONE.name() : triggerState.name());
            taskStatus.setPreviousFireTime(copyDate(cronTrigger.getPreviousFireTime()));
            taskStatus.setNextFireTime(copyDate(cronTrigger.getNextFireTime()));
            taskStatus.setScheduled(isActiveTrigger(triggerState));
        } catch (SchedulerException | RuntimeException e) {
            recordSchedulerError(status, e);
        }
        return taskStatus;
    }

    private boolean isActiveTrigger(Trigger.TriggerState triggerState) {
        return triggerState != null
                && triggerState != Trigger.TriggerState.NONE
                && triggerState != Trigger.TriggerState.ERROR
                && triggerState != Trigger.TriggerState.COMPLETE;
    }

    private void recordSchedulerError(TaskSchedulerStatus status, Throwable error) {
        if (StringUtils.isBlank(status.getSchedulerError())) {
            status.setSchedulerError(errorMessage(error));
        }
    }

    private String errorMessage(Throwable error) {
        String message = error.getMessage();
        return StringUtils.defaultIfBlank(message, error.getClass().getSimpleName());
    }

    private Date copyDate(Date value) {
        return value == null ? null : new Date(value.getTime());
    }

    @PostConstruct
    public void init() {
        OperationLogCenter.registerOperationLogWriter(operationLogWriter);
    }

    /** Refreshes task configuration every two minutes. */
    @Scheduled(fixedDelay = 1000 * 120)
    public void work() {
        refreshTask();
    }

    private void logSchedulerError(String action, Object target, Throwable error) {
        logger.error("{} error", action, error);
        OperationLogCenter.log(OperationLog.create().level(OperationLog.LEVEL_ERROR)
                .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
                .application("timed-task-agent")
                .module("refreshTask")
                .user("scheduler")
                .method(action)
                .content(error.getMessage())
                .newObject(target));
    }

    private record TaskDefinition(String taskId, String taskName, String cronExpression) {
    }
}
