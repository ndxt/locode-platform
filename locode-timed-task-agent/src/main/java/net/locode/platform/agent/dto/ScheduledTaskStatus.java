package net.locode.platform.agent.dto;

import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * Runtime information for one valid timer definition.
 */
@Data
public class ScheduledTaskStatus implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    private String taskId;
    private String taskName;
    private String configuredCron;
    private String scheduledCron;
    private boolean scheduled;
    private boolean configurationSynchronized;
    private boolean running;
    private String triggerState;
    private Date previousFireTime;
    private Date nextFireTime;
}
