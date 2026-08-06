package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.security.Md5Encoder;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.JobConfig;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptCancellationToken;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.CallApiLogManager;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.SensitiveDataRedactor;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.quartz.CronExpression;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Locale;
import java.util.Map;

@Service("runOptApi")
public class RunOptApiImpl implements RunOptApi {

    @Autowired
    private MessageSource messageSource;

    @Autowired
    @Qualifier("cacheRedisTemplate")
    private StringRedisTemplate cacheRedisTemplate;

    @Autowired
    private BizOptFlowExecutor bizOptFlow;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private CallApiLogManager callApiLogManager;

    @Autowired
    private JobRunManager jobRunManager;

    private static final Logger logger = LoggerFactory.getLogger(RunOptApiImpl.class);
    private DataOptResult innerRunApi(IOptApiInfo optApiInfo, DataOptContext optContext){
        //设置 调用的接口信息
        optContext.setStackData(ConstantValue.API_INFO_TAG, optApiInfo);
        CallApiLog callApiLog = buildLogInfo(optContext, optApiInfo);
        optContext.setCallApiLog(callApiLog);
        try {
            DataOptResult runResult = runOptModule(optApiInfo, optContext);
            //更新定时任务的API最后执行时间
            updateApiData(optApiInfo);//optContext.getRunType(),
            // nodeCount includes control/return nodes visited by the engine; outcomeCount
            // contains concrete operation outcomes. Keep API successPieces/errorPieces as
            // the existing one-run compatibility counters.
            callApiLog.setNodeCount(optContext.getNodeExecutionCount());
            callApiLog.setNodeOutcomeCount(optContext.getNodeOutcomeCount());
            callApiLog.setNodeSuccessPieces(optContext.getNodeSuccessPieces());
            callApiLog.setNodeErrorPieces(optContext.getNodeErrorPieces());
            callApiLog.setWarningPieces(optContext.getWarningPieces());
            callApiLog.setNodeSuccessCount(optContext.getNodeSuccessCount());
            callApiLog.setNodeErrorCount(optContext.getNodeErrorCount());
            callApiLog.setNodeWarningCount(optContext.getNodeWarningCount());
            callApiLog.setCancelled(optContext.getCancellationToken().isCancelled());
            callApiLog.setDeadlineExceeded(optContext.isDeadlineExceeded());
            callApiLog.setLimitExceeded(optContext.isLimitExceeded());
            if(runResult.hasErrors()){
                callApiLog.setOtherMessage(SensitiveDataRedactor.redactText(
                    runResult.makeErrorResponse().getMessage()));
                callApiLog.setErrorPieces(1); // runResult.errorCount()
            } else {
                if(callApiLog.getSuccessPieces()<1 && callApiLog.getErrorPieces() < 1) {
                    callApiLog.setSuccessPieces(1);
                }
                callApiLog.setOtherMessage("ok！");
            }
            callApiLog.setRunEndTime(DatetimeOpt.currentUtilDate());
            return runResult;
        } catch (Exception e) { // 未知异常，一般是泡不到这儿的
            callApiLog.setNodeCount(optContext.getNodeExecutionCount());
            callApiLog.setNodeErrorCount(optContext.getNodeExecutionCount() > 0 ? 1L : 0L);
            callApiLog.setCancelled(optContext.getCancellationToken().isCancelled());
            callApiLog.setDeadlineExceeded(optContext.isDeadlineExceeded());
            callApiLog.setLimitExceeded(optContext.isLimitExceeded());
            dealException(callApiLog, optContext, e);
            //创建一个错误的返回结果
            if(e instanceof ObjectException objectException){
                return DataOptResult.createExceptionResult(ResponseData.makeErrorMessageWithData(
                        objectException.getObjectData(), objectException.getExceptionCode(), objectException.getMessage()));
            }
            if (e instanceof TransactionOutcomeException transactionException) {
                return DataOptResult.createExceptionResult(ResponseData.makeErrorMessageWithData(
                        transactionException.getOutcome().toMap(), ResponseData.ERROR_PROCESS_FAILED,
                        transactionException.getMessage()));
            }
            return DataOptResult.createExceptionResult(ResponseData.makeErrorMessageWithData(
                    null, ResponseData.ERROR_OPERATION, ObjectException.extortExceptionOriginMessage(e)));
        } finally { // 写入日志
            //如果是 debug 并且是断点（debugId不为空）状态不写入日志
            if(Strings.CS.equals(optContext.getRunType(), ConstantValue.RUN_TYPE_NORMAL)
                    || StringUtils.isBlank(optContext.getDebugId())) {
                if (optApiInfo != null) {
                    if (ConstantValue.TASK_TYPE_TIMER.equals(optApiInfo.getTaskType())) {
                        callApiLog.setRunner(messageSource.getMessage("workflow.task.runner", null, LocaleContextHolder.getLocale()));
                    } else {
                        callApiLog.setRunner(optContext.getCurrentUserCode());
                    }
                }
                callApiLogManager.saveApiLog(callApiLog, optApiInfo.getLogLevel());
            }
        }
    }

