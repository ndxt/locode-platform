package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Configuration for background maintenance tasks.
 */
@Data
@Component
@ConfigurationProperties(prefix = "platform.timed-tasks")
public class TimedTaskProperties {

    /** Enable the workflow timer on the instance assigned to run it. */
    private boolean flowEnabled = false;

    private String zone = "Asia/Shanghai";

    /** Spring six-field cron expression. '-' disables the individual task. */
    private String flowCron = "15 3/10 8-19 * * *";

    /** Spring six-field cron expression. '-' disables the individual task. */
    private String thirdAuthCleanupCron = "35 17 * * * *";
}
