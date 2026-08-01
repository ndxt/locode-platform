package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import lombok.Getter;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.I18nAdaptorSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.apache.commons.lang3.StringUtils;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 业务模型类
 * 用于封装业务操作中的数据模型，包括模型数据、堆栈数据等
 *
 * @author codefan@sina.com
 */
public class BizModel {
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

    /** 当前节点的 copy-on-write 工作区；未开启时保持旧的 bizData Map 行为。 */
    private Map<String, Object> copyOnWriteData;
    private Set<String> copyOnWriteClonedKeys;
    private boolean copyOnWriteActive;

    /**
     * 构造函数
     */
    public BizModel() {
        this.stackData = new HashMap<>(8);
        this.optResult = new DataOptResult();
    }

    public Map<String, Object> getBizData() {
        return copyOnWriteActive ? copyOnWriteData : bizData;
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
                ReflectionOpt.attainExpressionValue(appObj, ConstValueRepo.REQUEST_LOCAL_LANG),
                "zh_CN");
    }
    /**
     * 移除数据集
     * @param relationPath 关联路径
     */
    public void removeDataSet(String relationPath) {
        if (copyOnWriteActive) {
            if (copyOnWriteData != null) {
                copyOnWriteData.remove(relationPath);
            }
            return;
        }
        if (bizData != null) {
            bizData.remove(relationPath);
        }
        optResult.removeDatasetDescriptor(relationPath);
    }

    public void putDataSet(String relationPath, Object data) {
        if (copyOnWriteActive) {
            if (copyOnWriteData == null) {
                copyOnWriteData = new LinkedHashMap<>();
            }
            copyOnWriteData.put(relationPath, data);
            copyOnWriteClonedKeys.add(relationPath);
            return;
        }
        if (this.bizData == null) {
            this.bizData = new HashMap<>(6);
        }
        assert !(data instanceof FileDataSet);
        this.bizData.put(relationPath, data);
    }

    /**
     * 获取堆栈数据
     * @param key 键值
     * @return Object 对象数据
     */
    public Object getStackData(String key) {
        Object object=this.stackData.get(key);
        return Objects.requireNonNullElseGet(object, () -> new HashMap<>(0));
    }

    /**
     * 设置堆栈数据
     * @param key 键值
     * @param value 值
     */
    public void putStackData(String key, Object value) {
        if(key == null || !key.startsWith(ConstantValue.DOUBLE_UNDERLINE)){
            throw new ObjectException(I18nAdaptorSupport.getMessage("adaptor.611.stack_data_prefix_required"));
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
     * 清空业务数据
     */
    public void clearBizData(){
        if (copyOnWriteActive) {
            if (copyOnWriteData != null) {
                copyOnWriteData.clear();
            }
            return;
        }
        if(this.bizData != null) {
            this.bizData.clear();
        }
        optResult.clearDatasetDescriptors();
    }

    public void beginCopyOnWrite() {
        // Clone all mutable dataset values up front. Operations are allowed to obtain
        // getBizData() directly, so lazy cloning alone would leave an escape hatch that
        // could mutate the published map before commit.
        copyOnWriteData = new LinkedHashMap<>();
        if (bizData != null) {
            for (Map.Entry<String, Object> entry : bizData.entrySet()) {
                copyOnWriteData.put(entry.getKey(), copyOnWriteValue(entry.getValue()));
            }
        }
        copyOnWriteClonedKeys = copyOnWriteData.keySet().isEmpty()
            ? new HashSet<>() : new HashSet<>(copyOnWriteData.keySet());
        copyOnWriteActive = true;
    }

    public void commitCopyOnWrite() {
        if (!copyOnWriteActive) {
            return;
        }
        bizData = copyOnWriteData;
        // A committed delete must not leave a descriptor for a dataset that no longer
        // exists. Descriptor publication remains side-channel and atomic with the data.
        for (String datasetId : new java.util.ArrayList<>(optResult.getDatasetDescriptors().keySet())) {
            if (bizData == null || !bizData.containsKey(datasetId)) {
                optResult.removeDatasetDescriptor(datasetId);
            }
        }
        copyOnWriteData = null;
        copyOnWriteClonedKeys = null;
        copyOnWriteActive = false;
    }

    public void rollbackCopyOnWrite() {
        copyOnWriteData = null;
        copyOnWriteClonedKeys = null;
        copyOnWriteActive = false;
    }

    public boolean isCopyOnWriteActive() {
        return copyOnWriteActive;
    }

    public void recordDatasetDescriptor(String datasetId, DatasetDescriptor descriptor) {
        if (copyOnWriteActive) {
            return;
        }
        optResult.recordDatasetDescriptor(datasetId, descriptor);
    }

    public DatasetDescriptor getDatasetDescriptor(String datasetId) {
        return optResult.getDatasetDescriptor(datasetId);
    }

    private Object getCopyOnWriteDataSet(String dataSetName) {
        if (copyOnWriteData == null || !copyOnWriteData.containsKey(dataSetName)) {
            return null;
        }
        if (!copyOnWriteClonedKeys.contains(dataSetName)) {
            copyOnWriteData.put(dataSetName, copyOnWriteValue(copyOnWriteData.get(dataSetName)));
            copyOnWriteClonedKeys.add(dataSetName);
        }
        return copyOnWriteData.get(dataSetName);
    }

    private static Object copyOnWriteValue(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof FileDataSet fileDataSet) {
            FileDataSet copy = new FileDataSet();
            copy.setData((Map<String, Object>) copyOnWriteValue(fileDataSet.getData()));
            return copy;
        }
        if (value instanceof JSONObject jsonObject) {
            JSONObject copy = new JSONObject();
            for (Map.Entry<String, Object> entry : jsonObject.entrySet()) {
                copy.put(entry.getKey(), copyOnWriteValue(entry.getValue()));
            }
            return copy;
        }
        if (value instanceof JSONArray jsonArray) {
            JSONArray copy = new JSONArray(jsonArray.size());
            for (Object item : jsonArray) {
                copy.add(copyOnWriteValue(item));
            }
            return copy;
        }
        if (value instanceof Map<?, ?> map) {
            Map<Object, Object> copy = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                copy.put(entry.getKey(), copyOnWriteValue(entry.getValue()));
            }
            return copy;
        }
        if (value instanceof List<?> list) {
            List<Object> copy = new java.util.ArrayList<>(list.size());
            for (Object item : list) {
                copy.add(copyOnWriteValue(item));
            }
            return copy;
        }
        if (value instanceof Set<?> set) {
            Set<Object> copy = new java.util.LinkedHashSet<>();
            for (Object item : set) {
                copy.add(copyOnWriteValue(item));
            }
            return copy;
        }
        if (value instanceof byte[] bytes) {
            return bytes.clone();
        }
        if (value instanceof char[] chars) {
            return chars.clone();
        }
        if (value.getClass().isArray()) {
            int length = java.lang.reflect.Array.getLength(value);
            Object copy = java.lang.reflect.Array.newInstance(value.getClass().getComponentType(), length);
            for (int i = 0; i < length; i++) {
                java.lang.reflect.Array.set(copy, i,
                    copyOnWriteValue(java.lang.reflect.Array.get(value, i)));
            }
            return copy;
        }
        return value;
    }

    @JSONField(deserialize = false, serialize = false)
    public Object getDataSet(String dataSetName){
        if(StringUtils.isBlank(dataSetName)){
            return null;
        }
        if(dataSetName.startsWith(ConstantValue.DOUBLE_UNDERLINE)){
            if(ConstantValue.LAST_ERROR_TAG.equals(dataSetName)){
                // __last_error：最近一次出错的响应；无错时返回 successResponse(code=RESULT_OK)。
                // 判断节点是否出错：响应 code 既不是 RESULT_OK 也不是 HTTP_OK 即为出错
                // （与 DataOptResult.setStepResponse 判错逻辑一致，二者均视为"无错"）。
                if(optResult.hasErrors()) {
                    return optResult.getLastError();
                } else {
                    return ResponseData.successResponse;
                }
            }

        if(ConstantValue.LAST_RETURN_TAG.equals(dataSetName)){
                return optResult.getLastReturn();
            }

            return getStackData(dataSetName);
        }

        if(this.bizData == null) {
            return copyOnWriteActive ? getCopyOnWriteDataSet(dataSetName) : null;
        }
        return copyOnWriteActive ? getCopyOnWriteDataSet(dataSetName) : this.bizData.get(dataSetName);
    }
}
