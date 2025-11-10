package net.locode.platform.dde.engine.bizopt.logic;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

@Component
public class LogicOperationRegister {
    @Autowired
    BizOptFlow bizOptFlow;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("map", new MapDataOperation());
        //bizOptFlow.registerOperation("filter", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runFilter(bizModel, bizOptJson));
        //bizOptFlow.registerOperation("append", (bizModel, bizOptJson, dataOptContext) -> BuiltInOperation.runAppend(bizModel, bizOptJson));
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
