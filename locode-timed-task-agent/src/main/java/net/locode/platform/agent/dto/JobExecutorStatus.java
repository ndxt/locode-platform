package net.locode.platform.agent.dto;

import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/** 单 agent 作业队列和执行态的轻量观测快照。 */
@Data
public class JobExecutorStatus implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    private Date observedAt;
    private int pendingDueCount;
    private int runningCount;
    private int activeExecutionCount;
    private int staleCandidateCount;
    private long lastClaimLatencyMs;
    private long maxClaimLatencyMs;
    private long retryEnqueueCount;
    private long alertFailureCount;
    private String lastError;
}
