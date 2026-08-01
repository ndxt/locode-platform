package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.compiler.VariableFormula;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.utils.DataCheckResult;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service("checkRuleOperation")
public class CheckRuleOperation implements BizOperation {

    @Autowired
    private DataCheckRuleManager dataCheckRuleManager;

    @Autowired
    private MetaDataCache metaDataCache;

    /**
     * type: check
     * 校验数据集； 返回不符合项列表
     * targetData:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * appendResult: "true | false ，是否在源数据中追加校验结果",
     * resultFieldName: "__check_rule_result 校验结果属性标签 ",
     * appendMsg: "true | false ，是否在源数据中追加校验结果描述",
     * msgFieldName: "__check_rule_result_msg 校验结果描述属性标签 ",
     * ruleRefTableMate:["tableIds","表id，可以是多个"]，
     * checkRules: [
     *     {  checkField : "fieldName"，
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
        boolean appendResult = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "appendResult", false);
        boolean appendMsg = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "appendMsg", false);
        String resultFieldName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "resultFieldName", "__check_rule_result");
        String msgFieldName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "msgFieldName", "__check_rule_result_msg");
        //fileName
        JSONArray checkRules = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans,"checkRules");
        //引用的表
        List<String> refTables = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "ruleRefTableMate");
        if(refTables!=null){ // 添加引用表的规则
            for(String refTable : refTables){
                MetaTable tableInfo = metaDataCache.getTableInfo(refTable);
                if(tableInfo!=null){
                    LeftRightPair<Set<String>, JSONArray> tableRules = DataCheckResult.makeTableCheckRules(tableInfo);
                    checkRules.addAll(tableRules.getRight());
                }
            }
        }
        Set<String> ruleIds = CollectionsOpt.mapCollectionToSet(checkRules,
                (a) -> ((JSONObject) a).getString("ruleId"));
        //这样只需要查询一次
        List<DataCheckRule> dataCheckRuleList = dataCheckRuleManager.listRulesByIds(ruleIds);
        Map<String,DataCheckRule> dataCheckRuleMap = new HashMap<>();
        for (DataCheckRule dataCheckRule : dataCheckRuleList) {
            dataCheckRuleMap.put(dataCheckRule.getRuleId(),dataCheckRule);
        }
        LeftRightPair<String, Object> targetData = OptNodeParamUtil.getLeftValue(bizOptNode, varTrans, "targetData");
        JSONArray errorDataList = new JSONArray();
        appendChekData(targetData.getRight(), checkRules,  dataCheckRuleMap,
                appendResult, appendMsg, resultFieldName, msgFieldName, errorDataList);
        //LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());
        //BizOptUtil.setTargetData(bizModel, targetId, errorDataList);
        bizModel.putDataSet(bizOptNode.getId(), errorDataList);
        return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(errorDataList));
    }

    private static void appendChekData(Object data, JSONArray checkRules, Map<String, DataCheckRule> ruleMap,
                                         boolean appendResult, boolean appendMsg, String resultFieldName, String msgFieldName,
                                       JSONArray errorDataList) {
        if(data instanceof JSONObject jsonObject){
            DataCheckResult result = DataCheckResult.create();
            for(Object or : checkRules){
                if(or instanceof JSONObject ruleInfo) {
                    //组装校验参数
                    JSONObject paramMap = ruleInfo.getJSONObject("params");
                    if(paramMap==null){
                        paramMap = new JSONObject();
                    }
                    String ruleId = ruleInfo.getString("ruleId");
                    DataCheckRule dataCheckRule = ruleMap.get(ruleId);
                    String checkField = ruleInfo.getString("checkField");
                    if(checkField == null || checkField.isBlank()){
                        checkField = ruleInfo.getString("fieldName");
                    }
                    paramMap.put(DataCheckRule.CHECK_VALUE_TAG, checkField);
                    boolean checkResult = result.checkData(jsonObject, dataCheckRule, paramMap, appendMsg, false);
                    if(!checkResult){
                        JSONObject errorData = new JSONObject();
                        errorData.put("data", jsonObject);
                        errorData.put("ruleId", ruleId);
                        errorData.put("ruleName", dataCheckRule.getRuleName());
                        errorData.put("checkField", checkField);
                        errorData.put("checkValue", VariableFormula.calculate(checkField, jsonObject));
                        errorData.put("errorMsg", result.getLastError());
                        errorDataList.add(errorData);
                    }
                }
            }
            if (appendResult) {
                jsonObject.put(resultFieldName, result.getResult());
            }
            if (appendMsg) {
                jsonObject.put(msgFieldName, result.getErrorMessage());
            }
            return;
        }

        if(data instanceof JSONArray jsonArray){
            for (Object obj : jsonArray) {
                appendChekData(obj, checkRules, ruleMap, appendResult, appendMsg, resultFieldName, msgFieldName, errorDataList);
            }
        }
    }
}
