package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;

import java.util.Collection;
import java.util.List;
import java.util.Map;

public class AppendFieldOperation implements BizOperation {
    public static final String ALGORITHM_VERSION = "append-field-v1";

    /**
     * type: append
     * 派生字段：在现有的数据集（MAP）中添加计算的值
     * targetData : {
     *     "__type__": "leftValue",
     *     "value": "变量表达式.通常指向一个数据集"
     * },
     * fieldMap:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "fieldName"，
     *        value: "express-string; 表达式字符串",
     *      }
     *    ]
     *}
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 脱敏后的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(false);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Map<String, String> mapInfo = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans,"fieldMap");
        LeftRightPair<String, Object> targetData = OptNodeParamUtil.getLeftValue(bizOptNode, varTrans, "targetData");
        LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());
        int count = 0;
        Object data = targetData.getRight();
        int inputCount = DataSetOptUtil.fetchDataSize(data);
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.checkInputRows(inputCount);
        if (mapInfo != null && data != null) {
            dataOptContext.checkOutputRows(inputCount);
            dataOptContext.rejectInPlaceMaxBytes("append");
            // 第一遍只计算，验证所有表达式可以完成；不修改目标对象。
            validateDeriveField(varTrans, data, mapInfo.entrySet(), dataOptContext);
            Object newData = appendDeriveField(varTrans, data, mapInfo.entrySet(), dataOptContext);
            BizOptUtil.setTargetData(bizModel, targetId, newData);
        }
        return BizOptUtil.createResponseSuccessData(count);
    }

    /**
     * 数据集 增加派生字段
     *
     * @param inData     原始数据集
     * @param formulaMap 字段映射关系， value为计算表达式
     */
    private static Object appendDeriveField(BizModelJSONTransform varTrans, Object inData,
                                            Collection<Map.Entry<String, String>> formulaMap,
                                            DataOptContext context) {
        if(DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(inData))) {
            List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
            int rowCount = data.size();
            int rowIndex = 0;
            for (Map<String, Object> obj : data) {
                context.checkExecutionAllowed();
                obj.putAll(MapDataOperation.mapDataRow(varTrans, obj, rowIndex, rowCount, formulaMap));
                rowIndex++;
            }
            return data;
        } else {
            Map<String, Object> firstRow = DataSetOptUtil.fetchFirstRow(inData);
            if(firstRow == null) {
                return null;
            }
            context.checkExecutionAllowed();
            firstRow.putAll(MapDataOperation.mapDataRow(varTrans, firstRow, 0, 1, formulaMap));
            return firstRow;
        }
    }

    private static void validateDeriveField(BizModelJSONTransform varTrans, Object inData,
                                            Collection<Map.Entry<String, String>> formulaMap,
                                            DataOptContext context) {
        if (DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(inData))) {
            List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
            int rowIndex = 0;
            for (Map<String, Object> row : data) {
                context.checkExecutionAllowed();
                MapDataOperation.mapDataRow(varTrans, row, rowIndex++, data.size(), formulaMap);
            }
        } else {
            Map<String, Object> firstRow = DataSetOptUtil.fetchFirstRow(inData);
            if (firstRow != null) {
                context.checkExecutionAllowed();
                MapDataOperation.mapDataRow(varTrans, firstRow, 0, 1, formulaMap);
            }
        }
    }
}
