package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.network.HardWareUtils;
import lombok.Data;
import lombok.Setter;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.SensitiveDataRedactor;
import net.locode.platform.framework.common.I18nAdaptorSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.net.InetAddress;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Data
public class DataOptContext {
    public static final String TRANSACTION_POLICY_COMMIT_PARTIAL = "commitPartial";
    public static final String TRANSACTION_POLICY_ROLLBACK_ON_ERROR = "rollbackOnError";
    public static final String STATUS_SUCCESS = "success";
    public static final String STATUS_BUSINESS_REJECTED = "business-rejected";
    public static final String STATUS_CONFIG_ERROR = "config-error";
    public static final String STATUS_RESOURCE_ERROR = "resource-error";
    public static final String STATUS_SYSTEM_ERROR = "system-error";
    public static final String STATUS_CANCELLED = "cancelled";
    public static final String STATUS_DEADLINE_EXCEEDED = "deadline-exceeded";
    public static final String STATUS_LIMIT_EXCEEDED = "limit-exceeded";
    private String runType;
    private Boolean exitWhenError;
    private String transactionErrorPolicy;
    private CallApiLog callApiLog;
    private String debugId;
    private IOptApiInfo optApiInfo;
    private Integer logLevel;
    private Integer breakStepNo;
    /** 当前运行关联 ID；模块调用可以通过 parentRunId 关联。 */
    private String runId;
    private String parentRunId;
    /** epoch millis；为空表示不设截止时间。 */
    private Long deadlineEpochMillis;
    private DataOptExecutionLimits executionLimits;
    private DataOptCancellationToken cancellationToken;
    private DataOptRedactionPolicy redactionPolicy;
    private long nodeExecutionCount;
    private long nodeOutcomeCount;
    private long nodeSuccessCount;
    private long nodeErrorCount;
    private long nodeWarningCount;
    private long nodeSuccessPieces;
    private long nodeErrorPieces;
    private long warningPieces;
    private int currentNodeRetryAttempts;
    private boolean limitExceeded;
    /** 当前 attempt 的轻量统计；节点结束后清理，不保留执行历史。 */
    @Setter(lombok.AccessLevel.NONE)
    private long currentInputCount;
    @Setter(lombok.AccessLevel.NONE)
    private boolean currentInputCountKnown;
    @Setter(lombok.AccessLevel.NONE)
    private boolean currentTruncated;
    @Setter(lombok.AccessLevel.NONE)
    private boolean currentTruncatedKnown;
    private String currentAlgorithmVersion;
    /** 只保存已检查输出的身份引用和 primitive 结果，不复制业务数据。 */
    @Setter(lombok.AccessLevel.NONE)
    private transient Object currentLimitCheckedOutput;
    @Setter(lombok.AccessLevel.NONE)
    private long currentLimitCheckedRows;
    @Setter(lombok.AccessLevel.NONE)
    private long currentLimitCheckedBytes;
    @Setter(lombok.AccessLevel.NONE)
    private boolean currentLimitCheckedBytesKnown;
    @Setter(lombok.AccessLevel.NONE)
    private int currentOutputSerializationCount;
    private transient CallApiLogDetail currentDetailLog;
    /**
     * 调用参数
     * RequestBody/File
     * Session
     */
    @Setter(lombok.AccessLevel.NONE)
    private Map<String, Object> callStackData;

    @Setter(lombok.AccessLevel.NONE)
    private Locale locale;

    public DataOptContext(Locale locale) {
        this.callStackData = new HashMap<>(8);
        this.locale = locale;
        breakStepNo = -1;
        debugId = null;
        runId = UUID.randomUUID().toString();
        executionLimits = DataOptExecutionLimits.defaults();
        cancellationToken = new DataOptCancellationToken();
        redactionPolicy = new DataOptRedactionPolicy();
        resetExecutionStatistics();
    }

    public String getLogId() {
        if (callApiLog ==null){
            return null;
        }
        return this.callApiLog.getLogId();
    }

    public Boolean getExitWhenError(){
        return exitWhenError == null || exitWhenError;
    }

    public void applyExecutionLimits(DataOptExecutionLimits limits) {
        executionLimits = limits == null ? DataOptExecutionLimits.defaults() : limits;
        if (executionLimits.getTimeoutMillis() >= 0 && deadlineEpochMillis == null) {
            deadlineEpochMillis = System.currentTimeMillis() + executionLimits.getTimeoutMillis();
        }
    }

