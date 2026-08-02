package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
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

import java.util.*;

@Service("checkRuleOperation")
public class CheckRuleOperation implements BizOperation {
    public static final String ALGORITHM_VERSION = "check-rule-v1";

    private record CheckSpec(String ruleId, String checkField, DataCheckRule rule,
                             Map<String, Object> params) { }

    @FunctionalInterface
    private interface RowCheck {
        void accept(Map<String, Object> row) throws Exception;
    }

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
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(false);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        boolean appendResult = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "appendResult", false);
        boolean appendMsg = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "appendMsg", false);
        String resultFieldName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "resultFieldName", "__check_rule_result");
        String msgFieldName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "msgFieldName", "__check_rule_result_msg");
        //fileName
        JSONArray checkRules = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans,"checkRules");
        if (checkRules == null) {
            checkRules = new JSONArray();
        }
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
                (a) -> a instanceof JSONObject rule ? rule.getString("ruleId") : null);
        //这样只需要查询一次
        List<DataCheckRule> dataCheckRuleList = dataCheckRuleManager.listRulesByIds(ruleIds);
        Map<String,DataCheckRule> dataCheckRuleMap = new HashMap<>();
        for (DataCheckRule dataCheckRule : dataCheckRuleList) {
            dataCheckRuleMap.put(dataCheckRule.getRuleId(),dataCheckRule);
        }
        List<CheckSpec> specs = buildSpecs(checkRules, dataCheckRuleMap);
        LeftRightPair<String, Object> targetData = OptNodeParamUtil.getLeftValue(bizOptNode, varTrans, "targetData");
        Object target = targetData.getRight();
        int inputCount = DataSetOptUtil.fetchDataSize(target);
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.checkInputRows(inputCount);
        if (appendResult || appendMsg) {
            dataOptContext.rejectInPlaceMaxBytes("check");
        }

        int[] errorCount = {0};
        long[] candidateCount = {0};
        forEachRow(target, row -> {
            dataOptContext.checkExecutionAllowed();
            DataCheckResult result = DataCheckResult.create();
            for (CheckSpec spec : specs) {
                candidateCount[0]++;
                dataOptContext.checkCandidateCount(candidateCount[0]);
                checkRule(row, spec, result, appendMsg);
            }
            if (!result.getResult()) {
                errorCount[0]++;
            }
        });
        dataOptContext.checkOutputRows(errorCount[0]);

        // 第二遍只生成局部错误结果，绝不先改目标数据。
        JSONArray errorDataList = new JSONArray();
        forEachRow(target, row -> {
            dataOptContext.checkExecutionAllowed();
            DataCheckResult result = DataCheckResult.create();
            for (CheckSpec spec : specs) {
                checkRule(row, spec, result, appendMsg);
                if (!result.getResult()) {
                    JSONObject errorData = new JSONObject();
                    errorData.put("data", row);
                    errorData.put("ruleId", spec.ruleId());
                    errorData.put("ruleName", spec.rule().getRuleName());
                    errorData.put("checkField", spec.checkField());
                    errorData.put("checkValue", VariableFormula.calculate(spec.checkField(), row));
                    errorData.put("errorMsg", result.getLastError());
                    errorDataList.add(errorData);
                }
            }
        });
        dataOptContext.checkOutputForPublication(errorDataList, errorDataList.size());

        // 只有所有规则已通过且输出限额通过后，才应用原地标注。
        if (appendResult || appendMsg) {
            forEachRow(target, row -> {
                dataOptContext.checkExecutionAllowed();
                DataCheckResult result = DataCheckResult.create();
                for (CheckSpec spec : specs) {
                    checkRule(row, spec, result, appendMsg);
                }
                if (appendResult) {
                    row.put(resultFieldName, result.getResult());
                }
                if (appendMsg) {
                    row.put(msgFieldName, result.getErrorMessage());
                }
            });
        }
        bizModel.putDataSet(bizOptNode.getId(), errorDataList);
        return BizOptUtil.createResponseSuccessData(errorDataList.size());
    }

    private static List<CheckSpec> buildSpecs(JSONArray rules, Map<String, DataCheckRule> ruleMap) {
        List<CheckSpec> specs = new ArrayList<>(rules.size());
        for (Object value : rules) {
            if (!(value instanceof JSONObject ruleInfo)) {
                throw new com.centit.support.common.ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "checkRules 必须是对象数组");
            }
            String ruleId = ruleInfo.getString("ruleId");
            DataCheckRule rule = ruleMap.get(ruleId);
            if (rule == null) {
                throw new com.centit.support.common.ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    "校验规则不存在: " + ruleId);
            }
            String checkField = ruleInfo.getString("checkField");
            if (checkField == null || checkField.isBlank()) {
                checkField = ruleInfo.getString("fieldName");
            }
            if (checkField == null || checkField.isBlank() || rule.getRuleFormula() == null) {
                throw new com.centit.support.common.ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "校验规则字段或公式未配置: " + ruleId);
            }
            Map<String, Object> params = new HashMap<>();
            JSONObject configuredParams = ruleInfo.getJSONObject("params");
            if (configuredParams != null) {
                params.putAll(configuredParams);
            }
            params.put(DataCheckRule.CHECK_VALUE_TAG, checkField);
            specs.add(new CheckSpec(ruleId, checkField, rule, params));
        }
        return specs;
    }

    private static boolean checkRule(Map<String, Object> row, CheckSpec spec,
                                     DataCheckResult result, boolean appendMessage) {
        return result.checkData(row, spec.rule(), spec.params(), appendMessage, false);
    }

    private static void forEachRow(Object data, RowCheck check) throws Exception {
        if (data instanceof Map<?, ?> map) {
            //noinspection unchecked
            check.accept((Map<String, Object>) map);
            return;
        }
        if (data instanceof Collection<?> collection) {
            for (Object value : collection) {
                if (!(value instanceof Map<?, ?> map)) {
                    throw new com.centit.support.common.ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                        "check 目标数据必须是对象或对象数组");
                }
                //noinspection unchecked
                check.accept((Map<String, Object>) map);
            }
            return;
        }
        if (data != null) {
            throw new com.centit.support.common.ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                "check 目标数据必须是对象或对象数组");
        }
    }
}
