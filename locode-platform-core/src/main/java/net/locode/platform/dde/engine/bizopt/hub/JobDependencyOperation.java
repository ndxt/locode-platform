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

import java.util.*;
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

    /**
     * 运行时依赖 sensor：检查或有界等待同租户、同业务日期的上游 JobRun 就绪状态。
     * DAG 依赖声明仍由 {@code OptApiInfo.extProps.job.upstreamDeps} 维护，本算子只做运行时 check/wait，不重复声明。
     *
     * <p>节点 callParams（均支持变量插值）：
     * <ul>
     *   <li>{@code upstreamJobIds}（StringList/CSV，必填）— 上游 API ID，最多 50 个</li>
     *   <li>{@code businessDate}（Date，可选）— 业务日期；省略时取当前作业上下文的 businessDate</li>
     *   <li>{@code mode}（String，可选，默认 check）— check 只查一次；wait 在 timeoutSeconds 内有界轮询，期间每 pollIntervalMillis 检查取消令牌</li>
     *   <li>{@code requireAll}（boolean，可选，默认 true）— true 需全部上游 SUCCESS 才 READY；false 任一 SUCCESS 即 READY</li>
     *   <li>{@code failOnUpstreamError}（boolean，可选，默认 true）— 上游 FAILED/CANCELLED 是否直接报错</li>
     *   <li>{@code timeoutSeconds}（long，wait 时必填，1~300）— wait 超时上限，并与上下文剩余执行时间取小</li>
     *   <li>{@code pollIntervalMillis}（long，可选，默认 1000，200~10000）— wait 轮询间隔</li>
     * </ul>
     *
     * <p>输出数据集（节点 id）：{@code status}（READY/BLOCKED/FAILED/NOT_FOUND/TIMEOUT）与
     * {@code upstreams} 数组（每项 {@code optApiId / latestRunId / state / businessDate}）。
     *
     * <p>status 语义：READY 全部/任一就绪；BLOCKED 未就绪但可继续等待（含指定日期未运行但其它日期已运行）；
     * FAILED 上游失败/取消；NOT_FOUND 上游从未运行；TIMEOUT wait 超时。
     *
     * @param bizModel 业务模型，用于变量插值与写入输出数据集
     * @param bizOptNode 当前算子节点，提供 callParams
     * @param dataOptContext 数据操作上下文，提供租户/应用、作业运行态、执行许可与剩余时间
     * @return 成功返回上游数量；参数错误、上游失败（failOnUpstreamError）或 wait 超时返回错误 ResponseData
     * @throws Exception 执行中抛出，由上层按 DDE 错误策略处理
     */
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
