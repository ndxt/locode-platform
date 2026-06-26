package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.compiler.ExtendFunc;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.compiler.VariableFormula;
import lombok.Data;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.utils.DataValidateUtils;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import org.apache.commons.lang3.StringUtils;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Data
public class DataCheckResult {
    /**
     * 验证结果 true 表示通过 false 表示未通过
     */
    private  Boolean result;
    /**
     * 验证错误消息提示
     */
    private StringBuilder errorMsg;
    /**
     * 最新的错误
     */
    private String lastError;

    public static final  Map<String, ExtendFunc> extraFunc = new ConcurrentHashMap<>();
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
        return errorMsg.toString();
    }

    public DataCheckResult(){
        result = true;
        lastError = null;
        errorMsg = new StringBuilder();
    }

    public void reset(){
        result = true;
        lastError = null;
        errorMsg.setLength(0);
    }

    public static DataCheckResult create(){
        return new DataCheckResult();
    }

    private boolean runCheckRule(String fieldName, DataCheckRule rule, Map<String, Object> realParams,
                                        boolean makeErrorMessage, boolean nullAsTrue){
        Object checkValue = realParams.get(DataCheckRule.CHECK_VALUE_TAG);
        if(checkValue==null && nullAsTrue){
            return true;
        }
        if(!BooleanBaseOpt.castObjectToBoolean(
            VariableFormula.calculate(rule.getRuleFormula(), new ObjectTranslate(realParams), extraFunc), false)){
            result = false;
            if(makeErrorMessage) {
                if(!errorMsg.isEmpty()){
                    errorMsg.append("\r\n");
                }
                lastError = Pretreatment.mapTemplateString(rule.getFaultMessage(), realParams);
                errorMsg.append(fieldName).append(":").append(lastError);
            }
            return false;
        }
        return true;
    }
    /**
     * 规则校验
     * @param data 校验的对象
     * @param rule 规则
     * @param param 校验参数，key 包括： checkValue， param1， param2， param3,
     * @param makeErrorMessage 不符合规范时返回的错误信息
     * @param nullAsTrue checkValue 是null的时候 忽略规则
     */
    public boolean checkData(Object data, DataCheckRule rule, Map<String, Object> param,
                                     boolean makeErrorMessage, boolean nullAsTrue){
        String checkFieldName = StringBaseOpt.castObjectToString(param.get(DataCheckRule.CHECK_VALUE_TAG));
        Map<String, Object> realParam = new HashMap<>();
        for(Map.Entry<String, Object> ent : param.entrySet()) {
            if (ent.getValue() instanceof String fieldName) {
                if(fieldName.startsWith("f:")){
                    realParam.put(ent.getKey(), VariableFormula.calculate(fieldName.substring(2), data));
                } else if(DataCheckRule.CHECK_VALUE_TAG.equals(ent.getKey())){
                    realParam.put(ent.getKey(), VariableFormula.calculate(fieldName, data));
                } else {
                    realParam.put(ent.getKey(), fieldName);
                }
            } else {
                realParam.put(ent.getKey(), ent.getValue());
            }
        }
        return runCheckRule(checkFieldName, rule, realParam, makeErrorMessage, nullAsTrue);
    }

    public static LeftRightPair<Set<String>, JSONArray> makeTableCheckRules(MetaTable tableInfo){
        JSONArray checkRules = new JSONArray();
        Set<String> ruleIds = new HashSet<>();
        List<MetaColumn> columns = tableInfo.getColumns();
        //过滤出需要校验的字段
        List<MetaColumn> checkFieldList = columns.stream().filter(metaColumn ->
                StringUtils.isNotBlank(metaColumn.getCheckRuleId())).toList();
        for (MetaColumn metaColumn : checkFieldList) {
            JSONObject checkRule = new JSONObject();
            checkRule.put("ruleId", metaColumn.getCheckRuleId());
            checkRule.put("checkField",  metaColumn.getColumnName());
            checkRule.put("params", metaColumn.getCheckRuleParams());
            ruleIds.add(metaColumn.getCheckRuleId());
            checkRules.add(checkRule);
        }
        return LeftRightPair.of(ruleIds, checkRules);
    }
}
