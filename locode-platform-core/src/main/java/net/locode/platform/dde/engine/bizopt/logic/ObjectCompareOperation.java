package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.GeneralAlgorithm;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service("objectCompareOperation")
public class ObjectCompareOperation implements BizOperation {

    @Autowired
    private MessageSource messageSource;

    /**
     * type: compare
     * 数据对比，对比两个数据的差异，一般用于写入日志，只能对比两个Map ｜ JSONObject 类型的数据
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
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
}
