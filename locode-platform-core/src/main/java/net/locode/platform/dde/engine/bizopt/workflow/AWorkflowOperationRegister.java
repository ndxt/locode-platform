package net.locode.platform.dde.engine.bizopt.workflow;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册工作流相关组件
 */
@Component
public class AWorkflowOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @Autowired
    protected CreateFlowOperation createFlowOperation;

    @Autowired
    protected SubmitFlowOperation submitFlowOperation;

    @Autowired
    protected FlowRuntimeOperation flowRuntimeOperation;

    @Autowired
    protected FlowScriptOperation flowScriptOperation;

    @Autowired
    protected FlowDispatchOperation flowDispatchOperation;

    @Autowired
    protected TaskListOperation taskListOperation;

    @Autowired
    protected FlowStatusOperation flowStatusOperation;

    @Autowired
    protected TaskManagerOperation taskManagerOperation;

    @Autowired
    protected ViewFlowOperation viewFlowOperation;

    @Autowired
    protected FlowQueryOperation flowQueryOperation;

    @Autowired
    protected FlowStatsOperation flowStatsOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("createFlow", createFlowOperation);
        bizOptFlow.registerOperation("submitFlow", submitFlowOperation);
        bizOptFlow.registerOperation("flowRuntime", flowRuntimeOperation);
        bizOptFlow.registerOperation("flowScript", flowScriptOperation);
        bizOptFlow.registerOperation("flowDispatch", flowDispatchOperation);
        bizOptFlow.registerOperation("taskList", taskListOperation);
        bizOptFlow.registerOperation("flowStatus", flowStatusOperation);
        bizOptFlow.registerOperation("taskManager", taskManagerOperation);
        bizOptFlow.registerOperation("viewFlow", viewFlowOperation);
        bizOptFlow.registerOperation("flowQuery", flowQueryOperation);
        bizOptFlow.registerOperation("flowStats", flowStatsOperation);
    }
}
