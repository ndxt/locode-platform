package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.dde.dao.CallApiLogDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.service.CallApiLogManager;
import net.locode.platform.dde.utils.ConstantValue;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * @author zhf
 * @author codefan@sina.com
 */
@Service
public class CallApiLogManagerImpl implements CallApiLogManager {
    private static final Logger logger = LoggerFactory.getLogger(CallApiLogManagerImpl.class);
    private static final int MAX_LOG_COUNT_ONE_TIME = 30;
    private static final int MAX_WAIT_WRITE_LOG_COUNT = 1000;
    /** 按 runId 查询日志的单次返回上限；runId 被关联方复用时（工作流批次、作业重试）可能对应多条日志。 */
    private static final int MAX_LOG_COUNT_BY_RUN_ID = 50;
    private static CallApiLogDao backgroundTaskLogDao = null;
    private static final LinkedBlockingQueue<CallApiLog> waitingForWriteLogs = new LinkedBlockingQueue<>(MAX_WAIT_WRITE_LOG_COUNT);
    private static final ScheduledThreadPoolExecutor executor = new ScheduledThreadPoolExecutor(
            1,  // 只需要 1 个线程执行定时任务
            r -> {
                Thread t = new Thread(r, "CallApiLog-Writer");
                t.setDaemon(true);  // 设置为守护线程，不阻止 JVM 退出
                return t;
            }
    );

    /*
     * 异步写入API调用日志 - 使用批量写入优化性能
     * 参照 OperationLogCenter 的循环写入逻辑，确保队列中的日志尽量被处理完
     */
    static {
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        // 初始延迟 5 秒，之后每 5 秒执行一次
        executor.scheduleWithFixedDelay(() -> {
            if(backgroundTaskLogDao == null){
                return;
            }
            try {
                // 循环写入日志，直到队列为空或本批次不满
                int nCount;
                do {
                    nCount = 0;
                    // 1. 批量收集日志
                    List<CallApiLog> batch = new ArrayList<>(MAX_LOG_COUNT_ONE_TIME);
                    CallApiLog optLog;
                    while (nCount < MAX_LOG_COUNT_ONE_TIME && (optLog = waitingForWriteLogs.poll()) != null) {
                        batch.add(optLog);
                        nCount++;
                    }
                    if (nCount == 0) {
                        break;
                    }
                    // 2. 批量写入主日志
                    try {
                        backgroundTaskLogDao.saveLogs(batch);
                        logger.info("成功批量写入{}条API调用信息。", nCount);
                    } catch (Exception e) {
                        logger.error("批量写入日志失败，尝试逐条写入：{}", e.getMessage());
                    }
                    // 3. 批量写入详情日志
                    try {
                        backgroundTaskLogDao.saveLogDetails(batch);
                    } catch (Exception e) {
                        logger.error("批量写入日志详情失败，尝试逐条写入：{}", e.getMessage());
                    }
                } while (nCount >= MAX_LOG_COUNT_ONE_TIME); // 如果本批次满了，继续处理下一批
            } catch (Throwable e) {
                logger.error("写入API调用信息报错：{}", e.getMessage(), e);
            }
        }, 5, 5, TimeUnit.SECONDS);
    }

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private OptApiInfoDao  optApiInfoDao;

    protected CallApiLogDao callApiLogDao;

    public CallApiLogManagerImpl(@Autowired CallApiLogDao callApiLogDao) {
        this.callApiLogDao = callApiLogDao;
        CallApiLogManagerImpl.backgroundTaskLogDao = callApiLogDao;
    }

    @Override
    public CallApiLog getLogWithDetail(String logId) {
        return this.callApiLogDao.getLogWithDetail(logId);
    }

    @Override
    public List<CallApiLogDetail> listLogDetails(String logId){
        return this.callApiLogDao.listLogDetails(logId);
    }

    @Override
    public List<Map<String, Object>> listOptLogs(Map<String, Object> param, PageDesc pageDesc) {
        return this.callApiLogDao.listLogsByProperties(param, pageDesc);
    }

    @Override
    public List<Map<String, Object>> listLogByRunId(String runId) {
        if (StringUtils.isBlank(runId)) {
            return new ArrayList<>();
        }
        PageDesc pageDesc = new PageDesc(1, MAX_LOG_COUNT_BY_RUN_ID);
        List<Map<String, Object>> logs = this.callApiLogDao.listLogsByProperties(
                CollectionsOpt.createHashMap("runId", runId,
                        ESSearcher.SELF_ORDER_BY2, "runBeginTime desc"),
                pageDesc);
        return logs == null ? new ArrayList<>() : logs;
    }

