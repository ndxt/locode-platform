package net.locode.platform.workflow.commons;

import lombok.Getter;

import java.io.Serializable;

/** 提交流程节点命令，归属字段从执行上下文派生。 */
@Getter
public final class SubmitFlowCommand implements Serializable {

    private static final long serialVersionUID = 1L;

    private final SubmitOptOptions options;
    private final WorkflowExecutionContext context;

    private SubmitFlowCommand(SubmitOptOptions options, WorkflowExecutionContext context) {
        this.options = options;
        this.context = context;
    }

    public static SubmitFlowCommand of(SubmitOptOptions options, WorkflowExecutionContext context) {
        if (options == null || context == null) {
            throw new IllegalArgumentException("提交流程命令参数不能为空");
        }
        return new SubmitFlowCommand(options, context);
    }

    public SubmitOptOptions toOptions() {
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
