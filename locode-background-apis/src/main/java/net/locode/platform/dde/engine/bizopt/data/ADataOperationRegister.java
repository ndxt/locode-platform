package net.locode.platform.dde.engine.bizopt.data;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册逻辑操作
 */
@Component
public class ADataOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @Autowired
    @Qualifier("metadataQueryOperation")
    protected MetadataQueryOperation metadataQueryOperation;

    @Autowired
    @Qualifier("metadataUpdateOperation")
    protected MetadataUpdateOperation metadataUpdateOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("query", metadataQueryOperation);
        bizOptFlow.registerOperation("update", metadataUpdateOperation);
    }
}