    @Override
    public void saveApiLog(CallApiLog callApiLog, int logLevel){
        int detailLogsCount = callApiLog.getDetailLogs() == null ? 0 : callApiLog.getDetailLogs().size();
        if(logLevel == ConstantValue.LOGLEVEL_TYPE_ERROR && detailLogsCount == 0){
            return;
        }
        if(StringUtils.isBlank(callApiLog.getLogId())){
            callApiLog.setLogId(UuidOpt.getUuidAsString22());
        }
        if (!waitingForWriteLogs.offer(callApiLog)) {
            logger.warn("API调用日志写入队列已满，舍弃日志");
        }
    }

    @Override
    public void deleteApiLogById(String logId) {
        this.callApiLogDao.deleteLogById(logId);
    }

    @Override
    public JSONArray statApiCallSumByApi(String optApiId, Date startDate, Date endDate) {
        return callApiLogDao.statApiCallSum("optApi", optApiId, startDate, endDate);
    }

    @Override
    public JSONArray statApiCallSumByApplication(String applicationId, Date startDate, Date endDate) {
        return callApiLogDao.statApiCallSum("application", applicationId, startDate, endDate);
    }

    @Override
    public JSONArray statApiCallSumByTopUnit(String topUnit, Date startDate, Date endDate) {
        return callApiLogDao.statApiCallSum("topUnit", topUnit, startDate, endDate);
    }

    @Override
    public JSONObject statApiEfficiency(String taskId, Date startDate, Date endDate) {
        return callApiLogDao.statApiEfficiency(taskId, startDate, endDate);
    }

    @Override
    public JSONObject statApplicationInfo(String applicationId){
        JSONObject appInfo = new JSONObject();
        Date currentDate = DatetimeOpt.currentUtilDate();
        String today = DatetimeOpt.convertDateToString(currentDate);
        String yesterday = DatetimeOpt.convertDateToString(DatetimeOpt.addDays(currentDate,-1));
        String lastWeek = DatetimeOpt.convertDateToString(DatetimeOpt.addDays(currentDate,-7));
        int lastWeekCallSum = 0;
        int monthCallSum = 0;
        JSONArray jsonArray = callApiLogDao.statCallSumByOs(applicationId,
            DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate,-1)), currentDate);
        for(Object obj : jsonArray) {
            if(obj instanceof Map<?, ?> mapObj) {
                Map<String, Object> map = (Map<String, Object>) mapObj;
                String dateS = StringBaseOpt.castObjectToString(map.get("runBeginTime"));
                int callSum = NumberBaseOpt.castObjectToInteger(map.get("callSum"), 0);

                if (today.equals(dateS)){
                    appInfo.put("todaySum", callSum);
                } else if (yesterday.equals(dateS)){
                    appInfo.put("yesterdaySum", callSum);
                }
                if(lastWeek.compareTo(dateS) <= 0){
                    lastWeekCallSum += callSum;
                }
                monthCallSum += callSum;
            }
        }
        appInfo.put("weekSum", lastWeekCallSum);
        appInfo.put("monthSum", monthCallSum);
        appInfo.putAll(applicationInfoDao.statApplicationInfo(applicationId));
        return appInfo;
    }

    public void appendapiName(JSONArray jsonArr){
        if(jsonArr == null || jsonArr.isEmpty()) return;
        List<String> apiIds = new ArrayList<>(50);
        for(Object obj : jsonArr) {
            if(obj instanceof Map<?, ?> mapObj) {
                Map<String, Object> map = (Map<String, Object>) mapObj;
                String optApiId = StringBaseOpt.castObjectToString(map.get("optApiId"));
                if(StringUtils.isNotBlank(optApiId)) {
                    apiIds.add(optApiId);
                }
            }
        }
        if(apiIds.isEmpty()) return;
        Map<String, String> apiNameMap = optApiInfoDao.mapOptApiName(apiIds);
        for(Object obj : jsonArr) {
            if(obj instanceof Map<?, ?> mapObj) {
                Map<String, Object> map = (Map<String, Object>) mapObj;
                String optApiId = StringBaseOpt.castObjectToString(map.get("optApiId"));
                map.put("taskName", apiNameMap.get(optApiId));
            }
        }
    }

    @Override
    public JSONArray statTopActive(String applicationId, int topSize, Date startDate, Date endDate){
        JSONArray jsonArr = callApiLogDao.statTopTask(applicationId, "all", topSize,
            startDate, endDate);
        appendapiName(jsonArr);
        return jsonArr;
    }


    @Override
    public JSONArray statTopFailed(String applicationId, int topSize, Date startDate, Date endDate){
        JSONArray jsonArr = callApiLogDao.statTopTask(applicationId, "failed", topSize,
            startDate, endDate);
        appendapiName(jsonArr);
        return jsonArr;
    }

}

