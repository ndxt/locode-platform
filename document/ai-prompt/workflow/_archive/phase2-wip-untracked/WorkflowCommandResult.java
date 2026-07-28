package net.locode.platform.workflow.commons;

import lombok.Getter;

import java.io.Serial;
import java.io.Serializable;

/** 工作流命令的统一结果。 */
@Getter
public final class WorkflowCommandResult<T> implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private final int count;
    private final T data;

    private WorkflowCommandResult(int count, T data) {
        this.count = count;
        this.data = data;
    }

    public static <T> WorkflowCommandResult<T> of(int count, T data) {
        return new WorkflowCommandResult<>(count, data);
    }

    public static WorkflowCommandResult<Void> count(int count) {
        return new WorkflowCommandResult<>(count, null);
    }
}
