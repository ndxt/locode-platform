package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import lombok.Getter;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.HashMap;
import java.util.Map;

/**
 * 业务模型类
 * 用于封装业务操作中的数据模型，包括模型数据、堆栈数据等
 *
 * @author codefan@sina.com
 */
public class BizModel implements  Serializable {
    @Serial
    private static final long serialVersionUID = 1L;
    /**
     * 模型的标识， 就是对应的主键
     * 或者模型的参数
     * 或者对应关系数据库查询的参数（数据源参数）
     * -- GETTER --
     *  获取堆栈数据
     */
    @Getter
    private Map<String, Object> stackData;

    /**
     * 模型数据
     */
    private Map<String, Object> bizData;

    /**
     * -- GETTER --
     *  获取操作结果
     */
    @Getter
    private final DataOptResult optResult;

    /**
     * 构造函数
     */
    public BizModel() {
        this.stackData = new HashMap<>(8);
        this.optResult = new DataOptResult();
    }

    /**
     * 获取顶层单位代码
     * @return 顶层单位代码
     */
    public String fetchTopUnit(){
        Object appObj = this.getStackData(ConstantValue.API_INFO_TAG);
        return StringBaseOpt.castObjectToString(
                ReflectionOpt.attainExpressionValue(appObj, "topUnit"));
    }

    public String fetchLocalLang(){
        Object appObj = this.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
        return StringBaseOpt.castObjectToString(
                ReflectionOpt.attainExpressionValue(appObj, SessionDataUtils.REQUEST_LOCAL_LANG),
                "zh_CN");
    }
    /**
     * 移除数据集
     * @param relationPath 关联路径
     */
    public void removeDataSet(String relationPath) {
        if (bizData != null){
            bizData.remove(relationPath);
        }
    }

    public void putDataSet(String relationPath, Object data) {
        if (this.bizData == null) {
            this.bizData = new HashMap<>(6);
        }
        assert !(data instanceof FileDataSet);
        this.bizData.put(relationPath, data);
    }

    /**
     * 转换为JSONObject对象
     * @return JSONObject JSON对象
     */
    public JSONObject toJsonObject() {
        return JSONObject.from(
                CollectionsOpt.unionTwoMap(this.bizData, this.stackData));
    }

    /**
     * 获取堆栈数据
     * @param key 键值
     * @return Object 对象数据
     */
    public Object getStackData(String key) {
        Object object=this.stackData.get(key);
        if(object==null){
            return new HashMap<>(0);
        }else{
            return object;
        }
    }

    /**
     * 获取当前用户详情 UserInfo
     * TODO 需要修复这个函数，返回值类型为UserInfo
     * @return Map 用户信息映射
     */
    public Object fetchCurrentUserDetail(){
        Object userObj = this.stackData.get(ConstantValue.SESSION_DATA_TAG);
        if(userObj instanceof UserInfo || userObj instanceof Map) {
            return userObj;
        }else{
            return null;
        }
    }

    /**
     * 设置堆栈数据
     * @param key 键值
     * @param value 值
     */
    public void setStackData(String key, Object value) {
        if(key == null || !key.startsWith(ConstantValue.DOUBLE_UNDERLINE)){
            throw new ObjectException("内部堆栈数据必须以'__'开头");
        }
        stackData.put(key, value);
    }

    // 调用栈 复制，避免覆盖，不过这个函数有瑕疵，不能做到深度复制
    /**
     * 转储堆栈数据
     * @return Map<String, Object> 堆栈数据映射
     */
    public Map<String, Object> dumpStackData() {
        return CollectionsOpt.cloneHashMap(stackData);
    }

    /**
     * 恢复堆栈数据
     * @param dumpData 转储的数据
     */
    public void restoreStackData(Map<String, Object> dumpData) {
        this.stackData = dumpData;
    }

    /**
     * 设置调用堆栈数据
     * @param callStack 调用堆栈
     */
    public void setCallStackData(Map<String, Object> callStack){
        if(callStack==null){
            return;
        }
        for(Map.Entry<String, Object> ent : callStack.entrySet()){
            if(ent.getKey().startsWith(ConstantValue.DOUBLE_UNDERLINE)){ // __ 内部堆栈数据
                this.stackData.put(ent.getKey(), ent.getValue());
            }
        }
    }

    /**
     * 获取业务数据
     * @return Map<String, Object> 业务数据映射
     */
    public Map<String, Object> getBizData() {
        return this.bizData;
    }

    /**
     * 清空业务数据
     */
    public void clearBizData(){
        if(this.bizData != null) {
            this.bizData.clear();
        }
    }

    @JSONField(deserialize = false, serialize = false)
    public Object getDataSet(String relationPath){
        if(StringUtils.isBlank(relationPath)){
            return null;
        }
        if(relationPath.startsWith(ConstantValue.DOUBLE_UNDERLINE)){
            if(ConstantValue.LAST_ERROR_TAG.equals(relationPath)){
                if(optResult.hasErrors()) {
                    return optResult.getLastError();
                } else {
                    return ResponseData.successResponse;
                }
            }

            if(ConstantValue.LAST_RETURN_TAG.equals(relationPath)){
                return optResult.getLastReturn();
            }

            return getStackData(relationPath);
        }

        if(this.bizData == null) {
            return null;
        }
        return this.bizData.get(relationPath);
    }
}
