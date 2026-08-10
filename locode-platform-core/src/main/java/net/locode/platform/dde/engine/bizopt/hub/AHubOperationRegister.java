package net.locode.platform.dde.engine.bizopt.hub;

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
public class AHubOperationRegister {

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

    @Autowired
    @Qualifier("jobContextOperation")
    protected JobContextOperation jobContextOperation;

    @Autowired
    @Qualifier("jobSubmitOperation")
    protected JobSubmitOperation jobSubmitOperation;

    @Autowired
    @Qualifier("jobDependencyOperation")
    protected JobDependencyOperation jobDependencyOperation;

    @Autowired
    @Qualifier("jobRunQueryOperation")
    protected JobRunQueryOperation jobRunQueryOperation;

    @Autowired
    @Qualifier("jobRunControlOperation")
    protected JobRunControlOperation jobRunControlOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("recordMatch", recordMatchOperation);
        bizOptFlow.registerOperation("sqlAnalyze", sqlAnalyzeOperation);
        bizOptFlow.registerOperation("schemaInspect", schemaInspectOperation);
        bizOptFlow.registerOperation("jobContext", jobContextOperation);
        bizOptFlow.registerOperation("jobSubmit", jobSubmitOperation);
        bizOptFlow.registerOperation("jobDependency", jobDependencyOperation);
        bizOptFlow.registerOperation("jobRunQuery", jobRunQueryOperation);
        bizOptFlow.registerOperation("jobRunControl", jobRunControlOperation);
    }
}
