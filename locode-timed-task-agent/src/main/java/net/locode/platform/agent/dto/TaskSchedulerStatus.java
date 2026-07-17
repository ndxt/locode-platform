package net.locode.platform.agent.dto;

import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/**
 * Runtime snapshot of the Agent-owned Quartz scheduler.
 */
@Data
public class TaskSchedulerStatus implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    private Date observedAt;
    private Date lastRefreshTime;
    private Date lastSuccessfulRefreshTime;
    private boolean lastRefreshSuccessful;
    private String lastRefreshError;

    /** Number of timer definitions returned by the last successful database refresh. */
    private int configuredTaskCount;

    /** Number of definitions with a usable task ID and valid Cron expression. */
    private int validTaskCount;

    /** Number of valid definitions currently represented by a managed Quartz job/trigger. */
    private int scheduledTaskCount;

    /** Number of tasks currently executing their API call in this Agent JVM. */
    private int runningTaskCount;

    private boolean schedulerStarted;
    private boolean schedulerInStandbyMode;
    private boolean schedulerShutdown;
    private String schedulerError;

    private List<ScheduledTaskStatus> tasks = new ArrayList<>();
}
