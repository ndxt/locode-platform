package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.compiler.VariableFormula;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataRowVariableTranslate;
import net.locode.platform.dde.utils.DataSetOptUtil;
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
        Object destDs = mapDateSetByFormula(varTrans, dataSet, mapInfo.entrySet());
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
        if(inData==null ){
            return null;
        }
        if(DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(inData))) {
            List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
            List<Map<String, Object>> newData = new ArrayList<>(data.size());
            int rowCount = data.size();
            int rowIndex = 0;
            for (Map<String, Object> obj : data) {
                newData.add(mapDataRow(varTrans, obj, rowIndex, rowCount, formulaMap));
                rowIndex++;
            }
            return newData;
        } else {
            Map<String, Object> firstRow = DataSetOptUtil.fetchFirstRow(inData);
            return mapDataRow(varTrans, firstRow, 0, 1, formulaMap);
        }
    }

}
