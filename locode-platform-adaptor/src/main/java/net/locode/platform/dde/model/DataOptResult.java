package net.locode.platform.dde.model;

import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.alibaba.fastjson2.annotation.JSONField;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.I18nAdaptorSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ToResponseData;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 数据操作结果类
 * 用于封装数据操作的结果信息，包括返回数据、错误信息等
 */
public class DataOptResult implements ToResponseData {

    public static final int RETURN_OPT_DATA = 0;
    public static final int RETURN_CODE_AND_MESSAGE = 1;
    public static final int RETURN_DATA_AS_RAW = 2;
    public static final int RETURN_FILE_STREAM = 3;

    /**
     * 返回结果类型
     * 数据集
     * 状态
     * 文件
     * 错误
     * -- GETTER --
     *  获取结果类型
     */
    @Getter
    private int resultType;

    private ResponseData lastResponse;
    private final List<LeftRightPair<String, ResponseData>> errorList;

    /**
     * 结果对象
     * */
    @Setter
    @Getter
    private Object resultObject;

    /** 运行期旁路元信息，不参与普通 ResponseData 序列化。 */
    @JSONField(serialize = false, deserialize = false)
    private final Map<String, DatasetDescriptor> datasetDescriptors = new LinkedHashMap<>();

    /** 同一节点循环执行时保留每次 outcome，避免覆盖现有 ResponseData 语义。 */
    @JSONField(serialize = false, deserialize = false)
    private final List<NodeOutcome> nodeOutcomes = new ArrayList<>();

    /**
     * 默认构造函数
     */
    public DataOptResult(){
        resultType = RETURN_OPT_DATA;
        errorList = new ArrayList<>(16);
    }

    /**
     * 设置步骤响应
     * @param sKey 键值
     * @param objValue 响应数据对象
     */
    public void setStepResponse(String sKey, ResponseData objValue) {
        lastResponse = objValue;
        if(ResponseData.RESULT_OK != objValue.getCode() && objValue.getCode() != ResponseData.HTTP_OK) {
            errorList.add(new LeftRightPair<>(sKey, objValue));
        }
    }

    /**
     * 获取最后一个错误
     * @return ResponseData 响应数据对象
     */
    public ResponseData getLastError() {
        int errorCount = errorList.size();
        if(errorCount>0){
            return errorList.get(errorCount-1).getRight();
        }
        return null;
    }

    /**
     * 获取最后一个返回结果
     * @return ResponseData 响应数据对象
     */
    public ResponseData getLastReturn() {
        return lastResponse;
    }

    /**
     * 设置结果类型
     * @param resultType 结果类型
     */
    public void setResultType(int resultType) {
        if(RETURN_FILE_STREAM==resultType){
            throw new ObjectException(I18nAdaptorSupport.getMessage("adaptor.611.cannot_set_file_type_directly"));
        }
        this.resultType = resultType;
    }

    /**
     * 设置结果文件
     * @param fileInfo 文件信息映射
     */
    public void setResultFile(Map<String, Object> fileInfo) {
        this.resultType = RETURN_FILE_STREAM;
        this.resultObject =  fileInfo;
    }

