package net.locode.platform.workflow.commons;

import lombok.Data;
import net.locode.platform.workflow.po.RoleRelegate;

import java.io.Serializable;
import java.util.List;

/** 工作流委托命令，租户和应用归属从执行上下文派生。 */
@Data
public class WorkflowDelegationCommand implements Serializable {

    private static final long serialVersionUID = 1L;

    private WorkflowExecutionContext context;
    private WorkflowDelegationAction action;
    private RoleRelegate delegation;
    private String relegateId;
    private String relateType;
    private List<String> moduleIds;
}
