package net.locode.platform.config;

import jakarta.annotation.PostConstruct;
import net.locode.platform.system.service.ThirdAuthCleanupTask;
import net.locode.platform.workflow.service.FlowTimedTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Spring-managed maintenance tasks for the API application.
 *
 * <p>The component is created only on the API instance explicitly assigned to
 * run maintenance tasks. This keeps task ownership a deployment concern and
 * avoids putting Spring beans into Quartz JobDataMap instances.</p>
 */
@Component
@ConditionalOnProperty(
        prefix = "platform.timed-tasks",
        name = "enabled",
        havingValue = "true")
public class PlatformTimedTasks {

    private static final Logger logger = LoggerFactory.getLogger(PlatformTimedTasks.class);

    private final FlowTimedTask flowTimedTask;
    private final ThirdAuthCleanupTask thirdAuthCleanupTask;
    private final TimedTaskProperties properties;

    public PlatformTimedTasks(FlowTimedTask flowTimedTask,
                              ThirdAuthCleanupTask thirdAuthCleanupTask,
                              TimedTaskProperties properties) {
        this.flowTimedTask = flowTimedTask;
        this.thirdAuthCleanupTask = thirdAuthCleanupTask;
        this.properties = properties;
    }

    @PostConstruct
    public void logScheduleConfiguration() {
        logger.info("后台维护定时任务已启用，flowCron={}, thirdAuthCleanupCron={}, zone={}",
                properties.getFlowCron(), properties.getThirdAuthCleanupCron(), properties.getZone());
    }

    @Scheduled(
            cron = "${platform.timed-tasks.flow-cron:15 3/10 8-19 * * *}",
            zone = "${platform.timed-tasks.zone:Asia/Shanghai}")
    public void runFlowTimedTask() {
        try {
            flowTimedTask.doFlowTimerJob();
        } catch (RuntimeException e) {
            logger.error("执行工作流定时任务失败", e);
        }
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
}
