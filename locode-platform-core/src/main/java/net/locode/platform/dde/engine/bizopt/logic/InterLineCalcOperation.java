package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataRowGroupVariableTranslate;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.collections4.ListUtils;

import java.util.*;

public class InterLineCalcOperation implements BizOperation {

    /**
     * type: interLine
     * 跨行计算，进行行间计算，
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * groupBy: [ "fieldName", "fieldName2", "fieldName3" ],
     * sortBy: [ "fieldName", "fieldName2", "fieldName3" ],
     * calcFields: [
     *   { "targetField": "fieldName",
     *     "expression" : "计算表达式"
     *    }
     * ]
     *}
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 统计结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Map<String, String> analyse = CollectionsOpt.mapCollectionToMap(OptNodeParamUtil.getArrayParam(bizOptNode, varTrans, "calcFields"),
                ( a) -> ((JSONObject) a).getString("targetField"),
                ( a)-> ((JSONObject) a).getString("expression"));

        if (analyse == null || analyse.isEmpty()) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.data_or_group_calc_config_error", dataOptContext.getLocale()));
        }
        List<String> groupBy = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "groupBy");
        List<String> sortBy = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "sortBy");
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if(data!=null) {
            Object destDs = analyseDataset(varTrans, data, groupBy, sortBy, analyse.entrySet());
            bizModel.putDataSet(bizOptNode.getId(), destDs);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    private static void analyseDatasetGroup(List<Map<String, Object>> newData, List<Map<String, Object>> data,
                                            int offset, int endPos,
                                            DataRowGroupVariableTranslate dvt,
                                            Collection<Map.Entry<String, String>> refDesc) {
        dvt.setOffset(offset);
        dvt.setLength(endPos - offset);
        for (int j = offset; j < endPos; j++) {
            Map<String, Object> newRow = new HashMap<>(data.get(j));
            dvt.setCurrentPos(j);
            for (Map.Entry<String, String> ref : refDesc) {
                newRow.put(ref.getKey(),
                        VariableFormula.calculate(ref.getValue(), dvt));
            }
            newData.add(newRow);
        }
    }
    /**
     * 分组计算 , 如果 List&gt;String&lt; groupByFields 为null 或者 空 就是统计所有的（仅返回一行）
     *
     * @param inData        输入数据集
     * @param groupByFields 分组字段
     * @param orderByFields 排序字段
     * @param refDesc       引用说明; 新字段名， 引用表达式
     * @return 返回数据集
     */
    public static Object analyseDataset(BizModelJSONTransform varTrans, Object inData,
                                         List<String> groupByFields,
                                         List<String> orderByFields,
                                         Collection<Map.Entry<String, String>> refDesc) {
        List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(inData);
        List<String> keyRows = ListUtils.union(groupByFields, orderByFields);
        //根据维度进行排序 行头、列头
        DataSetOptUtil.sortByFields(data, keyRows, DataSetOptUtil.SORT_NULL_AS_FIRST);
        Map<String, Object> preRow = null;
        int n = data.size();
        int prePos = 0;
        DataRowGroupVariableTranslate dvt = new DataRowGroupVariableTranslate(varTrans, data);
        List<Map<String, Object>> newData = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Map<String, Object> row = data.get(i);
            //主键不相等，开启新的一组
            if (DataSetOptUtil.compareTwoRow(preRow, row, groupByFields, DataSetOptUtil.SORT_NULL_AS_FIRST) != 0) {
                if (preRow != null) {
                    analyseDatasetGroup(newData, data, prePos, i, dvt, refDesc);
                }
                prePos = i;
            }
            preRow = row;
        }
        analyseDatasetGroup(newData, data, prePos, n, dvt, refDesc);
        return newData;
    }
}
