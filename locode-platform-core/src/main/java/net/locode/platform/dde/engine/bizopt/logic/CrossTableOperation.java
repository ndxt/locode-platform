package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.GeneralAlgorithm;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.collections4.ListUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class CrossTableOperation implements BizOperation {

    /**
     * type: crossTable
     * 交叉制表
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * rowFields: [ "fieldName", "fieldName2", "fieldName3" ],
     * columnFields: [ "fieldName", "fieldName2", "fieldName3" ],
     * filedConcatChar: ": 字段名之间的连接字符，默认值为 ：",
     * fieldContainColumn : "true : false 属性名是否保留旧的字段名 默认为false， 用五月份的销售额为例来说明差别
     *                    false   5:sales  , true  month:5:sales "
     * appendStatField: "添加 统计字段： 0 none 没有 1 only total 只有总计 2 明细  3 cube 明细和和总"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 表格数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        List<String> rowFields = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "rowFields");
        List<String> columnFields = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "columnFields");
        if(rowFields==null && columnFields.isEmpty()){
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.group_config_empty", dataOptContext.getLocale()));
        }
        String filedConcatChar = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "filedConcatChar", ":");
        boolean fieldContainColumn = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "fieldContainColumn", false);
        int appendStatField = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "appendStatField", 0);
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (data != null) {
            Object destDs = crossTabulation(data, rowFields, columnFields, fieldContainColumn, filedConcatChar, appendStatField);
            bizModel.putDataSet(bizOptNode.getId(), destDs);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    /***
     * 交叉制表 数据处理
     * @param inData 输入数据集
     * @param colHeaderFields 列头信息
     * @param rowHeaderFields 行头信息
     * @param fieldContainColumn 生成的新字段中是否保留原有老字段部分
     * 比如： 新字段值为  name:动态值:fieldName  当fieldContainColumn=false时  name:部分将不会被保留
     * @param concatStr 字段名连接字符
     * @param statType 统计方式 0 none 没有 1 only total 只有总计 2 明细 3 cube 明细和和总计， 有多个分组时有效
     * @return 输出数据集
     */
    public static Object crossTabulation(Object inData, List<String> rowHeaderFields, List<String> colHeaderFields,
                                          boolean fieldContainColumn, String concatStr, int statType) {
        if (inData == null) {
            return inData;
        }
        List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
        if (data == null || data.isEmpty()) {
            return inData;
        }
        if (rowHeaderFields.size() + colHeaderFields.size() >= data.get(0).size()) {
            throw new ObjectException(I18nSupport.getMessage("dde.611.invalid_data"));
        }
        int colHeaderCount = colHeaderFields.size();
        List<String> keyRows = ListUtils.union(rowHeaderFields, colHeaderFields);
        //根据维度进行排序 行头、列头
        DataSetOptUtil.sortByFields(data, keyRows, DataSetOptUtil.SORT_NULL_AS_FIRST);
        List<Map<String, Object>> newData = new ArrayList<>();
        Map<String, Object> preRow = null;
        Map<String, Object> newRow = null;
        for (Map<String, Object> row : data) {
            if (row == null) {
                continue;
            }
            if (DataSetOptUtil.compareTwoRow(preRow, row, rowHeaderFields, DataSetOptUtil.SORT_NULL_AS_FIRST) != 0) {
                if (preRow != null && newRow != null) {
                    newData.add(newRow);
                }
                // 新建数据临时数据空间
                newRow = new HashMap<>(rowHeaderFields.size());
                // rowHeaderFields 一般为分组信息
                for (String key : rowHeaderFields) {
                    newRow.put(key, row.get(key));
                }
            }
            // 一般为统计信息
            StringBuilder colPrefix = new StringBuilder(128);
            for (String key : colHeaderFields) {
                if(fieldContainColumn){
                    colPrefix.append(key).append(concatStr);
                }
                colPrefix.append(row.get(key)).append(concatStr);
            }
            String prefix = colPrefix.toString();
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                String key = entry.getKey();
                if (!keyRows.contains(key)) {
                    if (newRow == null) { // 这一句应该永远运行不到
                        newRow = new HashMap<>(row.size());
                    }
                    newRow.put(prefix + key, entry.getValue());
                    // 添加行统计行统计信息
                    if(statType == 1 || statType == 3){ // _totalSum
                        String fieldName = key + concatStr + "_totalSum";
                        newRow.compute(fieldName, (k, preSum) -> GeneralAlgorithm.addTwoObject(preSum, entry.getValue(), false));
                    }
                    if( (statType == 2 || statType == 3) && colHeaderCount > 1) { //_detailSum colHeaderCount == 2
                        for (String colKek : colHeaderFields) {
                            StringBuilder detailSumField = new StringBuilder(80);
                            if(fieldContainColumn){
                                detailSumField.append(colKek).append(concatStr);
                            }
                            detailSumField.append(row.get(colKek)).append(concatStr)
                                    .append(key).append(concatStr).append("_detailSum");
                            String fieldName = detailSumField.toString();
                            newRow.compute(fieldName, (k, preSum) -> GeneralAlgorithm.addTwoObject(preSum, entry.getValue(), false));
                        }
                    }
                }
            }
            preRow = row;
        }

        if (preRow != null && newRow != null) {
            newData.add(newRow);
        }
        return newData;
    }

}
