package net.locode.platform.workflow.commons;

/** 工作流状态命令动作。 */
public enum WorkflowStateAction {
    STOP_FLOW,
    SUSPEND_FLOW,
    ACTIVATE_FLOW,
    DELETE_FLOW,
    SUSPEND_NODE,
    ACTIVATE_NODE,
    UPDATE_NODE_STATE
}
