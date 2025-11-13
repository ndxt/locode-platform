package net.locode.platform.dde.engine.bizopt.workflow;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册逻辑操作
 */
@Component
public class AWorkflowOperationRegister {
    @Autowired
    protected BizOptFlow bizOptFlow;



    @PostConstruct
    void registerOperation(){

    }
}
