package net.locode.platform.resource.transaction;

import lombok.Getter;

import java.io.Serial;
import java.io.Serializable;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 多资源事务的可序列化结果。它描述本地逐资源提交/回滚的结果，不代表跨数据库原子性。
 */
@Getter
public final class TransactionOutcome implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    private final String operation;
    private final String status;
    private final List<String> attemptedResources;
    private final List<String> committedResources;
    private final List<String> rolledBackResources;
    private final List<String> failedResources;
    private final List<String> inDoubtResources;
    private final List<String> committedSegments;

    public TransactionOutcome(String operation, String status,
                              List<String> committedResources,
                              List<String> rolledBackResources,
                              List<String> failedResources,
                              List<String> inDoubtResources) {
        this(operation, status, mergeResources(committedResources, rolledBackResources,
            failedResources, inDoubtResources), committedResources, rolledBackResources,
            failedResources, inDoubtResources, List.of());
    }

    public TransactionOutcome(String operation, String status,
                              List<String> attemptedResources,
                              List<String> committedResources,
                              List<String> rolledBackResources,
                              List<String> failedResources,
                              List<String> inDoubtResources,
                              List<String> committedSegments) {
        this.operation = operation;
        this.status = status;
        this.attemptedResources = immutableCopy(attemptedResources);
        this.committedResources = immutableCopy(committedResources);
        this.rolledBackResources = immutableCopy(rolledBackResources);
        this.failedResources = immutableCopy(failedResources);
        this.inDoubtResources = immutableCopy(inDoubtResources);
        this.committedSegments = immutableCopy(committedSegments);
    }

    public Map<String, Object> toMap() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("operation", operation);
        result.put("status", status);
        result.put("attemptedResources", attemptedResources);
        result.put("committedResources", committedResources);
        result.put("rolledBackResources", rolledBackResources);
        result.put("failedResources", failedResources);
        result.put("inDoubtResources", inDoubtResources);
        result.put("committedSegments", committedSegments);
        return result;
    }

    public String toSummary() {
        return "事务" + operation + "结果：status=" + status
            + "，attempted=" + attemptedResources
            + "，committed=" + committedResources
            + "，rolledBack=" + rolledBackResources
            + "，failed=" + failedResources
            + "，inDoubt=" + inDoubtResources;
    }

    private static List<String> mergeResources(List<String> committed,
                                               List<String> rolledBack,
                                               List<String> failed,
                                               List<String> inDoubt) {
        java.util.LinkedHashSet<String> resources = new java.util.LinkedHashSet<>();
        addAll(resources, committed);
        addAll(resources, rolledBack);
        addAll(resources, failed);
        addAll(resources, inDoubt);
        return List.copyOf(resources);
    }

    private static void addAll(java.util.Set<String> target, List<String> values) {
        if (values != null) {
            target.addAll(values);
        }
    }

    private static List<String> immutableCopy(List<String> values) {
        if (values == null || values.isEmpty()) {
            return Collections.emptyList();
        }
        return List.copyOf(values);
    }
}
