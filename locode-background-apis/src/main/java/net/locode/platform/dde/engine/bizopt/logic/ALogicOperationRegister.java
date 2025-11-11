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
        //bizOptFlow.registerOperation("stat", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runStat(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("analyse", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runAnalyse(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("cross", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runCross(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("sort", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runSort(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("sortAsTree", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runSortAsTree(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("toTree", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runToTree(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("join", new JoinDataOperation());
        //bizOptFlow.registerOperation("union", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runUnion(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("check", new CheckRuleOperation(dataCheckRuleService));
        //bizOptFlow.registerOperation("static", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runStaticData(bizModel, bizOptJson));

    }
}
