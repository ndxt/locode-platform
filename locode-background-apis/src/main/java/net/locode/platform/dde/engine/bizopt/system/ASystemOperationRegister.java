package net.locode.platform.dde.engine.bizopt.system;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册框架服务组件
 * 组件列表
 *   用户查询、机构查询、维护用户、维护机构、维护用户机构关系、维护用户角色、维护session数据、
 *   消息与通知、日志写入、日志查询、
 *   工作日查询、数据字典查询、序列号生成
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

    @Autowired
    protected UserManagerOperation userManagerOperation;

    @Autowired
    protected UnitManagerOperation unitManagerOperation;

    @Autowired
    protected UserRoleOperation userRoleOperation;

    @Autowired
    protected UserUnitOperation userUnitOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("unitFilter", unitFilterOperation);
        bizOptFlow.registerOperation("userFilter", userFilterOperation);
        bizOptFlow.registerOperation("userManager", userManagerOperation);
        bizOptFlow.registerOperation("unitManager", unitManagerOperation);
        bizOptFlow.registerOperation("userRole", userRoleOperation);
        bizOptFlow.registerOperation("userUnit", userUnitOperation);
    }
}
