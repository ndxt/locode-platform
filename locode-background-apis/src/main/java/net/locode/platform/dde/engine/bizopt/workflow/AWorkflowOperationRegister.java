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

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("createFlow", createFlowOperation);
        bizOptFlow.registerOperation("submitFlow", submitFlowOperation);
    }
}
