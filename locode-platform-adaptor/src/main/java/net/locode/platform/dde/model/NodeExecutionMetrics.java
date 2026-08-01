package net.locode.platform.dde.model;

import lombok.Data;

import java.io.Serializable;

/** 一次节点执行的结构化度量，不参与普通 API 数据返回。 */
@Data
public class NodeExecutionMetrics implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final long UNKNOWN_COUNT = -1L;

    private long inputCount = UNKNOWN_COUNT;
    private long outputCount;
    private long successCount;
    private long errorCount;
    private long warningCount;
    private long durationMillis;
    private long outputBytes;
    private boolean truncated;
    private int retryAttempts;
}
