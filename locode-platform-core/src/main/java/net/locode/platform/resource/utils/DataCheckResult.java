package net.locode.platform.resource.utils;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.compiler.ExtendFunc;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.compiler.VariableFormula;
import lombok.Data;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.utils.DataValidateUtils;
import net.locode.platform.resource.po.DataCheckRule;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Data
public class DataCheckResult {
    /**
     * 验证结果
     */
    private  Boolean result;
    /**
     * 验证错误消息提示
     */
    private List<String> errorMsgList;

    public static final  Map<String, ExtendFunc> extraFunc = new HashMap<>();
    static {
        extraFunc.put("checkIdCardNo",
            (trans,d) -> DataValidateUtils.checkIdCardNo(StringBaseOpt.castObjectToString(d[0])));
        extraFunc.put("inDictionary",
            (trans,d) -> {
            if(d == null || d.length < 2){
                return false;
            }
            String dataCatalog = StringBaseOpt.castObjectToString(d[0]);
            String key = StringBaseOpt.castObjectToString(d[1]);
            String topUnit = StringBaseOpt.castObjectToString(trans.getVarValue("__topUnit"));
            return CodeRepositoryUtil.getValue(topUnit, dataCatalog, key,"zh_CN", null) != null;
        });
    }

    /**
     * @return 返回所有错误信息，null 没有错误。
     */
    public String getErrorMessage(){
        if(result){
            return null;
        }
        StringBuilder sb = new StringBuilder();
        for(String msg : errorMsgList){
            sb.append(msg).append("\r\n");
        }
        return sb.toString();
    }

    public DataCheckResult(){
        result = true;
        errorMsgList = new ArrayList<>(4);
    }

    public void reset(){
        result = true;
        errorMsgList.clear();
    }

    public static DataCheckResult create(){
        return new DataCheckResult();
    }

    public void runCheckRule(DataCheckRule rule, Map<String, Object> realParams,
                                        boolean makeErrorMessage, boolean nullAsTrue){
        Object checkValue = realParams.get(DataCheckRule.CHECK_VALUE_TAG);
        if(checkValue==null){
            if(!nullAsTrue) {
                result = false;
                if (makeErrorMessage) {
                    errorMsgList.add(Pretreatment.mapTemplateString(rule.getFaultMessage(), realParams));
                }
            }
        } else if(!BooleanBaseOpt.castObjectToBoolean(
            VariableFormula.calculate(rule.getRuleFormula(), new ObjectTranslate(realParams), extraFunc), false)){
            result = false;
            if(makeErrorMessage) {
                errorMsgList.add(Pretreatment.mapTemplateString(rule.getFaultMessage(), realParams));
            }
        }
    }
    /**
     * 规则校验
     * @param data 校验的对象
     * @param rule 规则
     * @param param 校验参数，key 包括： checkValue， param1， param2， param3,
     * @param makeErrorMessage 不符合规范时返回的错误信息
     * @param nullAsTrue checkValue 是null的时候 忽略规则
     */
    public void checkData(Object data, DataCheckRule rule, Map<String, Object> param,
                                     boolean makeErrorMessage, boolean nullAsTrue){
        if(!param.isEmpty()){
            Map<String, Object> realParam = new HashMap<>();
            for(Map.Entry<String, Object> ent : param.entrySet()) {
                if (ent.getValue() instanceof String fieldName) {
                    Object value = VariableFormula.calculate(fieldName, data);
                    if (value == null) {
                        value = fieldName;
                    }
                    realParam.put(ent.getKey(), value);
                } else {
                    realParam.put(ent.getKey(), ent.getValue());
                }
            }
            runCheckRule(rule, realParam, makeErrorMessage, nullAsTrue);
        }
    }

    public void checkData(Object data, DataCheckRule rule, Map<String, Object> param){
        checkData( data, rule, param, true, true);
    }
}
