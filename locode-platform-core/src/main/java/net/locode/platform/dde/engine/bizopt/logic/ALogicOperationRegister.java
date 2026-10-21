package net.locode.platform.dde.engine.bizopt.logic;

import jakarta.annotation.PostConstruct;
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
    protected CheckRuleOperation checkRuleOperation;

    @Autowired
    @Qualifier("signatureVerifyOperation")
    protected SignatureVerifyOperation signatureVerifyOperation;

    @Autowired
    @Qualifier("htmlParseOperation")
    protected HtmlParseOperation htmlParseOperation;

    @Autowired
    @Qualifier("assignmentOperation")
    protected AssignmentOperation assignmentOperation;

    @Autowired
    @Qualifier("objectCompareOperation")
    protected ObjectCompareOperation objectCompareOperation;

    @Autowired
    @Qualifier("defineDataOperation")
    protected DefineDataOperation defineDataOperation;

    @Autowired
    @Qualifier("encryptOperation")
    protected EncryptOperation encryptOperation;

    @Autowired
    @Qualifier("decipherOperation")
    protected DecipherOperation decipherOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("map", new MapDataOperation());
        bizOptFlow.registerOperation("filter", new FilterDataOperation());
        bizOptFlow.registerOperation("append", new AppendFieldOperation());
        bizOptFlow.registerOperation("desensitize", new DesensitizeOperation());
        bizOptFlow.registerOperation("assignment", assignmentOperation);
        bizOptFlow.registerOperation("check", checkRuleOperation);
        bizOptFlow.registerOperation("stat", new StatisticOperation());
        bizOptFlow.registerOperation("interLine", new InterLineCalcOperation());
        bizOptFlow.registerOperation("crossTable", new CrossTableOperation());
        bizOptFlow.registerOperation("sort", new SortDataOperation());
        bizOptFlow.registerOperation("sortAsTree", new SortAsTreeOperation());
        bizOptFlow.registerOperation("toTree", new ToTreeOperation());
        bizOptFlow.registerOperation("join", new JoinDataOperation());
        bizOptFlow.registerOperation("union", new UnionSetOperation());
        bizOptFlow.registerOperation("intersect", new IntersectSetOperation());
        bizOptFlow.registerOperation("minus", new MinusSetOperation());
        bizOptFlow.registerOperation("compare", objectCompareOperation);
        bizOptFlow.registerOperation("defineData", defineDataOperation);
        bizOptFlow.registerOperation("script", new RunScriptOperation()); //JS Python 脚本
        bizOptFlow.registerOperation("encrypt", encryptOperation);
        bizOptFlow.registerOperation("decipher", decipherOperation);
        bizOptFlow.registerOperation("signature", signatureVerifyOperation);
        bizOptFlow.registerOperation("htmlParse", htmlParseOperation);
    }
}
