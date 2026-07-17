package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Configuration for maintenance tasks that should run in only one API
 * instance when multiple API instances are deployed.
 */
@Data
@Component
@ConfigurationProperties(prefix = "platform.timed-tasks")
public class TimedTaskProperties {

    /** Disabled by default; enable this on the instance assigned to run tasks. */
    private boolean enabled = false;

    private String zone = "Asia/Shanghai";

    /** Spring six-field cron expression. '-' disables the individual task. */
    private String flowCron = "15 3/10 8-19 * * *";

    /** Spring six-field cron expression. '-' disables the individual task. */
    private String thirdAuthCleanupCron = "35 17 * * * *";
}
