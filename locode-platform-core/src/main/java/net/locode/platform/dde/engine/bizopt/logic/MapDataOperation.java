package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.*;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

import java.util.*;


public class MapDataOperation implements BizOperation{

    /**
     * type: map
     * 映射数据行 ： 通过对一个数据集的数据计算，形成一个新的数据集
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * fieldMap:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "fieldName"，
     *        value: "express-string; 表达式字符串",
     *      }
     *    ]
     *}
     * normalize : 可选字段到规则的 Map，或规则行数组；规则可用 | 组合，允许 trim、lower、upper、
     * collapseWhitespace、nullIfBlank、string、number、coalesce:默认值，例如
     * {"name":"trim|lower", "amount":"number", "code":"nullIfBlank|coalesce:UNKNOWN"}。
     * normalize 仅执行上述受限函数，不接受脚本、任意代码或 VariableFormula 作为规则。
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果，新的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        //String sourDsName = getJsonFieldString(bizOptJson, "source", bizModel.getModelName());
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Map<String, String> mapInfo = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans,"fieldMap");
        Object dataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        Object normalize = bizOptNode.getCallParams() != null
            && bizOptNode.getCallParams().containsKey("normalize")
            ? OptNodeParamUtil.getParam(bizOptNode, varTrans, "normalize") : null;
        if (mapInfo == null) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.fieldmap_empty"));
        }
        int inputCount = DataSetOptUtil.fetchDataSize(dataSet);
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.checkInputRows(inputCount);
        Object destDs = mapDateSetByFormula(varTrans, dataSet, mapInfo.entrySet(), normalize);
        bizModel.putDataSet(bizOptNode.getId(), destDs);
        return BizOptUtil.createResponseSuccessData(1);
    }
    /**
     * 数据集 映射
     * @param varTrans     BizModelJSONTransform
     * @param inRow      原始数据
     * @param formulaMap 字段映射关系
     * @param rowInd     行序号
     * @param rowCount  行总数
     * @return 新的数据集
     */
    public static Map<String, Object> mapDataRow(BizModelJSONTransform varTrans, Map<String, Object> inRow, int rowInd, int rowCount,
                                                 Collection<Map.Entry<String, String>> formulaMap) {
        return mapDataRow(varTrans, inRow, rowInd, rowCount, formulaMap, null);
    }

    public static Map<String, Object> mapDataRow(BizModelJSONTransform varTrans, Map<String, Object> inRow, int rowInd, int rowCount,
                                                 Collection<Map.Entry<String, String>> formulaMap,
                                                 Object normalize) {
        if (formulaMap == null) {
            return inRow;
        }
        VariableFormula formula = new VariableFormula();
        formula.setExtendFuncMap(DataSetOptUtil.extendFuncs);
        formula.setTrans(new DataRowVariableTranslate(varTrans, inRow, rowInd, rowCount));
        Map<String, Object> newRow = new HashMap<>(formulaMap.size());
        for (Map.Entry<String, String> ent : formulaMap) {
            if(StringUtils.isBlank(ent.getValue())){
                newRow.put(ent.getKey(), ent.getValue());
            } else{
                formula.setFormula(ent.getValue());
                newRow.put(ent.getKey(), formula.calcFormula());
            }
        }
        applyNormalize(newRow, normalize);
        return newRow;
    }

    /**
     * 数据集 映射
     * @param varTrans     BizModelJSONTransform
     * @param inData     原始数据集
     * @param formulaMap 字段映射关系， value为计算表达式
     * @return 新的数据集
     */
    public static Object mapDateSetByFormula(BizModelJSONTransform varTrans, Object inData, Collection<Map.Entry<String, String>> formulaMap) {
        return mapDateSetByFormula(varTrans, inData, formulaMap, null);
    }

    public static Object mapDateSetByFormula(BizModelJSONTransform varTrans, Object inData,
                                             Collection<Map.Entry<String, String>> formulaMap,
                                             Object normalize) {
        if(inData==null ){
            return null;
        }
        if(DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(inData))) {
            List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
            List<Map<String, Object>> newData = new ArrayList<>(data.size());
            int rowCount = data.size();
            int rowIndex = 0;
            for (Map<String, Object> obj : data) {
                newData.add(mapDataRow(varTrans, obj, rowIndex, rowCount, formulaMap, normalize));
                rowIndex++;
            }
            return newData;
        } else {
            Map<String, Object> firstRow = DataSetOptUtil.fetchFirstRow(inData);
            return mapDataRow(varTrans, firstRow, 0, 1, formulaMap, normalize);
        }
    }

    /** Apply only the small, deterministic normalization vocabulary. */
    @SuppressWarnings("unchecked")
    public static void applyNormalize(Map<String, Object> row, Object normalize) {
        if (normalize == null) return;
        if (normalize instanceof Map<?, ?> map) {
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                applyNormalizeRule(row, String.valueOf(entry.getKey()), entry.getValue());
            }
            return;
        }
        if (normalize instanceof Collection<?> collection) {
            for (Object item : collection) {
                if (!(item instanceof Map<?, ?> rule)) {
                    throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                        I18nSupport.getMessage("dde.614.normalize_rule_invalid"));
                }
                Object field = rule.get("field");
                Object operation = rule.containsKey("op") ? rule.get("op") : rule.get("function");
                if (field == null || operation == null) {
                    throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                        I18nSupport.getMessage("dde.614.normalize_rule_field_op_required"));
                }
                applyNormalizeRule(row, String.valueOf(field), operation);
            }
            return;
        }
        throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
            I18nSupport.getMessage("dde.614.normalize_rule_invalid"));
    }

    private static void applyNormalizeRule(Map<String, Object> row, String field, Object rule) {
        String expression = String.valueOf(rule).trim();
        if (expression.isEmpty()) return;
        if (expression.indexOf('|') >= 0) {
            for (String operation : expression.split("\\|")) {
                applyNormalizeRule(row, field, operation);
            }
            return;
        }
        String[] pieces = expression.split(":", 2);
        String operation = pieces[0].trim().toLowerCase(Locale.ROOT);
        Object value = row.get(field);
        switch (operation) {
            case "trim" -> row.put(field, value == null ? null : String.valueOf(value).trim());
            case "lower" -> row.put(field, value == null ? null : String.valueOf(value).toLowerCase(Locale.ROOT));
            case "upper" -> row.put(field, value == null ? null : String.valueOf(value).toUpperCase(Locale.ROOT));
            case "collapsewhitespace" -> row.put(field, value == null ? null
                : String.valueOf(value).trim().replaceAll("\\s+", " "));
            case "nullIfBlank" -> row.put(field, value == null || StringUtils.isBlank(String.valueOf(value)) ? null : value);
            case "string" -> row.put(field, value == null ? null : String.valueOf(value));
            case "number" -> {
                if (value == null || StringUtils.isBlank(String.valueOf(value))) {
                    row.put(field, null);
                } else {
                    try {
                        row.put(field, new java.math.BigDecimal(String.valueOf(value).trim()));
                    } catch (NumberFormatException e) {
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("dde.611.normalize_number_convert_failed"));
                    }
                }
            }
            case "coalesce" -> {
                if (value == null || StringUtils.isBlank(String.valueOf(value))) {
                    row.put(field, pieces.length > 1 ? pieces[1] : null);
                }
            }
            default -> throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.normalize_function_not_support"));
        }
    }

}