    public boolean isDeadlineExceeded() {
        return deadlineEpochMillis != null && System.currentTimeMillis() >= deadlineEpochMillis;
    }

    /** 返回当前剩余毫秒；-1 表示没有 DDE deadline。 */
    public long remainingTimeMillis() {
        if (deadlineEpochMillis == null) {
            return DataOptExecutionLimits.UNLIMITED;
        }
        return Math.max(0L, deadlineEpochMillis - System.currentTimeMillis());
    }

    /**
     * 合并节点、资源 timeout 与 DDE deadline。负数表示该项未配置，0 表示已经到期。
     */
    public long effectiveTimeoutMillis(long... configuredTimeouts) {
        long effective = DataOptExecutionLimits.UNLIMITED;
        if (configuredTimeouts != null) {
            for (long configured : configuredTimeouts) {
                if (configured >= 0 && (effective < 0 || configured < effective)) {
                    effective = configured;
                }
            }
        }
        long remaining = remainingTimeMillis();
        if (remaining >= 0 && (effective < 0 || remaining < effective)) {
            effective = remaining;
        }
        return effective;
    }

    public void checkExecutionAllowed() {
        if (cancellationToken != null && cancellationToken.isCancelled()) {
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED,
                "DDE 执行已取消" + (cancellationToken.getReason() == null
                    ? "" : ": " + cancellationToken.getReason()));
        }
        if (isDeadlineExceeded()) {
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 执行已超过截止时间");
        }
    }

    public void checkNodeExecutionLimit(long executionCount) {
        if (executionLimits != null && executionLimits.exceeds(
            executionCount, executionLimits.getMaxNodeExecutions())) {
            limitExceeded = true;
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 节点执行次数超过限额");
        }
    }

    public void checkInputRows(long inputRows) {
        if (executionLimits != null && executionLimits.exceeds(
            inputRows, executionLimits.getMaxInputRows())) {
            limitExceeded = true;
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 节点输入行数超过限额");
        }
    }

    public void checkCandidateCount(long candidateCount) {
        if (executionLimits != null && executionLimits.exceeds(
            candidateCount, executionLimits.getMaxCandidates())) {
            limitExceeded = true;
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 候选数量超过限额");
        }
    }

    public void beginNodeAttempt() {
        currentInputCount = 0;
        currentInputCountKnown = false;
        currentTruncated = false;
        currentTruncatedKnown = false;
        currentAlgorithmVersion = null;
        currentLimitCheckedOutput = null;
        currentLimitCheckedRows = 0;
        currentLimitCheckedBytes = 0;
        currentLimitCheckedBytesKnown = false;
        currentOutputSerializationCount = 0;
        currentDetailLog = null;
    }

    public void clearCurrentNodeState() {
        currentInputCount = 0;
        currentInputCountKnown = false;
        currentTruncated = false;
        currentTruncatedKnown = false;
        currentAlgorithmVersion = null;
        currentLimitCheckedOutput = null;
        currentLimitCheckedRows = 0;
        currentLimitCheckedBytes = 0;
        currentLimitCheckedBytesKnown = false;
        currentOutputSerializationCount = 0;
        currentDetailLog = null;
    }

    public void recordCurrentInputCount(long inputCount) {
        currentInputCount = Math.max(0L, inputCount);
        currentInputCountKnown = true;
    }

    public void recordCurrentTruncated(boolean truncated) {
        currentTruncated = truncated;
        currentTruncatedKnown = true;
    }

    public void clearCurrentTruncatedKnowledge() {
        currentTruncated = false;
        currentTruncatedKnown = false;
    }

    public boolean hasMaxBytesLimit() {
        return executionLimits != null && executionLimits.getMaxBytes() >= 0;
    }

    public void rejectInPlaceMaxBytes(String nodeType) {
        if (hasMaxBytesLimit()) {
            throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                "DDE 原地节点 " + nodeType + " 不支持 maxBytes；请先生成独立输出再检查");
        }
    }

    public void checkOutputRows(long outputRows) {
        if (executionLimits != null && executionLimits.exceeds(
            outputRows, executionLimits.getMaxOutputRows())) {
            limitExceeded = true;
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 节点输出行数超过限额");
        }
    }

    /**
     * 发布前检查输出。同一对象在同一 attempt 中最多为 maxBytes 序列化一次；未启用时不序列化。
     */
    public void checkOutputForPublication(Object output, long outputRows) {
        if (output == null) {
            checkOutputRows(0);
            return;
        }
        if (currentLimitCheckedOutput == output) {
            return;
        }
        checkOutputRows(outputRows);
        long maxBytes = executionLimits == null
            ? DataOptExecutionLimits.UNLIMITED : executionLimits.getMaxBytes();
        long byteSize = 0;
        boolean byteSizeKnown = false;
        if (maxBytes >= 0) {
            byteSize = JSON.toJSONBytes(output).length;
            byteSizeKnown = true;
            currentOutputSerializationCount++;
            if (byteSize > maxBytes) {
                limitExceeded = true;
                throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 节点输出大小超过限额");
            }
        }
        currentLimitCheckedOutput = output;
        currentLimitCheckedRows = outputRows;
        currentLimitCheckedBytes = byteSize;
        currentLimitCheckedBytesKnown = byteSizeKnown;
    }

    public void checkOutputForPublication(Object output) {
        checkOutputForPublication(output, countRows(output));
    }

    /** 对文件/流结果使用已知的字节数，避免为限额再次序列化文件包装 Map。 */
    public void markOutputChecked(Object output, long outputRows, long outputBytes) {
        checkOutputRows(outputRows);
        long maxBytes = executionLimits == null
            ? DataOptExecutionLimits.UNLIMITED : executionLimits.getMaxBytes();
        if (maxBytes >= 0 && outputBytes > maxBytes) {
            limitExceeded = true;
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, "DDE 节点输出大小超过限额");
        }
        currentLimitCheckedOutput = output;
        currentLimitCheckedRows = outputRows;
        currentLimitCheckedBytes = Math.max(0L, outputBytes);
        currentLimitCheckedBytesKnown = maxBytes >= 0;
    }

    public static long countRows(Object value) {
        if (value == null) {
            return 0;
        }
        if (value instanceof java.util.Collection<?> collection) {
            return collection.size();
        }
        if (value.getClass().isArray()) {
            return java.lang.reflect.Array.getLength(value);
        }
        return 1;
    }

    public long nextNodeExecution() {
        nodeExecutionCount++;
        checkNodeExecutionLimit(nodeExecutionCount);
        return nodeExecutionCount;
    }

    public void resetExecutionStatistics() {
        nodeExecutionCount = 0;
        nodeOutcomeCount = 0;
        nodeSuccessCount = 0;
        nodeErrorCount = 0;
        nodeWarningCount = 0;
        nodeSuccessPieces = 0;
        nodeErrorPieces = 0;
        warningPieces = 0;
        currentNodeRetryAttempts = 0;
        limitExceeded = false;
        beginNodeAttempt();
    }

    public void recordNodeResult(boolean success, long successPieces,
                                 long errorPieces, long nodeWarningPieces) {
        nodeOutcomeCount++;
        if (success) {
            nodeSuccessCount++;
        } else {
            nodeErrorCount++;
        }
        if (nodeWarningPieces > 0) {
            nodeWarningCount++;
        }
        nodeSuccessPieces += Math.max(0, successPieces);
        nodeErrorPieces += Math.max(0, errorPieces);
        warningPieces += Math.max(0, nodeWarningPieces);
    }

    public String getTransactionErrorPolicy() {
        if (StringUtils.isBlank(transactionErrorPolicy)) {
            return TRANSACTION_POLICY_COMMIT_PARTIAL;
        }
        if (TRANSACTION_POLICY_ROLLBACK_ON_ERROR.equalsIgnoreCase(transactionErrorPolicy.trim())) {
            return TRANSACTION_POLICY_ROLLBACK_ON_ERROR;
        }
        if (TRANSACTION_POLICY_COMMIT_PARTIAL.equalsIgnoreCase(transactionErrorPolicy.trim())) {
            return TRANSACTION_POLICY_COMMIT_PARTIAL;
        }
        // 未知策略不能改变既有的“部分提交”兼容行为。
        return TRANSACTION_POLICY_COMMIT_PARTIAL;
    }

    public boolean isRollbackOnError() {
        return TRANSACTION_POLICY_ROLLBACK_ON_ERROR.equalsIgnoreCase(getTransactionErrorPolicy());
    }

    public String fetchTopUnit(){
        return optApiInfo == null ? null : optApiInfo.getTopUnit();
    }

    public int getStepNo() {
        if (callApiLog ==null){
            callApiLog = new CallApiLog();
        }
        return this.callApiLog.getStepNo();
    }
    public void plusStepNo() {
        if (callApiLog ==null){
            callApiLog = new CallApiLog();
        }
        this.callApiLog.plusStepNo();
    }

    //String runType = StringBaseOpt.castObjectToString(bizModel.getStackData(ConstantValue.RUN_TYPE_TAG));
    public String getRunType() {
        return ConstantValue.RUN_TYPE_DEBUG.equals(runType) ? runType : ConstantValue.RUN_TYPE_NORMAL;
    }

    public void setStackData(String key, Object value) {
        if (key == null || !key.startsWith(ConstantValue.DOUBLE_UNDERLINE)) {
            throw new ObjectException(I18nAdaptorSupport.getMessage("adaptor.611.stack_data_prefix_required"));
        }
        callStackData.put(key, value);
    }

    public Object getStackData(String key) {
        if (callStackData==null) {
            return null;
        }
        return callStackData.get(key);
    }

    public UserInfo getCurrentUser(){
        if(callStackData.get(ConstantValue.SESSION_DATA_TAG) instanceof UserInfo userInfo) {
            return userInfo;
        }else{
            return null;
        }
    }

    public LoginInfo getCurrentLoginInfo(){
        if(callStackData.get(ConstantValue.SESSION_LOGIN_INFO_TAG) instanceof LoginInfo loginInfo) {
            return loginInfo;
        }else{
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    public String getSessionId(){
        Map<String, String> headers = (Map<String, String>) getStackData(ConstantValue.REQUEST_HEADERS_TAG);
        if(headers != null) {
            String sid = headers.get(ConstValueRepo.SESSION_ID_TOKEN);
            if(StringUtils.isNotBlank(sid))
                return sid;
        }
        Map<String, Object> params = (Map<String, Object>) getStackData(ConstantValue.REQUEST_PARAMS_TAG);
        return StringBaseOpt.castObjectToString(params.get(ConstValueRepo.SecurityContextTokenName));
    }

    public String getLoginIp(){
        LoginInfo ud = getCurrentLoginInfo();
        if(ud!=null){
            return ud.getLoginIp();
        }
        InetAddress localHost = HardWareUtils.getLocalhost();
        if(localHost!=null)
            return localHost.getHostAddress();
        return "127.0.0.1";
    }

    public String getCurrentUserCode(){
        UserInfo currentUserDetails = getCurrentUser();
        if(currentUserDetails!=null){
            return currentUserDetails.getUserCode();
        }
        return null;
    }

    /**
     * 用于记录日志
     * @return callStackData 的部分内容
     */
    public String toDebugString(){
        //MODULE_CALL_TAG
        JSONObject objectMap = new JSONObject();
        Object modulaTag = callStackData.get(ConstantValue.MODULE_CALL_TAG);
        if(modulaTag != null){
            objectMap.put(ConstantValue.MODULE_CALL_TAG, modulaTag);
            return objectMap.toJSONString();
        }
        for(String key : callStackData.keySet()){
            if(Strings.CS.equalsAny(key, ConstantValue.REQUEST_PARAMS_TAG, ConstantValue.REQUEST_HEADERS_TAG,
                    ConstantValue.REQUEST_URL_PARAMS_TAG)){
                objectMap.put(key, callStackData.get(key));
            }
        }
        //避免文件上传作为数据记录到日志中
        if(!callStackData.containsKey(ConstantValue.REQUEST_FILE_TAG)){
            objectMap.put(ConstantValue.REQUEST_BODY_TAG, callStackData.get(ConstantValue.REQUEST_BODY_TAG));
        }
        UserInfo userDetails = this.getCurrentUser();
        if(userDetails != null ) {
            objectMap.put(ConstantValue.SESSION_DATA_TAG, userDetails.getUserName() +"(" +userDetails.getUserCode() +")");
           //objectMap.put("currentUnit", userDetails.getCurrentUnitCode());
        }
        return SensitiveDataRedactor.toSafeJson(objectMap, redactionPolicy);
    }

    public JSONObject toJSONObject(){
        return JSONObject.from(this.callStackData);
    }
}