    @Override
    public DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext) {
        if (notNeedBuf(optApiInfo)) {
            return innerRunApi(optApiInfo, optContext);
        }
        // dataOptContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, params);
        @SuppressWarnings("unchecked")
        Map<String, Object> bufferStack = (Map<String, Object>) optContext.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
        bufferStack.remove(ConstantValue.REQUEST_COOKIES_TAG);
        bufferStack.remove(ConstantValue.REQUEST_HEADERS_TAG);
        String key = makeBizModelBufId(optApiInfo, optContext.getCallStackData());
        DataOptResult optResult;
        Object bufData = fetchBizModelFromBuf(key);
        //第一次执行或者换成失效的时候执行
        if (bufData == null) {
            optResult = innerRunApi(optApiInfo, optContext);
            if (optResult.getResultType() == DataOptResult.RETURN_OPT_DATA) {
                setBizModelBuf(optResult.getResultObject(), optApiInfo, key);
            }
        } else {
            optResult = new DataOptResult();
            optResult.setResultObject(bufData);
        }
        return optResult;
    }

    @Override
    public DataOptResult directCallApi(String apiId, Map<String, Object> queryParams) {
        OptApiInfo apiInfo = optApiInfoDao.getObjectById(apiId);
        if(apiInfo==null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("dde.604.module_not_found", new Object[]{apiId}, LocaleContextHolder.getLocale()));
        }
        DataOptContext dataOptContext = new DataOptContext(Locale.SIMPLIFIED_CHINESE);
        //ApplicationInfo appInfo = applicationInfoDao.getObjectById(apiInfo.getApplicationId());
        //dataOptContext.setStackData(ConstantValue.APPLICATION_INFO_TAG, appInfo);
        dataOptContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, queryParams);
        return innerRunApi(apiInfo, dataOptContext);
    }

    @Override
    public void callApiFromAgent(String apiId) {
        OptApiInfo optApiInfo = optApiInfoDao.getObjectById(apiId);
        if (optApiInfo == null) {
            logger.error(messageSource.getMessage("dde.log.timer_task_not_found", new Object[]{apiId}, LocaleContextHolder.getLocale()));
            return;
        }
        if(!optApiInfo.canRunAsNormal()) {
            logger.error(messageSource.getMessage("dde.log.timer_task_disabled", new Object[]{optApiInfo.getOptName()}, LocaleContextHolder.getLocale()));
            return;
        }
        DataOptContext optContext = new DataOptContext(Locale.SIMPLIFIED_CHINESE);
        //ApplicationInfo appInfo = applicationInfoDao.getObjectById(apiInfo.getApplicationId());
        //dataOptContext.setStackData(ConstantValue.APPLICATION_INFO_TAG, appInfo);
        optContext.setOptApiInfo(optApiInfo);
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("taskAgent");
        userInfo.setUserName(messageSource.getMessage("workflow.task.runner", null, LocaleContextHolder.getLocale()));
        optContext.setStackData(ConstantValue.SESSION_DATA_TAG, userInfo);
        optContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, optApiInfo.getApiDefaultParams());
        innerRunApi(optApiInfo, optContext);
    }

    @Override
    public DataOptResult callApiForJob(String apiId, String jobRunId,
                                       DataOptCancellationToken cancellationToken, Map<String, Object> extraParams) {
        OptApiInfo optApiInfo = optApiInfoDao.getObjectById(apiId);
        if (optApiInfo == null) {
            logger.error(messageSource.getMessage("dde.log.timer_task_not_found",
                new Object[]{apiId}, LocaleContextHolder.getLocale()));
            return DataOptResult.createExceptionResult(ResponseData.makeErrorMessage(
                ResponseData.ERROR_PROCESS_FAILED, "api not found: " + apiId));
        }
        if (!optApiInfo.canRunAsNormal()) {
            logger.error(messageSource.getMessage("dde.log.timer_task_disabled",
                new Object[]{optApiInfo.getOptName()}, LocaleContextHolder.getLocale()));
            return DataOptResult.createExceptionResult(ResponseData.makeErrorMessage(
                ResponseData.ERROR_PROCESS_FAILED, "api disabled: " + optApiInfo.getOptName()));
        }
        DataOptContext optContext = new DataOptContext(Locale.SIMPLIFIED_CHINESE);
        optContext.setOptApiInfo(optApiInfo);
        // P0-2：runId 与 JobRun.runId 对齐，buildLogInfo 落库的 CallApiLog.runId 即 jobRunId，便于关联执行明细
        optContext.setRunId(jobRunId);
        // P0-5：绑定外部取消令牌（JobExecutor 注册；JobController.cancel 改 DB 后由扫描器触发取消）
        if (cancellationToken != null) {
            optContext.setCancellationToken(cancellationToken);
        }
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("taskAgent");
        userInfo.setUserName(messageSource.getMessage("workflow.task.runner", null, LocaleContextHolder.getLocale()));
        optContext.setStackData(ConstantValue.SESSION_DATA_TAG, userInfo);
        optContext.setStackData(ConstantValue.JOB_RUN_ID_TAG, jobRunId);
        // P0-5：按 JobConfig.timeoutSeconds 设置执行截止时间，引擎经 effectiveTimeoutMillis 下发到 JDBC/HTTP 真实超时
        JobConfig jobConfig = JobConfig.fromExtProps(optApiInfo.getExtProps());
        if (jobConfig.getTimeoutSeconds() > 0) {
            optContext.setDeadlineEpochMillis(System.currentTimeMillis() + jobConfig.getTimeoutSeconds() * 1000L);
        }
        // M0.6 注入 businessDate（从 JobRun 查），供 jobContext 算子读取
        JobRun jobRun = jobRunManager.getJobRun(jobRunId);
        if (jobRun != null && jobRun.getBusinessDate() != null) {
            optContext.setStackData(ConstantValue.JOB_BUSINESS_DATE_TAG, jobRun.getBusinessDate());
        }
        // M0.2 暂用 API 默认参数；extraParams（作业参数覆盖）留给后续阶段
        optContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, optApiInfo.getApiDefaultParams());
        return innerRunApi(optApiInfo, optContext);
    }

    private boolean notNeedBuf(IOptApiInfo optApiInfo) {
        return cacheRedisTemplate == null
                || ! ConstantValue.TASK_TYPE_GET.equals(optApiInfo.getTaskType())
                || optApiInfo.getBufferFreshPeriodType() == ConstantValue.MINUS_ONE
                || optApiInfo.getBufferFreshPeriod() <= 0;
    }

    private Object fetchBizModelFromBuf(String key) {
        String strObj = cacheRedisTemplate.opsForValue().get(key);
        return JSON.parse(strObj);
    }

    private String makeBizModelBufId(IOptApiInfo optApiInfo, Map<String, Object> paramsMap) {
        //String dateString = DatetimeOpt.convertTimestampToString(optApiInfo.getRecordDate());
        String params = JSON.toJSONString(paramsMap, JSONWriter.Feature.SortMapEntriesByKeys);
        String temp = "OptApi:" + optApiInfo.getOptApiId() +
                ":" + params;
        //.append(dateString);
        return Md5Encoder.encode(temp);
    }

    private void setBizModelBuf(Object returnData, IOptApiInfo optApiInfo, String key) {
        if (notNeedBuf(optApiInfo) || returnData == null) {
            return;
        }
        cacheRedisTemplate.opsForValue().set(key, JSON.toJSONString(returnData));
        int seconds = optApiInfo.getBufferFreshPeriod();
        int iPeriod = optApiInfo.getBufferFreshPeriodType();
        long totalSeconds;
        //按分
        if (iPeriod == ConstantValue.ONE) {
            totalSeconds = seconds * 60L;
        }
        //按时
        else if (iPeriod == ConstantValue.TWO) {
            totalSeconds = seconds * 3600L;
        }
        //按天
        else if (iPeriod == ConstantValue.THREE) {
            totalSeconds = seconds * 24 * 3600L;
        } else {
            return;
        }
        cacheRedisTemplate.expire(key, Duration.ofSeconds(totalSeconds));
    }


    private DataOptResult runOptModule(IOptApiInfo optApiInfo, DataOptContext dataOptContext) throws Exception {
        JSONObject bizOptJson = optApiInfo.getDataOptDescJson();
        if (bizOptJson.isEmpty()) {
            throw new ObjectException(messageSource.getMessage("dde.611.opt_steps_empty", null, LocaleContextHolder.getLocale()));
        }
        return bizOptFlow.run(optApiInfo, dataOptContext);
    }

    private void dealException(CallApiLog callApiLog, DataOptContext optContext, Exception e) {
        callApiLog.setOtherMessage(SensitiveDataRedactor.redactText(
            ObjectException.extortExceptionOriginMessage(e)));
        callApiLog.setRunEndTime(DatetimeOpt.currentUtilDate());
        callApiLog.setErrorPieces(1);
        CallApiLogDetail detailLog = new CallApiLogDetail();
        detailLog.setRunBeginTime(DatetimeOpt.currentUtilDate());
        detailLog.setOptNodeId("api");
        detailLog.setLogType("error");
        if(e instanceof TransactionOutcomeException transactionException){
            String outcomeJson = SensitiveDataRedactor.toSafeJson(
                transactionException.getOutcome().toMap(), optContext.getRedactionPolicy());
            callApiLog.setOtherMessage(SensitiveDataRedactor.redactText(transactionException.getMessage()));
            detailLog.setLogInfo(outcomeJson);
        } else if(e instanceof ObjectException objectException){
            JSONObject safeError = new JSONObject();
            safeError.put("code", objectException.getExceptionCode());
            safeError.put("message", SensitiveDataRedactor.redactText(objectException.getMessage()));
            safeError.put("data", objectException.getObjectData());
            detailLog.setLogInfo(SensitiveDataRedactor.toSafeJson(
                safeError, optContext.getRedactionPolicy()));
        } else {
            JSONObject safeError = new JSONObject();
            safeError.put("exception", e.getClass().getName());
            safeError.put("message", SensitiveDataRedactor.redactText(
                ObjectException.extortExceptionOriginMessage(e)));
            detailLog.setLogInfo(SensitiveDataRedactor.toSafeJson(
                safeError, optContext.getRedactionPolicy()));
        }
        detailLog.setErrorPieces(1);
        optContext.plusStepNo();
        detailLog.setStepNo(optContext.getStepNo());
        detailLog.setRunEndTime(DatetimeOpt.currentUtilDate());
        callApiLog.addDetailLog(detailLog);
    }

    private CallApiLog buildLogInfo(DataOptContext context, IOptApiInfo optApiInfo) {
        CallApiLog callApiLog = new CallApiLog();
        callApiLog.setRunBeginTime(DatetimeOpt.currentUtilDate());
        callApiLog.setLogId(UuidOpt.getUuidAsString22());
        callApiLog.setRunId(context.getRunId());
        if(ConstantValue.RUN_TYPE_DEBUG.equals(context.getRunType())) {
            // 运行的是草稿
            callApiLog.setApiType(0);
            // debug 状态将日志模式强制设置为 debug
            optApiInfo.setLogLevel(ConstantValue.LOGLEVEL_TYPE_DEBUG);
        } else {
            callApiLog.setApiType(1);
        }
        callApiLog.setModuleId(optApiInfo.getModuleId());
        callApiLog.setTopUnit(context.getOptApiInfo().getTopUnit());
        callApiLog.setRequestIp(context.getLoginIp());
        if(optApiInfo.getTaskType().equals(ConstantValue.TASK_TYPE_POST) ||
                optApiInfo.getTaskType().equals(ConstantValue.TASK_TYPE_PUT)){
            callApiLog.setRequestParams(SensitiveDataRedactor.toSafeJson(
                context.getStackData(ConstantValue.REQUEST_BODY_TAG), context.getRedactionPolicy()));
        }else {
            callApiLog.setRequestParams(SensitiveDataRedactor.toSafeJson(
                context.getStackData(ConstantValue.REQUEST_PARAMS_TAG), context.getRedactionPolicy()));
        }
        callApiLog.setApplicationId(optApiInfo.getApplicationId());
        callApiLog.setRunType(optApiInfo.getOptName());
        callApiLog.setOptApiId(optApiInfo.getOptApiId());
        return callApiLog;
    }

    /**
     * 定时任务记录 下次运行时间
     * @param optApiInfo 任务信息
     * @throws Exception Cron 表达式异常
     */
    private void updateApiData(IOptApiInfo optApiInfo) throws Exception {
        if (ConstantValue.TASK_TYPE_TIMER.equals(optApiInfo.getTaskType())
                && optApiInfo instanceof OptApiInfo && optApiInfo.canRunAsNormal()
                && StringUtils.isNotBlank(optApiInfo.getTaskCron())) {
            optApiInfo.setLastRunTime(DatetimeOpt.currentUtilDate());
            CronExpression cronExpression = new CronExpression(optApiInfo.getTaskCron());
            optApiInfo.setNextRunTime(cronExpression.getNextValidTimeAfter(optApiInfo.getLastRunTime()));
            optApiInfoDao.updateObject(new String[]{"lastRunTime","nextRunTime"}, (OptApiInfo) optApiInfo);
        }
    }
}
