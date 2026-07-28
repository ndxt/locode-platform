package net.locode.platform.workflow.commons;

import lombok.Getter;

import java.io.Serializable;

/** 创建流程实例命令，归属字段从执行上下文派生。 */
@Getter
public final class CreateFlowCommand implements Serializable {

    private static final long serialVersionUID = 1L;

    private final CreateFlowOptions options;
    private final WorkflowExecutionContext context;

    private CreateFlowCommand(CreateFlowOptions options, WorkflowExecutionContext context) {
        this.options = options;
        this.context = context;
    }

    public static CreateFlowCommand of(CreateFlowOptions options, WorkflowExecutionContext context) {
        if (options == null || context == null) {
            throw new IllegalArgumentException("创建流程命令参数不能为空");
        }
        return new CreateFlowCommand(options, context);
    }

    public CreateFlowOptions toOptions() {
        options.setTopUnit(context.requireTopUnit());
        if (context.getOperator() != null) {
            options.setSessionUser(context.getOperator());
        }
        if (context.getLocale() != null) {
            options.setClientLocale(context.getLocale());
        }
        if (context.getLoginInfo() != null) {
            options.setLoginInfo(context.getLoginInfo());
        }
        return options;
    }
}
