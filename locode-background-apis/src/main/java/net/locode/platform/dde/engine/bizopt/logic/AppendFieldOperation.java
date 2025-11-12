package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;

import java.util.Collection;
import java.util.List;
import java.util.Map;

public class AppendFieldOperation implements BizOperation {

    /**
     * 派生字段：在现有的数据集（MAP）中添加计算的值
     * targetData : {
     *     "__type__": "rightValue",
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
     * 脱敏操作
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 脱敏后的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Map<String, String> mapInfo = bizOptNode.getStringMapParam(varTrans,"fieldMap");
        LeftRightPair<String, Object> targetData = bizOptNode.getRightValue(varTrans, "targetData");
        LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());
        int count = 0;
        Object data = targetData.getRight();
        if (mapInfo != null && data != null) {
            DataSet inData = new DataSet(data);
            count = inData.getSize();
            Object newData = appendDeriveField(varTrans, inData, mapInfo.entrySet());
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
    private static Object appendDeriveField(BizModelJSONTransform varTrans, DataSet inData, Collection<Map.Entry<String, String>> formulaMap) {
        if(DataSet.DATA_SET_TYPE_TABLE.equals(inData.getDataSetType())) {
            List<Map<String, Object>> data = inData.getDataAsList();
            int rowCount = data.size();
            int rowIndex = 0;
            for (Map<String, Object> obj : data) {
                obj.putAll(MapDataOperation.mapDataRow(varTrans, obj, rowIndex, rowCount, formulaMap));
                rowIndex++;
            }
            return data;
        } else {
            if(inData.getSize() == 0){
                return null;
            }
            Map<String, Object> firstRow = inData.getFirstRow();
            firstRow.putAll(MapDataOperation.mapDataRow(varTrans, firstRow, 0, 1, formulaMap));
            return firstRow;
        }
    }
}