    /**
     * 获取返回文件大小
     * @return int 文件大小
     */
    public int getReturnFileSize() {
        if(this.resultType != RETURN_FILE_STREAM){
            return -1;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> fileInfo = (Map<String, Object>) this.resultObject;
        return NumberBaseOpt.castObjectToInteger(fileInfo.get(ConstantValue.FILE_SIZE));
    }

    /**
     * 获取返回文件名
     * @return String 文件名
     */
    public String getReturnFilename() {
        if(this.resultType != RETURN_FILE_STREAM){
            return null;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> fileInfo = (Map<String, Object> )this.resultObject;
        return StringBaseOpt.castObjectToString(fileInfo.get(ConstantValue.FILE_NAME));
    }

    /**
     * 获取返回文件流
     * @return InputStream 文件输入流
     */
    public InputStream getReturnFileStream() {
        if(this.resultType != RETURN_FILE_STREAM){
            return null;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> fileInfo = (Map<String, Object> )this.resultObject;
        Object data = fileInfo.get(ConstantValue.FILE_CONTENT);
        return FileIOOpt.castObjectToInputStream(data);
    }

    /**
     * 是否有错误
     * @return boolean 是否有错误
     */
    public boolean hasErrors(){
        return !errorList.isEmpty();
    }

    /**
     * 获取错误数量
     * @return int 错误数量
     */
    public int errorCount(){
        return errorList.size();
    }

    public void recordDatasetDescriptor(String datasetId, DatasetDescriptor descriptor) {
        if (datasetId == null || descriptor == null) {
            return;
        }
        DatasetDescriptor stored = descriptor.copy();
        stored.setDatasetId(datasetId);
        DatasetDescriptor previous = datasetDescriptors.get(datasetId);
        stored.setRevision(previous == null ? 1 : previous.getRevision() + 1);
        datasetDescriptors.put(datasetId, stored);
    }

    public DatasetDescriptor getDatasetDescriptor(String datasetId) {
        DatasetDescriptor descriptor = datasetDescriptors.get(datasetId);
        return descriptor == null ? null : descriptor.copy();
    }

    public Map<String, DatasetDescriptor> getDatasetDescriptors() {
        Map<String, DatasetDescriptor> copy = new LinkedHashMap<>();
        for (Map.Entry<String, DatasetDescriptor> entry : datasetDescriptors.entrySet()) {
            copy.put(entry.getKey(), entry.getValue().copy());
        }
        return Collections.unmodifiableMap(copy);
    }

    public void removeDatasetDescriptor(String datasetId) {
        if (datasetId != null) {
            datasetDescriptors.remove(datasetId);
        }
    }

    public void clearDatasetDescriptors() {
        datasetDescriptors.clear();
    }

    public void recordNodeOutcome(NodeOutcome outcome) {
        if (outcome != null) {
            nodeOutcomes.add(outcome);
        }
    }

    public List<NodeOutcome> getNodeOutcomes() {
        return Collections.unmodifiableList(new ArrayList<>(nodeOutcomes));
    }

    public NodeOutcome getLastNodeOutcome() {
        return nodeOutcomes.isEmpty() ? null : nodeOutcomes.get(nodeOutcomes.size() - 1);
    }

    public long getNodeExecutionCount() {
        return nodeOutcomes.size();
    }

    public long getNodeSuccessCount() {
        return nodeOutcomes.stream()
            .map(NodeOutcome::getMetrics)
            .filter(java.util.Objects::nonNull)
            .mapToLong(NodeExecutionMetrics::getSuccessCount)
            .sum();
    }

    /** Number of node executions whose response status was successful. */
    public long getSuccessfulNodeCount() {
        return nodeOutcomes.stream()
            .filter(outcome -> NodeOutcome.STATUS_SUCCESS.equals(outcome.getStatusClass()))
            .count();
    }

    /** Number of node executions that ended in a non-success status. */
    public long getFailedNodeCount() {
        return nodeOutcomes.stream()
            .filter(outcome -> !NodeOutcome.STATUS_SUCCESS.equals(outcome.getStatusClass()))
            .count();
    }

    public long getNodeErrorCount() {
        return nodeOutcomes.stream()
            .map(NodeOutcome::getMetrics)
            .filter(java.util.Objects::nonNull)
            .mapToLong(NodeExecutionMetrics::getErrorCount)
            .sum();
    }

    public long getNodeWarningCount() {
        return nodeOutcomes.stream()
            .map(NodeOutcome::getMetrics)
            .filter(java.util.Objects::nonNull)
            .mapToLong(NodeExecutionMetrics::getWarningCount)
            .sum();
    }

    public long getWarningNodeCount() {
        return nodeOutcomes.stream()
            .map(NodeOutcome::getMetrics)
            .filter(java.util.Objects::nonNull)
            .filter(metrics -> metrics.getWarningCount() > 0)
            .count();
    }

    /**
     * 创建错误响应
     * @return ResponseData 响应数据对象
     */
    public ResponseData makeErrorResponse(){
        int errorCount = errorList.size();
        if(errorCount==1){
            return errorList.get(0).getRight();
        }
        int errorCode = errorList.get(errorCount-1).getRight().getCode();
        if(errorCode == 0){
            errorCode = ResponseData.ERROR_OPERATION;
        }

        StringBuilder errorMsg = new StringBuilder(200);
        for(LeftRightPair<String, ResponseData> pair : errorList){
            //if(ResponseData.RESULT_OK != pair.getRight().getCode()) {
                errorMsg.append(pair.getLeft()).append(":").append(pair.getRight().getMessage());
            //}
        }
        return ResponseData.makeErrorMessageWithData(errorList,
            errorCode,
            errorMsg.toString()
        );
    }

    /**
     * 获取结果数据
     * @return Object 结果数据对象
     */
    public Object getResultData() {
        if(resultObject == null && hasErrors()){
            return makeErrorResponse();
        }
        if(resultType == RETURN_CODE_AND_MESSAGE) {
            if(resultObject instanceof ResponseData) {
                return resultObject;
            }
            return ResponseData.makeResponseData(resultObject);
        }
        return resultObject;
    }

    @Override
    public ResponseData toResponseData() {
        Object obj = getResultData();
        if(obj instanceof ResponseData responseData) {
            return responseData;
        } else {
            return ResponseData.makeResponseData(obj);
        }
    }

    /**
     * 创建异常结果
     * @param objValue 响应数据对象
     * @return DataOptResult 数据操作结果对象
     */
    public static DataOptResult createExceptionResult(ResponseData objValue){
        DataOptResult result = new DataOptResult();
        result.resultType = DataOptResult.RETURN_CODE_AND_MESSAGE;
        result.setStepResponse("exception", objValue);
        return result;
    }
}
