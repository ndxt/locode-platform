package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.CollectionsOpt;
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

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class IntersectSetOperation implements BizOperation {

    /**
     * type: intersect
     * 交集: 求两个数据集的交集
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * data2:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * unionData: “true|false false: 用data2中的数据过滤data中的数据”,
     * primaryKeyMap:{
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
     * @return 运行结果 统计结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Map<String, String> primaryKeyMap = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans, "primaryKeyMap");
        if(primaryKeyMap == null || primaryKeyMap.isEmpty()){
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.pk_field_mapping_required", dataOptContext.getLocale()));
        }
        Object mainDataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        Object slaveDataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data2");
        boolean unionData = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans,"unionData" ,false);
        Object dataSet = intersectTwoDataSet(mainDataSet, slaveDataSet, new ArrayList<>(primaryKeyMap.entrySet()), unionData);
        if(dataSet!=null) {
            bizModel.putDataSet(bizOptNode.getId(), dataSet);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    /**
     * 求两个集合的交集
     *
     * @param mainDataSet   主数据集
     * @param slaveDataSet  次数据集
     * @param primaryFields 主键列
     * @param unionData     是否合并数据，是否用 slaveData中额外的数据项填补 mainData中的数据
     * @return newDataSet
     */
    public static Object intersectTwoDataSet(Object mainDataSet, Object slaveDataSet,
                                              List<Map.Entry<String, String>> primaryFields, boolean unionData) {
        if (mainDataSet == null) {
            return null;
        }
        if (slaveDataSet == null) {
            return null;
        }
        List<Map<String, Object>> mainData = CollectionsOpt.cloneList(DataSetOptUtil.objectToDataList(mainDataSet));
        List<Map<String, Object>> slaveData = CollectionsOpt.cloneList(DataSetOptUtil.objectToDataList(slaveDataSet));
        List<String> mainFields = new ArrayList<>();
        List<String> slaveFields = new ArrayList<>();
        DataSetOptUtil.splitMainAndSlave(primaryFields, mainFields, slaveFields);
        DataSetOptUtil.sortByFields(mainData, mainFields, DataSetOptUtil.SORT_NULL_AS_FIRST);
        DataSetOptUtil.sortByFields(slaveData, slaveFields, DataSetOptUtil.SORT_NULL_AS_FIRST);
        int i = 0;
        int j = 0;
        List<Map<String, Object>> newData = new ArrayList<>();
        while (i < mainData.size() && j < slaveData.size()) {
            int nc = DataSetOptUtil.compareTwoRowWithMap(mainData.get(i), slaveData.get(j), primaryFields, DataSetOptUtil.SORT_NULL_AS_FIRST);
            if (nc == 0) {
                Map<String, Object> newRow = new HashMap<>();
                if (unionData) {
                    newRow.putAll(slaveData.get(j));
                }
                newRow.putAll(mainData.get(i));

                if (!newRow.isEmpty()) {
                    newData.add(newRow);
                }
                i++;
                j++;
            } else if (nc < 0) {
                i++;
            } else {
                j++;
            }

        }
        return newData;
    }
}
