package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.locks.LockSupport;

/**
 * type: jobDependency
 * 运行时 sensor：检查或有界等待上游 JobRun；DAG 声明仍由 OptApiInfo.extProps.job.upstreamDeps 维护。
 */
@Service("jobDependencyOperation")
public class JobDependencyOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "job-dependency-v1";
    private static final long DEFAULT_POLL_INTERVAL_MILLIS = 1000L;
    private static final long MIN_POLL_INTERVAL_MILLIS = 200L;
    private static final long MAX_POLL_INTERVAL_MILLIS = 10000L;
    private static final long MIN_TIMEOUT_SECONDS = 1L;
    private static final long MAX_TIMEOUT_SECONDS = 300L;

    private final JobOrchestrationService jobOrchestrationService;
    private final JobRunManager jobRunManager;

    public JobDependencyOperation(JobOrchestrationService jobOrchestrationService,
                                  JobRunManager jobRunManager) {
        this.jobOrchestrationService = jobOrchestrationService;
        this.jobRunManager = jobRunManager;
    }

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode,
                               DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        List<String> upstreamIds = parseIds(OptNodeParamUtil.getStringListParam(
            bizOptNode, varTrans, "upstreamJobIds"));
        if (upstreamIds.isEmpty()) {
            return invalid("jobDependency upstreamJobIds 不能为空");
        }
        String mode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "mode", "check");
        mode = mode == null ? "check" : mode.trim().toLowerCase(Locale.ROOT);
        if (!"check".equals(mode) && !"wait".equals(mode)) {
            return invalid("jobDependency mode 只支持 check 或 wait");
        }
        boolean requireAll = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "requireAll", true);
        boolean failOnError = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans,
            "failOnUpstreamError", true);
        Date businessDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "businessDate", null);
        if (businessDate == null) {
            Object stackDate = dataOptContext.getStackData(ConstantValue.JOB_BUSINESS_DATE_TAG);
            if (stackDate instanceof Date date) {
                businessDate = date;
            } else {
                String currentRunId = stackString(dataOptContext, ConstantValue.JOB_RUN_ID_TAG);
                if (currentRunId != null) {
                    JobRun current = jobRunManager.getJobRun(currentRunId);
                    businessDate = current == null ? null : current.getBusinessDate();
                }
            }
        }
        if (businessDate == null) {
            return invalid("jobDependency 需要 businessDate 或当前作业上下文");
        }
        long timeoutSeconds = OptNodeParamUtil.getLongParam(bizOptNode, varTrans,
            "timeoutSeconds", 0L);
        long pollInterval = OptNodeParamUtil.getLongParam(bizOptNode, varTrans,
            "pollIntervalMillis", DEFAULT_POLL_INTERVAL_MILLIS);
        if ("wait".equals(mode) && (timeoutSeconds < MIN_TIMEOUT_SECONDS || timeoutSeconds > MAX_TIMEOUT_SECONDS)) {
            return invalid("jobDependency wait 的 timeoutSeconds 必须在 1~300 秒之间");
        }
        if (pollInterval < MIN_POLL_INTERVAL_MILLIS || pollInterval > MAX_POLL_INTERVAL_MILLIS) {
            return invalid("jobDependency pollIntervalMillis 必须在 200~10000 毫秒之间");
        }
        String topUnit = dataOptContext.fetchTopUnit();
        String applicationId = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.getOptApiInfo().getApplicationId();
        if (StringUtils.isBlank(topUnit)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                "jobDependency 缺少当前租户上下文");
        }
        try {
            long deadline = "wait".equals(mode)
                ? effectiveDeadline(dataOptContext, timeoutSeconds * 1000L)
                : Long.MAX_VALUE;
            while (true) {
                dataOptContext.checkExecutionAllowed();
                JobOrchestrationService.DependencyResult result = jobOrchestrationService.checkDependency(
                    topUnit, applicationId,
                    new JobOrchestrationService.DependencySpec(upstreamIds, businessDate,
                        requireAll, failOnError));
                JSONObject output = toOutput(result);
                if (!"wait".equals(mode)) {
                    publish(bizModel, bizOptNode, dataOptContext, output, result.status());
                    if ("FAILED".equals(result.status()) && failOnError) {
                        return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                            "jobDependency 上游作业失败或已取消");
                    }
                    return BizOptUtil.createResponseSuccessData(result.upstreams().size());
                }
                if ("READY".equals(result.status())) {
                    publish(bizModel, bizOptNode, dataOptContext, output, result.status());
                    return BizOptUtil.createResponseSuccessData(result.upstreams().size());
                }
                if ("FAILED".equals(result.status()) || "NOT_FOUND".equals(result.status())) {
                    publish(bizModel, bizOptNode, dataOptContext, output, result.status());
                    return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                        "jobDependency wait 未满足：" + result.status());
                }
                long remaining = deadline - System.currentTimeMillis();
                if (remaining <= 0) {
                    JSONObject timeoutOutput = toOutput(new JobOrchestrationService.DependencyResult(
                        "TIMEOUT", result.upstreams()));
                    publish(bizModel, bizOptNode, dataOptContext, timeoutOutput, "TIMEOUT");
                    return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                        "jobDependency wait 超时");
                }
                parkWithCancellationChecks(dataOptContext, Math.min(pollInterval, remaining));
            }
        } catch (ObjectException e) {
            return ResponseData.makeErrorMessage(e.getExceptionCode(), safeMessage(e.getMessage()));
        } catch (RuntimeException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                "jobDependency 执行失败");
        }
    }

    private static long effectiveDeadline(DataOptContext context, long waitMillis) {
        long now = System.currentTimeMillis();
        long deadline = now + waitMillis;
        long remaining = context.remainingTimeMillis();
        if (remaining >= 0) {
            deadline = Math.min(deadline, now + remaining);
        }
        return deadline;
    }

    /** 将一次轮询等待切成短片段，避免取消令牌在长 pollInterval 内无法被观察。 */
    private static void parkWithCancellationChecks(DataOptContext context, long millis) {
        long remaining = Math.max(0L, millis);
        while (remaining > 0L) {
            context.checkExecutionAllowed();
            long slice = Math.min(50L, remaining);
            LockSupport.parkNanos(slice * 1_000_000L);
            remaining -= slice;
        }
    }

    private static JSONObject toOutput(JobOrchestrationService.DependencyResult result) {
        JSONObject output = new JSONObject(new LinkedHashMap<>());
        output.put("status", result.status());
        JSONArray upstreams = new JSONArray();
        for (JobOrchestrationService.DependencyItem item : result.upstreams()) {
            JSONObject row = new JSONObject(new LinkedHashMap<>());
            row.put("optApiId", item.optApiId());
            row.put("latestRunId", item.latestRunId());
            row.put("state", item.state());
            row.put("businessDate", item.businessDate());
            upstreams.add(row);
        }
        output.put("upstreams", upstreams);
        return output;
    }

    private static void publish(BizModel model, OptNode node, DataOptContext context,
                                JSONObject output, String status) {
        context.checkOutputForPublication(output, 1);
        model.putDataSet(node.getId(), output);
    }

    private static List<String> parseIds(List<String> values) {
        List<String> ids = new ArrayList<>();
        if (values == null) {
            return ids;
        }
        for (String value : values) {
            if (StringUtils.isBlank(value)) {
                continue;
            }
            for (String item : value.split(",")) {
                if (StringUtils.isNotBlank(item) && !ids.contains(item.trim())) {
                    ids.add(item.trim());
                }
            }
        }
        return ids;
    }

    private static String stackString(DataOptContext context, String key) {
        Object value = context.getStackData(key);
        return value == null || "null".equals(value.toString()) ? null : value.toString();
    }

    private static ResponseData invalid(String message) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, message);
    }

    private static String safeMessage(String message) {
        if (StringUtils.isBlank(message)) {
            return "jobDependency 参数或权限校验失败";
        }
        return message.length() > 512 ? message.substring(0, 512) : message;
    }
}
