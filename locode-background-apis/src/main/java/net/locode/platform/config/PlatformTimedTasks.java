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

    public PlatformTimedTasks(ThirdAuthCleanupTask thirdAuthCleanupTask,
                              TimedTaskProperties properties) {
        this.thirdAuthCleanupTask = thirdAuthCleanupTask;
        this.properties = properties;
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
}
