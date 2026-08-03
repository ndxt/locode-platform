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
import net.locode.platform.dde.utils.SensitiveDataRedactor;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataCheckRuleManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.utils.DataCheckResult;
import org.apache.commons.lang3.StringUtils;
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
        void accept(Map<String, Object> row, int rowIndex) throws Exception;
    }

    @Autowired
    private DataCheckRuleManager dataCheckRuleManager;

    @Autowired
    private MetaDataCache metaDataCache;

    /**
     * type: check
     * 校验数据集； 返回不符合项列表
     * targetData:{
     *     "__type__": "leftValue",
     *     "value": "目标数据集变量名"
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
     * 也可在同一 checkRules 数组中使用完整运行时规则：
     * { checkField: "amount", ruleKey: "nonNegative", ruleName: "非负数",
     *   ruleFormula: "checkValue >= 0", faultMessage: "金额必须为非负数", params: {} }。
     * 完整规则必须提供 ruleFormula；ruleKey、ruleName、faultMessage 可选，公式使用受限
     * VariableFormula 求值，不得包含脚本、反射、文件、网络或进程操作。完整规则项与同一项
     * 的 ruleId 互斥，但两种形式可以在同一数组中混合。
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
        Set<String> ruleIds = new HashSet<>(CollectionsOpt.mapCollectionToSet(checkRules,
                (a) -> a instanceof JSONObject rule ? rule.getString("ruleId") : null));
        ruleIds.removeIf(StringUtils::isBlank);
        // 租户边界在 SQL 层限定：普通租户读取本租户 + system 公共规则，system 只读 system。
        String currentTopUnit = dataOptContext.fetchTopUnit();
        List<DataCheckRule> dataCheckRuleList = ruleIds.isEmpty()
            ? List.of() : dataCheckRuleManager.listRulesByIdsForExecution(ruleIds, currentTopUnit);
        Map<String,DataCheckRule> dataCheckRuleMap = new HashMap<>();
        for (DataCheckRule dataCheckRule : dataCheckRuleList) {
            dataCheckRuleMap.put(dataCheckRule.getRuleId(), dataCheckRule);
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

        // 单遍执行规则：每条规则用独立的 DataCheckResult 判定，既产出错误明细，又记录每行
        // 标注信息（passed/msg）。规则公式只求值一次，避免对同一规则集多次遍历；独立判定
        // 也修正了累计布尔（一旦为 false 不复位）导致通过规则被误记为失败、错误消息指向
        // 其它规则的缺陷。
        int[] errorCount = {0};
        long[] candidateCount = {0};
        JSONArray errorDataList = new JSONArray();
        final boolean needAnnotation = appendResult || appendMsg;
        List<Boolean> rowPassedByIdx = needAnnotation ? new ArrayList<>() : null;
        List<String> rowMsgByIdx = needAnnotation ? new ArrayList<>() : null;
        forEachRow(target, (row, rowIndex) -> {
            dataOptContext.checkExecutionAllowed();
            boolean rowPassed = true;
            StringBuilder rowMsg = null;
            for (CheckSpec spec : specs) {
                candidateCount[0]++;
                dataOptContext.checkCandidateCount(candidateCount[0]);
                DataCheckResult specResult = DataCheckResult.create();
                checkRule(row, spec, specResult, appendMsg);
                if (!specResult.getResult()) {
                    rowPassed = false;
                    String msg = safeErrorMessage(specResult.getLastError(), row, spec);
                    JSONObject errorData = new JSONObject();
                    // Do not place the full source row (or the checked value) in a result
                    // detail; a source dataset may contain passwords or other sensitive data.
                    errorData.put("rowIndex", rowIndex);
                    errorData.put("ruleId", spec.ruleId());
                    errorData.put("ruleName", spec.rule().getRuleName());
                    errorData.put("checkField", spec.checkField());
                    errorData.put("errorMsg", msg);
                    errorDataList.add(errorData);
                    if (appendMsg) {
                        if (rowMsg == null) {
                            rowMsg = new StringBuilder();
                        } else {
                            rowMsg.append("; ");
                        }
                        rowMsg.append(msg);
                    }
                }
            }
            if (needAnnotation) {
                while (rowPassedByIdx.size() <= rowIndex) {
                    rowPassedByIdx.add(Boolean.TRUE);
                    rowMsgByIdx.add(null);
                }
                rowPassedByIdx.set(rowIndex, rowPassed);
                rowMsgByIdx.set(rowIndex, rowMsg == null ? null : rowMsg.toString());
            }
            if (!rowPassed) {
                errorCount[0]++;
            }
        });
        dataOptContext.checkOutputRows(errorCount[0]);
        dataOptContext.checkOutputForPublication(errorDataList, errorDataList.size());

        // 输出限额通过后才原地标注，避免限额失败时留下半标注；标注遍历只写字段，不重新求值规则。
        if (needAnnotation) {
            forEachRow(target, (row, rowIndex) -> {
                if (appendResult) {
                    row.put(resultFieldName, rowIndex < rowPassedByIdx.size()
                        ? rowPassedByIdx.get(rowIndex) : Boolean.TRUE);
                }
                if (appendMsg) {
                    String msg = rowIndex < rowMsgByIdx.size() ? rowMsgByIdx.get(rowIndex) : null;
                    row.put(msgFieldName, msg == null ? "" : msg);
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
            String inlineFormula = ruleInfo.getString("ruleFormula");
            boolean inline = StringUtils.isNotBlank(inlineFormula)
                || StringUtils.isNotBlank(ruleInfo.getString("ruleKey"));
            if (inline && StringUtils.isNotBlank(ruleId)) {
                throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "checkRules 不能在同一项混用 ruleId 和完整规则");
            }
            if (inline) {
                if (StringUtils.isBlank(inlineFormula)) {
                    throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                        "完整校验规则缺少 ruleFormula");
                }
                validateRuleFormula(inlineFormula);
                rule = new DataCheckRule();
                rule.setRuleId(StringUtils.defaultIfBlank(ruleInfo.getString("ruleKey"),
                    "inline-" + rules.indexOf(ruleInfo)));
                rule.setRuleName(StringUtils.defaultIfBlank(ruleInfo.getString("ruleName"), rule.getRuleId()));
                rule.setRuleFormula(inlineFormula);
                rule.setFaultMessage(StringUtils.defaultIfBlank(ruleInfo.getString("faultMessage"),
                    "校验不通过"));
                ruleId = rule.getRuleId();
            } else if (rule == null) {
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
            validateRuleFormula(rule.getRuleFormula());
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

    private static void validateRuleFormula(String formula) {
        String normalized = formula.toLowerCase(Locale.ROOT);
        if (normalized.matches("(?s).*\\b(java|class|reflect|runtime|process|exec|file|http|https|script|import|new)\\b.*")) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                "校验规则公式包含不允许的操作");
        }
    }

    private static boolean checkRule(Map<String, Object> row, CheckSpec spec,
                                     DataCheckResult result, boolean appendMessage) {
        return result.checkData(row, spec.rule(), spec.params(), appendMessage, false);
    }

    /**
     * Legacy rule templates may interpolate checkValue/params. Keep the useful rule message,
     * but remove the concrete values before publishing an error detail or an appended message.
     */
    private static String safeErrorMessage(String message, Map<String, Object> row, CheckSpec spec) {
        return safeErrorMessage(message, row, List.of(spec));
    }

    private static String safeErrorMessage(String message, Map<String, Object> row,
                                           Collection<CheckSpec> specs) {
        if (message == null || message.isEmpty()) {
            return message;
        }
        String safe = message;
        for (CheckSpec spec : specs) {
            Object checkValue = null;
            try {
                String checkFormula = spec.checkField().startsWith("f:")
                    ? spec.checkField().substring(2) : spec.checkField();
                checkValue = VariableFormula.calculate(checkFormula, row);
            } catch (RuntimeException ignored) {
                // The rule was already evaluated; sanitization must not change its result.
            }
            safe = replaceConcreteValue(safe, checkValue);
            for (Map.Entry<String, Object> param : spec.params().entrySet()) {
                if (!DataCheckRule.CHECK_VALUE_TAG.equals(param.getKey())) {
                    safe = replaceConcreteValue(safe, param.getValue());
                }
            }
        }
        return SensitiveDataRedactor.redactText(safe);
    }

    private static String replaceConcreteValue(String text, Object value) {
        if (value == null) {
            return text;
        }
        String rendered = String.valueOf(value);
        return rendered.isEmpty() ? text : text.replace(rendered, "[REDACTED]");
    }

    private static void forEachRow(Object data, RowCheck check) throws Exception {
        if (data instanceof Map<?, ?> map) {
            //noinspection unchecked
            check.accept((Map<String, Object>) map, 0);
            return;
        }
        if (data instanceof Collection<?> collection) {
            int rowIndex = 0;
            for (Object value : collection) {
                if (!(value instanceof Map<?, ?> map)) {
                    throw new com.centit.support.common.ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                        "check 目标数据必须是对象或对象数组");
                }
                //noinspection unchecked
                check.accept((Map<String, Object>) map, rowIndex++);
            }
            return;
        }
        if (data != null) {
            throw new com.centit.support.common.ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                "check 目标数据必须是对象或对象数组");
        }
    }
}
