package net.locode.platform.dde.engine.bizopt.system;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册框架服务组件
 * @author codefan@sina.com
 */
@Component
public class ASystemOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @Autowired
    protected UnitFilterOperation unitFilterOperation;

    @Autowired
    protected UserFilterOperation userFilterOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("unitFilter", unitFilterOperation);
        bizOptFlow.registerOperation("userFilter", userFilterOperation);
    }
}
