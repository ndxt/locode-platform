package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.network.HardWareUtils;
import lombok.Data;
import lombok.Setter;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.I18nAdaptorSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.net.InetAddress;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

@Data
public class DataOptContext {
    public static final String TRANSACTION_POLICY_COMMIT_PARTIAL = "commitPartial";
    public static final String TRANSACTION_POLICY_ROLLBACK_ON_ERROR = "rollbackOnError";
    private String runType;
    private Boolean exitWhenError;
    private String transactionErrorPolicy;
    private CallApiLog callApiLog;
    private String debugId;
    private IOptApiInfo optApiInfo;
    private Integer logLevel;
    private Integer breakStepNo;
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
        return objectMap.toJSONString();
    }

    public JSONObject toJSONObject(){
        return JSONObject.from(this.callStackData);
    }
}
