package net.locode.platform.dde.engine.bizopt.analysis;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册数据与服务组件
 * @author codefan@sina.com
 */
@Component
public class AAnalysisOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;


    @Autowired
    @Qualifier("sqlAnalyzeOperation")
    protected SqlAnalyzeOperation sqlAnalyzeOperation;

    @Autowired
    @Qualifier("schemaInspectOperation")
    protected SchemaInspectOperation schemaInspectOperation;

    @Autowired
    @Qualifier("recordMatchOperation")
    protected RecordMatchOperation recordMatchOperation;
    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("recordMatch", recordMatchOperation);
        bizOptFlow.registerOperation("sqlAnalyze", sqlAnalyzeOperation);
        bizOptFlow.registerOperation("schemaInspect", schemaInspectOperation);
    }
}
