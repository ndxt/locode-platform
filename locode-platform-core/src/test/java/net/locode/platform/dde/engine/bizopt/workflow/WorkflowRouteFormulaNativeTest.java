package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.logic.RunScriptOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Real GraalJS/Java-host boundary and the engine's native formula parser; no JavaScript eval. */
class WorkflowRouteFormulaNativeTest {
    private static final String EVALUATOR = """
        function str(v){return v==null?'':String(v).trim();}
        function fail(s){throw new Error(s);}
        function evalCondition(expression,variables){
         var exp=str(expression);if(!exp)fail('正式分支条件缺失');if(exp==='1')return true;if(exp==='0')return false;
         var tokens=exp.replace(/'(?:\\\\.|[^'\\\\])*'|"(?:\\\\.|[^"\\\\])*"/g,'').match(/[A-Za-z_][A-Za-z0-9_]*/g)||[];
         tokens.forEach(function(k){if(!Object.prototype.hasOwnProperty.call(variables,k)&&!({'true':true,'false':true,'null':true,'and':true,'or':true,'not':true,'AND':true,'OR':true,'NOT':true}[k]))fail('当前办理动作未提供正式分支变量 '+k+'，请核对表单业务绑定');});
         var Formula=Java.type('com.centit.support.compiler.VariableFormula'),Translate=Java.type('com.centit.support.compiler.ObjectTranslate'),JSON=Java.type('com.alibaba.fastjson2.JSONObject'),Bool=Java.type('com.centit.support.algorithm.BooleanBaseOpt');
         var formula=new Formula();formula.setTrans(new Translate(JSON.parseObject(globalThis.JSON.stringify(variables))));return Bool.castObjectToBoolean(formula.calcFormula(exp),false);
        }
        """;

    @Test void allCurrentRouteConditionFormsUseNativeParserAndPreserveStringVariables() throws Exception {
        // Unique conditions present in the reviewed 001592/001692/001832/001834 definitions.
        List<String> conditions = List.of("ISBACK!='F'", "ISBACK=='F'", "ideacode='F'", "ideacode='T'",
            "ideacode=='B'", "ideacode=='C'", "ideacode=='F'", "ideacode=='T'",
            "isagree='F'", "isagree='T'", "isagree=='F'", "isagree=='T'");
        String script = EVALUATOR + """
            function runOpt(model){
             var conditions=CONDITIONS, values=['T','F','B','C'], rows=[];
             conditions.forEach(function(condition){values.forEach(function(value){
              rows.push({condition:condition,value:value,result:evalCondition(condition,{ISBACK:value,ideacode:value,isagree:value})});
             });});
             rows.push({condition:'1',value:'',result:evalCondition('1',{})});
             rows.push({condition:'0',value:'',result:evalCondition('0',{})});
             return rows;
            }
            """.replace("CONDITIONS", JSONObject.toJSONString(conditions));
        List<?> rows = (List<?>) run(script);
        Assertions.assertEquals(50, rows.size());
        for (Object raw : rows) {
            Map<?, ?> row = (Map<?, ?>) raw;
            String condition = row.get("condition").toString();
            String value = row.get("value").toString();
            boolean expected;
            if ("1".equals(condition) || "0".equals(condition)) expected = "1".equals(condition);
            else {
                String literal = condition.substring(condition.indexOf('\'') + 1, condition.lastIndexOf('\''));
                expected = condition.contains("!=") ? !literal.equals(value) : literal.equals(value);
            }
            Assertions.assertEquals(expected, row.get("result"), condition + " with " + value);
        }
    }

    @Test void jsonRoundTripSupportsNativeNestedAndScalarTypesWithoutShadowingGlobalJson() throws Exception {
        Map<?, ?> result = (Map<?, ?>) run("""
            function runOpt(model){
             var JSON=Java.type('com.alibaba.fastjson2.JSONObject');
             var parsed=JSON.parseObject(globalThis.JSON.stringify({text:'T',flag:true,count:7,nested:{value:'F'},rows:[1,2]}));
             return {text:parsed.getString('text'),flag:parsed.getBooleanValue('flag'),count:parsed.getIntValue('count'),
                 nested:parsed.getJSONObject('nested').getString('value'),size:parsed.getJSONArray('rows').size()};
            }
            """);
        Assertions.assertEquals("T", result.get("text"));
        Assertions.assertEquals(Boolean.TRUE, result.get("flag"));
        Assertions.assertEquals(7, ((Number) result.get("count")).intValue());
        Assertions.assertEquals("F", result.get("nested"));
        Assertions.assertEquals(2, ((Number) result.get("size")).intValue());
    }

    @Test void missingBranchVariableFailsRatherThanChoosingAFalseOrElseRoute() {
        Assertions.assertThrows(Exception.class, () -> run(EVALUATOR
            + "function runOpt(model){return evalCondition(\"ideacode=='T'\",{});}"));
    }

    private Object run(String script) throws Exception {
        BizModel model = new BizModel();
        OptNode node = new OptNode(JSONObject.of("id", "native-script", "type", "script", "callParams",
            JSONObject.of("scriptType", "js", "scriptText", script)));
        new RunScriptOperation().runOpt(model, node, new DataOptContext(Locale.CHINA));
        return model.getDataSet("native-script");
    }
}
