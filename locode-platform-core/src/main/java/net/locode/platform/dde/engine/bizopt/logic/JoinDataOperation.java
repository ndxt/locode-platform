package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.GeneralAlgorithm;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;

import java.util.*;
import java.util.regex.Pattern;

public class JoinDataOperation implements BizOperation {

    /**
     * type: join
     * 左右连接：两件两个数据集
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * data2:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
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
        Object dataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        Object dataSet2 = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data2");
        String joinType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"joinType" ,ConstantValue.DATASET_JOIN_TYPE_INNER);
        Object destDs;
        if(ConstantValue.DATASET_JOIN_TYPE_APPEND.equalsIgnoreCase(joinType)){
            destDs = leftAppendTwoDataSet(dataSet, dataSet2, primaryKeyMap.entrySet());
        } else {
            destDs = joinTwoDataSet(dataSet, dataSet2, primaryKeyMap.entrySet(), joinType);
        }
        if (destDs != null) {
            bizModel.putDataSet(bizOptNode.getId(), destDs);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    private static boolean matchToRow(Map<String, Object> data1, Map<String, Object> data2, Collection<Map.Entry<String, String>> fields) {
        if (data1 == null || data2 == null || fields == null) {
            return false;
        }
        for (Map.Entry<String, String> field : fields) {
            Object object1 = data1.get(field.getKey());
            Object object2 = data2.get(field.getKey());
            if(GeneralAlgorithm.compareTwoObject(object1, object2, DataSetOptUtil.SORT_NULL_AS_FIRST) != 0) {
                if (object2 instanceof String) {
                    boolean mch = Pattern.compile((String) object2)
                            .matcher(StringBaseOpt.objectToString(object1)).find();
                    if (!mch) {
                        return false;
                    }
                } else {
                    return false;
                }
            }
        }
        return true;
    }

    private static Object leftAppendTwoDataSet(Object mainDataSet, Object slaveDataSet, Collection<Map.Entry<String, String>> primaryFields) {
        if (slaveDataSet == null || mainDataSet == null) {
            return mainDataSet;
        }
        List<Map<String, Object>> slaveData = DataSetOptUtil.objectToDataList(slaveDataSet);
        List<Map<String, Object>> newData = new ArrayList<>();
        for(Map<String, Object> leftRow :DataSetOptUtil.objectToDataList(mainDataSet)){
            Map<String, Object> newRow = new HashMap<>();
            for(Map<String, Object> rightRow : slaveData){
                // 不是严格相等，相等或者 模式匹配
                if(matchToRow(leftRow, rightRow, primaryFields)) {
                    newRow.putAll(rightRow);
                    break;
                }
            }
            newRow.putAll(leftRow);
            newData.add(newRow);
        }
        return newData;
    }

    /**
     * 合并两个数据集; 类似于 数据的 join， 但是不同的是 如果有相同的字段 以mainDataSet为准，
     * 连接字段最好是主键（或者唯一），否则系统会保证多的哪个dataSet被加入，但不一定会被连接
     *
     * @param mainDataSet   主数据集
     * @param slaveDataSet  次数据集
     * @param primaryFields 主键列
     * @param join          innerJoin， leftjoin rightjoin alljoin
     * @return DataSet
     */
    private static Object joinTwoDataSet(Object mainDataSet, Object slaveDataSet, Collection<Map.Entry<String, String>> primaryFields, String join) {
        final boolean leftJoin = ConstantValue.DATASET_JOIN_TYPE_LEFT.equalsIgnoreCase(join) || ConstantValue.DATASET_JOIN_TYPE_OUTER.equalsIgnoreCase(join);
        final boolean rightJoin = ConstantValue.DATASET_JOIN_TYPE_RIGHT.equalsIgnoreCase(join) || ConstantValue.DATASET_JOIN_TYPE_OUTER.equalsIgnoreCase(join);
        if (mainDataSet == null) {
            if(rightJoin)
                return slaveDataSet;
            return null;
        }
        if (slaveDataSet == null) {
            if(leftJoin)
                return mainDataSet;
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
            Map<String, Object> newRow = new HashMap<>();
            if (nc == 0) {
                newRow.putAll(slaveData.get(j));
                newRow.putAll(mainData.get(i));
                /* 这边如果需要实现 数据库jion 的 笛卡尔积，需要遍列所有相同的key ， 只确保每一条数据都有对应上
                 * 就是只能保证一对多的情况正确，不能保证多对多的情况正确*/
                boolean equalNextMain = i < mainData.size() - 1 &&   DataSetOptUtil.compareTwoRow(
                        mainData.get(i), mainData.get(i + 1), mainFields, DataSetOptUtil.SORT_NULL_AS_FIRST) == 0;
                boolean equalNextSlave = j < slaveData.size() - 1 && DataSetOptUtil.compareTwoRow(
                        slaveData.get(j), slaveData.get(j + 1), slaveFields, DataSetOptUtil.SORT_NULL_AS_FIRST) == 0;
                if (equalNextMain && !equalNextSlave) {
                    i++;
                } else if (!equalNextMain && equalNextSlave) {
                    j++;
                } else {
                    i++;
                    j++;
                }
            } else if (nc < 0) {
                if (leftJoin) {
                    newRow.putAll(mainData.get(i));
                }
                i++;
            } else {
                if (rightJoin) {
                    newRow.putAll(slaveData.get(j));
                }
                j++;
            }
            if (!newRow.isEmpty()) {
                newData.add(newRow);
            }
        }
        if (leftJoin) {
            while (i < mainData.size()) {
                Map<String, Object> newRow = new HashMap<>(mainData.get(i));
                newData.add(newRow);
                i++;
            }
        }
        if (rightJoin) {
            while (j < slaveData.size()) {
                Map<String, Object> newRow = new HashMap<>(slaveData.get(j));
                newData.add(newRow);
                j++;
            }
        }
        return newData;
    }

}
