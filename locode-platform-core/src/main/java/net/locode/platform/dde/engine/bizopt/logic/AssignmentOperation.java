package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.List;
import java.util.Map;

@Service("assignmentOperation")
public class AssignmentOperation implements BizOperation {

    @Autowired
    private MessageSource messageSource;

    /**
     * type: assignment
     * 赋值运算
     * assignType : "assign | append | merge | property | delete"
     * targetData : {
     *     "__type__": "leftValue",
     *     "value": "变量表达式.通常指向一个数据集"
     * },
     * property: "property 属性名，assignType 为 property 和 delete 时有效 ",
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * },
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 状态；
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {

        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        //赋值目标
        LeftRightPair<String, Object> targetData = OptNodeParamUtil.getLeftValue(bizOptNode, varTrans, "targetData");
        LeftRightPair<String, String> targetId =  ReflectionOpt.splitLabel(targetData.getLeft());
        if(".".equals(targetId.getLeft())){ // 不能直接对bizModel赋值
            return BizOptUtil.createResponseData(0,1, ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{targetId.getLeft()+"，"+targetId.getRight()}, dataOptContext.getLocale()));
        }
        //assignType 赋值类型， assign 直接赋值， property 对属性复制 ， append 追加元素, merge 合并属性
        String assignType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "assignType", "assign");
        if("delete".equals(assignType)){
            Object deleteData = targetData.getRight();
            String property = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "property", ".");
            if(".".equals(property)){
                if(".".equals(targetId.getRight())){
                    bizModel.removeDataSet(targetId.getLeft());
                    return BizOptUtil.createResponseSuccessData(1);
                }
                throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                        messageSource.getMessage("dde.614.property_not_configured_delete", new String[]{property}, dataOptContext.getLocale()));
            }
            if(deleteData!=null) {
                deleteProperty(deleteData, property);
                BizOptUtil.setTargetData(bizModel, targetId, deleteData);
            }
            return BizOptUtil.createResponseSuccessData(1);
        }
        //数据来源
        Object valueData = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if(valueData==null){ // 不能直接对bizModel赋值
            return BizOptUtil.createResponseData(0,1, ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{targetId.getLeft()+"，"+targetId.getRight()}, dataOptContext.getLocale()));
        }
        if("property".equals(assignType)) { // 对属性赋值
            Object tData = targetData.getRight();
            String property = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "property", ".");
            if(".".equals(property)){
                throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                        messageSource.getMessage("dde.614.property_not_configured_assign", new String[]{property}, dataOptContext.getLocale()));
            }
            int setResult = setProperty(tData, property);
            BizOptUtil.setTargetData(bizModel, targetId, tData);
            return BizOptUtil.createResponseSuccessData(setResult);
        } else if("append".equals(assignType)) { // 追加
            Object tData = targetData.getRight();
            List<Object> targetArr = unionTwoObject(tData, valueData);
            BizOptUtil.setTargetData(bizModel, targetId, targetArr);
            return BizOptUtil.createResponseSuccessData(targetArr.size());
        } else if("merge".equals(assignType)){ // 合并属性
            Object tObject = mergeTwoObject(targetData.getRight(), valueData, dataOptContext);
            BizOptUtil.setTargetData(bizModel, targetId, tObject);
            return BizOptUtil.createResponseSuccessData(1);
        } else { // 对目标对象赋值 assign || property == '.'
            BizOptUtil.setTargetData(bizModel, targetId, valueData);
            return BizOptUtil.createResponseSuccessData(1);
        }
        //return BizOptUtil.createResponseSuccessData(0);
    }

    private static void deleteProperty(Object data, String property){
        if(data instanceof Map){
            ((Map<?, ?>) data).remove(property);
        } else if(data instanceof Collection){
            for(Object obj : (Collection<?>) data){
                deleteProperty(obj, property);
            }
        }
    }

    private static int setProperty(Object data, String property){
        int count = 0;
        if(data instanceof Map){
            ((Map<?, ?>) data).remove(property);
            count ++;
        } else if(data instanceof Collection){
            for(Object obj : (Collection<?>) data){
                count += setProperty(obj, property);
            }
        }
        return count;
    }

    private static List<Object> unionTwoObject(Object targetArr, Object appendData){
        List<Object> tArr = CollectionsOpt.objectToList(targetArr);
        List<Object> aArr = CollectionsOpt.objectToList(appendData);
        if(tArr == null) return aArr;
        if(aArr == null) return tArr;
        tArr.addAll(aArr);
        return tArr;
        /*JSONArray resultArr = new JSONArray(tArr.size() + aArr.size());
        resultArr.addAll(tArr);
        resultArr.addAll(aArr);
        return resultArr;*/
    }

    private Object mergeTwoObject(Object targetD, Object appendD, DataOptContext dataOptContext){
        if(targetD instanceof JSONObject tObj ){
            if(appendD instanceof JSONObject aObj){
                tObj.putAll(aObj);
                return tObj;
            }
        }
        if(targetD instanceof JSONArray tArr){
            if(appendD instanceof JSONObject aObj){
                for(Object obj : tArr){
                    mergeTwoObject(obj, aObj, dataOptContext);
                }
                return tArr;
            }

            if(appendD instanceof JSONArray aArr){
                if(tArr.size() == aArr.size()){
                    for(int i=0; i<tArr.size(); i++){
                        mergeTwoObject(tArr.get(i), aArr.get(i), dataOptContext);
                    }
                }
                return tArr;
            }
        }
        throw new ObjectException(ObjectException.RUN_FUNC_NOT_CORRECT,
                messageSource.getMessage("dde.614.data_length_not_aligned", null, dataOptContext.getLocale()));
    }
}
