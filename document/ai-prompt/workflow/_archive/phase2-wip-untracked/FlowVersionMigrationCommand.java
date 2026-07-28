package net.locode.platform.workflow.commons;

import lombok.Data;

import java.io.Serializable;

/** 流程实例版本迁移命令。 */
@Data
public class FlowVersionMigrationCommand implements Serializable {

    private static final long serialVersionUID = 1L;

    private WorkflowExecutionContext context;
    private String flowCode;
    private int newVersion;
    private int oldVersion;
}
