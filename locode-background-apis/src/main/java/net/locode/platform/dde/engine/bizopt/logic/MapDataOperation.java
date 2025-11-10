package net.locode.platform.dde.engine.bizopt.logic;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;


public class MapDataOperation implements BizOperation{

    public static Object mapDateSetByFormula(BizModelJSONTransform varTrans, Object argData, Collection<Map.Entry<String, String>> formulaMap) {
        if(argData==null ){
            return null;
        }
        DataSet inData = new DataSet(argData);
        if(DataSet.DATA_SET_TYPE_TABLE.equals(inData.getDataSetType())) {
            List<Map<String, Object>> data = inData.getDataAsList();
            List<Map<String, Object>> newData = new ArrayList<>(data.size());
            int rowCount = data.size();
            int rowIndex = 0;
            for (Map<String, Object> obj : data) {
                newData.add(DataSetOptUtil.mapDataRow(varTrans, obj, rowIndex, rowCount, formulaMap));
                rowIndex++;
            }
            return newData;
        } else {
            Map<String, Object> firstRow = inData.getFirstRow();
            return DataSetOptUtil.mapDataRow(varTrans, firstRow, 0, 1, formulaMap);
        }
    }

    /**
     * 映射数据行
     * @param bizModel 全局数据
     * @param bizOptNode 操作节点
     * @param dataOptContext 调用上下文
     * @return 运行结果
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        //String sourDsName = getJsonFieldString(bizOptJson, "source", bizModel.getModelName());
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String targetDsName = bizOptNode.getId();
        Map<String, String> mapInfo = bizOptNode.getStringMapParam(varTrans,"fieldMap");
        Object dataSet = bizOptNode.getParam(varTrans, "data");
        Object destDs = mapDateSetByFormula(varTrans, dataSet, mapInfo.entrySet());
        bizModel.putDataSet(targetDsName, destDs);
        return BizOptUtil.createResponseSuccessData(1);
    }
}
