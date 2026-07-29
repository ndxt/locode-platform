package net.locode.platform.resource.transaction;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 多资源事务的可序列化结果。它描述本地逐资源提交/回滚的结果，不代表跨数据库原子性。
 */
public final class TransactionOutcome implements Serializable {
    private static final long serialVersionUID = 1L;

    private final String operation;
    private final String status;
    private final List<String> committedResources;
    private final List<String> rolledBackResources;
    private final List<String> failedResources;
    private final List<String> inDoubtResources;

    public TransactionOutcome(String operation, String status,
                              List<String> committedResources,
                              List<String> rolledBackResources,
                              List<String> failedResources,
                              List<String> inDoubtResources) {
        this.operation = operation;
        this.status = status;
        this.committedResources = immutableCopy(committedResources);
        this.rolledBackResources = immutableCopy(rolledBackResources);
        this.failedResources = immutableCopy(failedResources);
        this.inDoubtResources = immutableCopy(inDoubtResources);
    }

    public String getOperation() {
        return operation;
    }

    public String getStatus() {
        return status;
    }

    public List<String> getCommittedResources() {
        return committedResources;
    }

    public List<String> getRolledBackResources() {
        return rolledBackResources;
    }

    public List<String> getFailedResources() {
        return failedResources;
    }

    public List<String> getInDoubtResources() {
        return inDoubtResources;
    }

    public Map<String, Object> toMap() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("operation", operation);
        result.put("status", status);
        result.put("committedResources", committedResources);
        result.put("rolledBackResources", rolledBackResources);
        result.put("failedResources", failedResources);
        result.put("inDoubtResources", inDoubtResources);
        return result;
    }

    public String toSummary() {
        return "事务" + operation + "结果：status=" + status
            + "，committed=" + committedResources
            + "，rolledBack=" + rolledBackResources
            + "，failed=" + failedResources
            + "，inDoubt=" + inDoubtResources;
    }

    private static List<String> immutableCopy(List<String> values) {
        if (values == null || values.isEmpty()) {
            return Collections.emptyList();
        }
        return Collections.unmodifiableList(new ArrayList<>(values));
    }
}
