package net.locode.platform.workflow.commons;

import lombok.Data;

import java.io.Serializable;

/** 流程/节点状态变更命令。 */
@Data
public class WorkflowStateCommand implements Serializable {

    private static final long serialVersionUID = 1L;

    private WorkflowExecutionContext context;
    private WorkflowStateAction action;
    private String flowInstId;
    private String nodeInstId;
    private String newState;
    private String adminDesc;
}
