package net.locode.platform.agent.dto;

import lombok.Data;
import net.locode.platform.agent.config.AgentConfig;

import java.io.Serial;
import java.io.Serializable;

/**
 * Agent configuration and runtime status returned by the about endpoint.
 */
@Data
public class AgentAboutInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private final AgentConfig agentConfig;
    private final TaskSchedulerStatus taskScheduler;
    private final JobExecutorStatus jobExecutor;

    public AgentAboutInfo(AgentConfig agentConfig, TaskSchedulerStatus taskScheduler,
                          JobExecutorStatus jobExecutor) {
        this.agentConfig = agentConfig;
        this.taskScheduler = taskScheduler;
        this.jobExecutor = jobExecutor;
    }
}
