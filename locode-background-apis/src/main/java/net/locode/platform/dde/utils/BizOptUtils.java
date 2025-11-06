package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.CallApiLogDetail;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;

public abstract class BizOptUtils {
    public static CallApiLogDetail createLogDetail(JSONObject bizOptJson, DataOptContext dataOptContext) {
        CallApiLogDetail detailLog = new CallApiLogDetail();
        String sOptType = bizOptJson.getString("type");
        String processName = bizOptJson.getString("processName");
        if (StringUtils.isBlank(processName)) {
            processName = bizOptJson.getString("nodeName");
        }
        String logType = sOptType + ":" + processName;
        detailLog.setRunBeginTime(new Date());
        detailLog.setOptNodeId(bizOptJson.getString("id"));
        detailLog.setLogType(logType);
        detailLog.setStepNo(dataOptContext.getStepNo());
        detailLog.setRunEndTime(new Date());
        dataOptContext.getCallApiLog().addDetailLog(detailLog);
        return detailLog;
    }
}
