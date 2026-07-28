package net.locode.platform.workflow.commons;

import lombok.Data;

import java.io.Serializable;
import java.util.List;

/** 待办迁移命令，租户和应用归属从执行上下文派生。 */
@Data
public class TaskTransferCommand implements Serializable {

    private static final long serialVersionUID = 1L;

    private WorkflowExecutionContext context;
    private String fromUser;
    private String toUser;
    private String moveDesc;
    private List<String> nodeInstIds;
    private String taskAssigned;
    private String unitCode;
    private String roleType;
    private String roleCode;
    private boolean allApplications;
    private String flowInstId;
    private String flowCode;
    private String flowOptId;
    private String flowOptTag;
}
