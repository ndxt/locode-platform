package net.locode.platform.dde.model;

import lombok.Data;

import java.io.Serializable;

/**
 * 节点执行的内部诊断视图。
 * ResponseData 仍是现有分支/错误兼容视图，NodeOutcome 不替换它。
 */
@Data
public class NodeOutcome implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String STATUS_SUCCESS = "success";
    public static final String STATUS_BUSINESS_REJECTED = "business-rejected";
    public static final String STATUS_CONFIG_ERROR = "config-error";
    public static final String STATUS_RESOURCE_ERROR = "resource-error";
    public static final String STATUS_SYSTEM_ERROR = "system-error";
    public static final String STATUS_CANCELLED = "cancelled";
    public static final String STATUS_DEADLINE_EXCEEDED = "deadline-exceeded";
    public static final String STATUS_LIMIT_EXCEEDED = "limit-exceeded";

    private String runId;
    private String nodeId;
    private String nodeType;
    private long executionSequence;
    private int responseCode;
    private String statusClass;
    private String algorithmVersion;
    private NodeExecutionMetrics metrics;
}
