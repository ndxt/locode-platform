package net.locode.platform.dde.engine.bizopt.framework;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册框架服务组件
 * @author codefan@sina.com
 */
@Component
public class AFrameworkOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @PostConstruct
    void registerOperation(){

    }
}
