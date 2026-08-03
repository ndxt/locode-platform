package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.GeneralAlgorithm;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service("objectCompareOperation")
public class ObjectCompareOperation implements BizOperation {

    @Autowired
    private MessageSource messageSource;

    /**
     * type: compare
     * 数据对比，
     * 对象模式：对比两个数据的差异，一般用于写入日志，只能对比两个Map ｜ JSONObject 类型的数据
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * 集合模式：在 data/data2 为对象数组时使用：keyFields 为对齐主键字段数组（必填），可选
     * compareFields（默认比较非主键字段）、tolerance（数值容差，默认0）、maxDetails（明细上限，默认1000）。
     * 输出为普通对象：{"summary":{"oldCount":0,"newCount":0,"missingCount":0,"extraCount":0,"changedCount":0},
     * "missing":[],"extra":[],"changed":[]}；重复 key 或超过明细上限时失败。
     * data2:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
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
        //原始数据
        Object oldDataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        //新数据
        Object newDataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data2");
        int inputCount = DataSetOptUtil.fetchDataSize(oldDataSet) + DataSetOptUtil.fetchDataSize(newDataSet);
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.checkInputRows(inputCount);

        boolean collectionMode = DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(oldDataSet))
            || DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(newDataSet));
        if (collectionMode) {
            return compareCollections(bizModel, bizOptNode, dataOptContext, varTrans, oldDataSet, newDataSet);
        }

        if(oldDataSet==null || newDataSet==null || DataSetOptUtil.fetchDataSize(oldDataSet) != 1
                || DataSetOptUtil.fetchDataSize(newDataSet) !=1 ){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_POSTCONDITION_FAILED,
                    messageSource.getMessage("dde.705.bad_data_for_compare", null, dataOptContext.getLocale()));
        }
        Map<String,Object> oldObject = DataSetOptUtil.fetchFirstRow(oldDataSet);
        boolean oldIsEmpty = oldObject.isEmpty();
        Map<String,Object> newObject = DataSetOptUtil.fetchFirstRow(newDataSet);

        List<JSONObject> compareResult = new ArrayList<>();
        newObject.forEach((newKey, newValue)->{
            //新对象中的字段在旧对象中不存在
            if(oldIsEmpty) {
                JSONObject jsonObject = new JSONObject();
                jsonObject.put("fieldName",newKey);
                jsonObject.put("newValue",newValue);
                compareResult.add(jsonObject);
            } else {
                Object oldValue = oldObject.get(newKey);
                if(GeneralAlgorithm.compareTwoObject(oldValue, newValue)!=0){
                    JSONObject jsonObject = new JSONObject();
                    jsonObject.put("fieldName",newKey);
                    jsonObject.put("oldValue",oldValue);
                    jsonObject.put("newValue",newValue);
                    compareResult.add(jsonObject);
                }
            }
        });
        if(!oldIsEmpty) {
            oldObject.forEach((oldKey, oldValue) -> {
                if (!newObject.containsKey(oldKey)) {
                    JSONObject jsonObject = new JSONObject();
                    jsonObject.put("fieldName", oldKey);
                    jsonObject.put("oldValue", oldValue);
                    compareResult.add(jsonObject);
                }
            });
        }
        bizModel.putDataSet(bizOptNode.getId(), compareResult);
        return BizOptUtil.createResponseSuccessData(compareResult.size());
    }

    private ResponseData compareCollections(BizModel bizModel, OptNode bizOptNode,
                                             DataOptContext context, BizModelJSONTransform trans,
                                             Object oldDataSet, Object newDataSet) {
        if (oldDataSet == null || newDataSet == null
            || !DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(oldDataSet))
            || !DataSetOptUtil.DATA_SET_TYPE_TABLE.equals(DataSetOptUtil.getDataSetType(newDataSet))) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_POSTCONDITION_FAILED,
                "集合比较要求 data 和 data2 都是记录集合");
        }
        List<String> keyFields = OptNodeParamUtil.getStringListParam(bizOptNode, trans, "keyFields");
        if (keyFields == null || keyFields.isEmpty() || keyFields.stream().anyMatch(StringUtils::isBlank)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_POSTCONDITION_FAILED,
                "集合比较必须配置 keyFields");
        }
        List<String> compareFields = OptNodeParamUtil.getStringListParam(bizOptNode, trans, "compareFields");
        double tolerance = Math.max(0d, OptNodeParamUtil.getDoubleParam(bizOptNode, trans, "tolerance", 0d));
        int maxDetails = Math.max(0, OptNodeParamUtil.getIntParam(bizOptNode, trans, "maxDetails", 1000));
        List<Map<String, Object>> oldRows = DataSetOptUtil.objectToDataList(oldDataSet);
        List<Map<String, Object>> newRows = DataSetOptUtil.objectToDataList(newDataSet);
        Map<String, Map<String, Object>> oldByKey;
        Map<String, Map<String, Object>> newByKey;
        try {
            oldByKey = indexRows(oldRows, keyFields);
            newByKey = indexRows(newRows, keyFields);
        } catch (IllegalArgumentException duplicateKey) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_POSTCONDITION_FAILED,
                duplicateKey.getMessage());
        }
        Set<String> fields = new LinkedHashSet<>();
        if (compareFields != null) {
            fields.addAll(compareFields);
        }
        if (fields.isEmpty()) {
            for (Map<String, Object> row : oldRows) fields.addAll(row.keySet());
            for (Map<String, Object> row : newRows) fields.addAll(row.keySet());
            fields.removeAll(keyFields);
        }

        List<Map<String, Object>> missing = new ArrayList<>();
        List<Map<String, Object>> extra = new ArrayList<>();
        List<Map<String, Object>> changed = new ArrayList<>();
        long changedTotal = 0;
        boolean truncated = false;
        for (String key : oldByKey.keySet()) {
            if (!newByKey.containsKey(key)) {
                if (missing.size() < maxDetails) missing.add(keyDetail(oldByKey.get(key), keyFields));
                else truncated = true;
            }
        }
        for (String key : newByKey.keySet()) {
            if (!oldByKey.containsKey(key)) {
                if (extra.size() < maxDetails) extra.add(keyDetail(newByKey.get(key), keyFields));
                else truncated = true;
            }
        }
        for (String key : oldByKey.keySet()) {
            Map<String, Object> oldRow = oldByKey.get(key);
            Map<String, Object> newRow = newByKey.get(key);
            if (newRow == null) continue;
            for (String field : fields) {
                Object oldValue = oldRow.get(field);
                Object newValue = newRow.get(field);
                if (!equalsWithinTolerance(oldValue, newValue, tolerance)) {
                    changedTotal++;
                    if (changed.size() >= maxDetails) {
                        truncated = true;
                        break;
                    }
                    Map<String, Object> detail = new LinkedHashMap<>();
                    detail.put("key", keyDetail(oldRow, keyFields));
                    detail.put("fieldName", field);
                    detail.put("oldValue", oldValue);
                    detail.put("newValue", newValue);
                    changed.add(detail);
                }
            }
        }
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("oldCount", oldRows.size());
        summary.put("newCount", newRows.size());
        summary.put("missingCount", oldByKey.keySet().stream().filter(key -> !newByKey.containsKey(key)).count());
        summary.put("extraCount", newByKey.keySet().stream().filter(key -> !oldByKey.containsKey(key)).count());
        summary.put("changedCount", changedTotal);
        summary.put("truncated", truncated);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("summary", summary);
        result.put("missing", missing);
        result.put("extra", extra);
        result.put("changed", changed);
        context.recordCurrentTruncated(truncated);
        context.checkOutputForPublication(result, missing.size() + extra.size() + changed.size());
        bizModel.putDataSet(bizOptNode.getId(), result);
        return BizOptUtil.createResponseSuccessData(missing.size() + extra.size() + changed.size());
    }

    private static Map<String, Map<String, Object>> indexRows(List<Map<String, Object>> rows,
                                                               List<String> keyFields) {
        Map<String, Map<String, Object>> indexed = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            StringBuilder key = new StringBuilder();
            for (String field : keyFields) {
                Object value = row.get(field);
                key.append(value == null ? "<null>" : value.getClass().getName() + ":" + value).append('\u001f');
            }
            if (indexed.putIfAbsent(key.toString(), row) != null) {
                throw new IllegalArgumentException("集合比较 keyFields 存在重复键");
            }
        }
        return indexed;
    }

    private static Map<String, Object> keyDetail(Map<String, Object> row, List<String> keyFields) {
        Map<String, Object> detail = new LinkedHashMap<>();
        for (String field : keyFields) detail.put(field, row.get(field));
        return detail;
    }

    private static boolean equalsWithinTolerance(Object oldValue, Object newValue, double tolerance) {
        if (oldValue instanceof Number oldNumber && newValue instanceof Number newNumber) {
            return Math.abs(oldNumber.doubleValue() - newNumber.doubleValue()) <= tolerance;
        }
        return GeneralAlgorithm.compareTwoObject(oldValue, newValue) == 0;
    }
}
