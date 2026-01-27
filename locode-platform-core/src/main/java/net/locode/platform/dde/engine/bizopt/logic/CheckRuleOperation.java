package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.utils.DataCheckResult;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service("checkRuleOperation")
public class CheckRuleOperation implements BizOperation {

    @Autowired
    private DataCheckRuleManager dataCheckRuleManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: check
     * 校验数据集
     * targetData : {
     *     "__type__": "rightValue",
     *     "value": "变量表达式.通常指向一个数据集"
     * },
     * appendResult: "true | false ，是否在源数据中追加校验结果",
     * resultFieldName: "__check_rule_result 校验结果属性标签 ",
     * appendMsg: "true | false ，是否在源数据中追加校验结果描述",
     * msgFieldName: "__check_rule_result_msg 校验结果描述属性标签 ",
     * checkRules: [
     *     {  fieldName : "fieldName"，
     *        ruleId : "ruleId",
     *        params :{
     *          "__type__": "list-as-map",
     *          "value": [
     *              {  key: "param1"，
     *                 template: "3"
     *             }
     *           ]
     *        }
     *     }
     * ]
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        boolean appendResult = bizOptNode.getBooleanParam(varTrans, "appendResult", false);
        boolean appendMsg = bizOptNode.getBooleanParam(varTrans, "appendMsg", false);
        if(!appendResult && !appendMsg){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"必须附加校验结果信息"}, dataOptContext.getLocale()));
        }
        String resultFieldName = bizOptNode.getStringParam(varTrans, "resultFieldName", "__check_rule_result");
        String msgFieldName = bizOptNode.getStringParam(varTrans, "msgFieldName", "__check_rule_result_msg");
        //fileName
        JSONArray checkRules = bizOptNode.getArrayParam(varTrans,"checkRules");
        List<String> ruleIds = CollectionsOpt.mapCollectionToList(checkRules,
                (a) -> ((JSONObject) a).getString("ruleId"));
        //这样只需要查询一次
        Map<String,Object> queryParam = new HashMap<>();
        queryParam.put("ruleId_in",ruleIds);
        List<DataCheckRule> dataCheckRuleList = dataCheckRuleManager.listObjectsByProperties(queryParam);
        Map<String,DataCheckRule> dataCheckRuleMap = new HashMap<>();
        for (DataCheckRule dataCheckRule : dataCheckRuleList) {
            dataCheckRuleMap.put(dataCheckRule.getRuleId(),dataCheckRule);
        }
        LeftRightPair<String, Object> targetData = bizOptNode.getRightValue(varTrans, "targetData");
        Object tData = appendChekData(targetData.getRight(), checkRules,  dataCheckRuleMap,
                appendResult, appendMsg, resultFieldName, msgFieldName);
        LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());
        BizOptUtil.setTargetData(bizModel, targetId, tData);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private static Object appendChekData(Object data, JSONArray checkRules, Map<String,DataCheckRule> ruleMap,
                                         boolean appendResult, boolean appendMsg, String resultFieldName, String msgFieldName) {
        if(data instanceof JSONObject jsonObject){
            DataCheckResult result = DataCheckResult.create();
            for(Object or : checkRules){
                if(or instanceof JSONObject ruleInfo) {
                    //组装校验参数
                    JSONObject paramMap = ruleInfo.getJSONObject("params");
                    String ruleId = ruleInfo.getString("ruleId");
                    DataCheckRule dataCheckRule = ruleMap.get(ruleId);
                    String checkField = ruleInfo.getString("fieldName");
                    paramMap.put(DataCheckRule.CHECK_VALUE_TAG, checkField);
                    result.checkData(jsonObject, dataCheckRule, paramMap, appendMsg, true);
                    if (appendResult) {
                        jsonObject.put(resultFieldName, result.getResult());
                    }
                    if (appendMsg && StringUtils.isNotBlank(result.getErrorMessage())) {
                        jsonObject.put(msgFieldName,"检验"+ checkField + "报错：" + result.getErrorMessage());
                    }
                }
            }
            return jsonObject;
        }

        if(data instanceof JSONArray jsonArray){
            JSONArray resArray = new JSONArray(jsonArray.size());
            for (Object obj : jsonArray) {
                resArray.add(appendChekData(obj, checkRules, ruleMap, appendResult, appendMsg, resultFieldName, msgFieldName));
            }
            return resArray;
        }
        return data;
    }
}
