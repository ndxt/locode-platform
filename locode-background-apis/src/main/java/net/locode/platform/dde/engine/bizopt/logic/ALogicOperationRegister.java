package net.locode.platform.dde.engine.bizopt.logic;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册逻辑操作
 */
@Component
public class ALogicOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @Autowired
    @Qualifier("checkRuleOperation")
    protected BizOperation checkRuleOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("map", new MapDataOperation());
        bizOptFlow.registerOperation("filter", new FilterDataOperation());
        bizOptFlow.registerOperation("append", new AppendFieldOperation());
        bizOptFlow.registerOperation("desensitize", new DesensitizeOperation());
        bizOptFlow.registerOperation("assignment", new AssignmentOperation());
        bizOptFlow.registerOperation("check", checkRuleOperation);
        bizOptFlow.registerOperation("stat", new StatisticOperation());
        bizOptFlow.registerOperation("interLine", new InterLineCalcOperation());
        bizOptFlow.registerOperation("crossTable", new CrossTableOperation());
        bizOptFlow.registerOperation("sort", new SortDataOperation());
        bizOptFlow.registerOperation("sortAsTree", new SortAsTreeOperation());
        bizOptFlow.registerOperation("toTree", new ToTreeOperation());
        //bizOptFlow.registerOperation("join", new JoinDataOperation());
        //bizOptFlow.registerOperation("union", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runUnion(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("intersect", new IntersectDataSetOperation());
        //bizOptFlow.registerOperation("minus", new MinusDataSetOperation());
        //bizOptFlow.registerOperation("compare", new ObjectCompareOperation());
        bizOptFlow.registerOperation("defineData", new DefineDataOperation());
        bizOptFlow.registerOperation("script", new RunScriptOperation()); //JS Python 脚本
        bizOptFlow.registerOperation("encrypt", new EncryptOperation());
        bizOptFlow.registerOperation("decipher", new DecipherOperation());
        //bizOptFlow.registerOperation("signature", new SignatureVerifyOperation());
    }
}
