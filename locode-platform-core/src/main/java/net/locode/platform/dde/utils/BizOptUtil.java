package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.json.JSONOpt;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;

public abstract class BizOptUtil {
    public static CallApiLogDetail createLogDetail(OptNode bizOptNode, DataOptContext dataOptContext) {
        CallApiLogDetail detailLog = new CallApiLogDetail();
        String sOptType = bizOptNode.getType();
        String processName = bizOptNode.getName();
        String logType = sOptType + ":" + processName;
        detailLog.setRunBeginTime(DatetimeOpt.currentUtilDate());
        detailLog.setOptNodeId(bizOptNode.getId());
        detailLog.setLogType(logType);
        detailLog.setStepNo(dataOptContext.getStepNo());
        detailLog.setRunEndTime(detailLog.getRunBeginTime());
        if (dataOptContext.getCurrentDetailLog() == null) {
            dataOptContext.setCurrentDetailLog(detailLog);
        }
        if (dataOptContext.getCallApiLog() != null) {
            dataOptContext.getCallApiLog().addDetailLog(detailLog);
        }
        return detailLog;
    }

    public static void setTargetData(BizModel bizModel, LeftRightPair<String, String> targetId , Object data){
        if(".".equals(targetId.getRight())){
            bizModel.putDataSet(targetId.getLeft(), data);
        }else{
            Object destData = bizModel.getDataSet(targetId.getLeft());
            if(destData instanceof JSONObject jsonData){
                JSONOpt.setAttribute(jsonData, targetId.getRight(), data);
                bizModel.putDataSet(targetId.getLeft(), jsonData);
            }else{
                throw new ObjectException(ObjectException.RUN_FUNC_NOT_CORRECT,
                        I18nSupport.getMessage("dde.611.dataset_not_json", targetId.getLeft()));
            }
        }
    }

    public static ResponseData createResponseSuccessData(int success) {
        JSONObject map = new JSONObject();
        map.put("success", success);
        map.put("error", 0);
        return ResponseSingleData.makeResponseData(map);
    }

    public static ResponseData createResponseData(int success, int error, int errorCode, String message) {
        JSONObject map = new JSONObject();
        map.put("success", success);
        map.put("error", error);
        ResponseSingleData result = ResponseSingleData.makeResponseData(map);
        result.setCode(errorCode);
        result.setMessage(message);
        return result;
    }
}
