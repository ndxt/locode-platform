package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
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

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class FilterDataOperation implements BizOperation {

    /**
     * type: filter
     * 数据过滤 ： 生成原数据集的子集
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     * filters: [
     *      { "filter": "条件过滤表达式",
     *        "description" : "过滤条件描述"
     *       }
     *    ]
     *}
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 过滤后符合条件的数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        List<String> formula = CollectionsOpt.mapCollectionToList(OptNodeParamUtil.getArrayParam(bizOptNode, varTrans,"filters"),
                (a) -> ((JSONObject) a).getString("filter"), true);
        int count = 0;
        if (formula != null && data != null) {
            Object destDs = filterDateSet(varTrans, data, formula);
            count = DataSetOptUtil.fetchDataSize(destDs);
            bizModel.putDataSet(bizOptNode.getId(), destDs);
        }
        return BizOptUtil.createResponseSuccessData(count);
    }
    public static Object filterDateSet(BizModelJSONTransform varTrans, Object argData, List<String> formulas) {
        List<Map<String, Object>> data = DataSetOptUtil.objectToDataList(argData);
        int rowCount = data.size();
        int rowIndex = 0;
        List<Map<String, Object>> newData = new ArrayList<>(rowCount+1);
        for (Map<String, Object> obj : data) {
            boolean canAdd = true;
            for (String formula : formulas) {
                if (!BooleanBaseOpt.castObjectToBoolean(
                        VariableFormula.calculate(formula,
                                new DataRowVariableTranslate(varTrans, obj, rowIndex, rowCount), DataSetOptUtil.extendFuncs), false)) {
                    canAdd = false;
                    break;
                }
            }
            rowIndex ++;
            if (canAdd) {
                newData.add(obj);
            }
        }
        return newData;
    }
}
