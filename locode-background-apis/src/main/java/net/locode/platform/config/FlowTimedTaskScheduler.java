package net.locode.platform.config;

import jakarta.annotation.PostConstruct;
import net.locode.platform.workflow.service.FlowTimedTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Workflow timer, assigned to selected API instances through configuration.
 */
@Component
@ConditionalOnProperty(
        prefix = "platform.timed-tasks",
        name = "flow-enabled",
        havingValue = "true")
public class FlowTimedTaskScheduler {

    private static final Logger logger = LoggerFactory.getLogger(FlowTimedTaskScheduler.class);

    private final FlowTimedTask flowTimedTask;
    private final TimedTaskProperties properties;

    public FlowTimedTaskScheduler(FlowTimedTask flowTimedTask,
                                  TimedTaskProperties properties) {
        this.flowTimedTask = flowTimedTask;
        this.properties = properties;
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

    @PostConstruct
    public void logScheduleConfiguration() {
        logger.info("工作流定时任务已启用，cron={}, zone={}",
                properties.getFlowCron(), properties.getZone());
    }
}
