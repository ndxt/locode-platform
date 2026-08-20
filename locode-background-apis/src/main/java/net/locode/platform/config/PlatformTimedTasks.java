package net.locode.platform.config;

import jakarta.annotation.PostConstruct;
import net.locode.platform.system.service.ThirdAuthCleanupTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Spring-managed maintenance tasks for the API application.
 *
 * <p>The third-party authentication cleanup is required on every API instance.
 * The workflow timer is separated into {@link FlowTimedTaskScheduler} because
 * it may be assigned to only one instance.</p>
 */
@Component
public class PlatformTimedTasks {

    private static final Logger logger = LoggerFactory.getLogger(PlatformTimedTasks.class);

    private final ThirdAuthCleanupTask thirdAuthCleanupTask;
    private final TimedTaskProperties properties;
    private final net.locode.platform.workflow.service.impl.FlowDataCleanupServiceImpl flowDataCleanupService;

    public PlatformTimedTasks(ThirdAuthCleanupTask thirdAuthCleanupTask,
                              TimedTaskProperties properties,
                              net.locode.platform.workflow.service.impl.FlowDataCleanupServiceImpl flowDataCleanupService) {
        this.thirdAuthCleanupTask = thirdAuthCleanupTask;
        this.properties = properties;
        this.flowDataCleanupService = flowDataCleanupService;
    }

    @PostConstruct
    public void logScheduleConfiguration() {
        logger.info("第三方认证清理定时任务已启用，cron={}, zone={}",
                properties.getThirdAuthCleanupCron(), properties.getZone());
    }

    @Scheduled(
            cron = "${platform.timed-tasks.third-auth-cleanup-cron:35 17 * * * *}",
            zone = "${platform.timed-tasks.zone:Asia/Shanghai}")
    public void cleanThirdAuthStates() {
        try {
            int count = thirdAuthCleanupTask.cleanExpiredStates();
            logger.debug("第三方认证清理任务完成，清理记录数: {}", count);
        } catch (RuntimeException e) {
            logger.error("执行第三方认证清理任务失败", e);
        }
    }

    /**
     * 流程运行数据清理（可靠性 R-D1）：事件终态行 TTL（保留期常量 90 天）。
     * 夜间低峰执行；条件删除幂等，多实例部署可同时运行。
     */
    @Scheduled(
            cron = "${platform.timed-tasks.flow-data-cleanup-cron:0 40 2 * * *}",
            zone = "${platform.timed-tasks.zone:Asia/Shanghai}")
    public void cleanupFlowRuntimeData() {
        try {
            flowDataCleanupService.cleanupExpiredEvents();
        } catch (RuntimeException e) {
            logger.error("执行流程数据清理任务失败", e);
        }
    }

    /**
     * 流程终态实例归档（可靠性 R-D2）：标记式（ARCHIVED='1'），保留期常量 180 天，
     * 常规查询默认排除归档数据。夜间低峰；标记幂等多实例可并行。
     */
    @Scheduled(
            cron = "${platform.timed-tasks.flow-archive-cron:0 50 2 * * *}",
            zone = "${platform.timed-tasks.zone:Asia/Shanghai}")
    public void archiveFlowInstances() {
        try {
            flowDataCleanupService.archiveExpiredInstances();
        } catch (RuntimeException e) {
            logger.error("执行流程实例归档任务失败", e);
        }
    }
}
