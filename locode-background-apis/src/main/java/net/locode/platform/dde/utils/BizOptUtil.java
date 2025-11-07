package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;

import java.util.Date;

public abstract class BizOptUtil {
    public static CallApiLogDetail createLogDetail(OptNode bizOptNode, DataOptContext dataOptContext) {
        CallApiLogDetail detailLog = new CallApiLogDetail();
        String sOptType = bizOptNode.getType();
        String processName = bizOptNode.getName();
        String logType = sOptType + ":" + processName;
        detailLog.setRunBeginTime(new Date());
        detailLog.setOptNodeId(bizOptNode.getId());
        detailLog.setLogType(logType);
        detailLog.setStepNo(dataOptContext.getStepNo());
        detailLog.setRunEndTime(new Date());
        dataOptContext.getCallApiLog().addDetailLog(detailLog);
        return detailLog;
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
