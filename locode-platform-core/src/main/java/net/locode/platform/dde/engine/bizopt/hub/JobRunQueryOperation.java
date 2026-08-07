package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.util.*;

/** type: jobRunQuery；只读查询平台 JobRun，不触发执行或修改状态。 */
@Service("jobRunQueryOperation")
public class JobRunQueryOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "job-run-query-v1";

    private final JobOrchestrationService jobOrchestrationService;

    public JobRunQueryOperation(JobOrchestrationService jobOrchestrationService) {
        this.jobOrchestrationService = jobOrchestrationService;
    }

    /**
     * 只读查询当前租户隔离的 JobRun 列表或单条详情，不触发执行、不修改状态。
     * jobState/triggerType 走白名单校验；pageSize 硬上限 200；progress 默认隐藏。
     *
     * <p>节点 callParams（均支持变量插值）：
     * <ul>
     *   <li>{@code runId}（String，可选）— 精确 JobRun ID，给出时仅返回该实例（须在租户/应用范围内）</li>
     *   <li>{@code optApiId}（String，可选）— 按作业 API ID 过滤</li>
     *   <li>{@code businessDate}（Date，可选）— 单日业务日期过滤</li>
     *   <li>{@code jobState}（CSV，可选）— PENDING/RUNNING/SUCCESS/FAILED/CANCELLED 白名单</li>
     *   <li>{@code triggerType}（CSV，可选）— CRON/MANUAL/UPSTREAM/BACKFILL/RETRY 白名单</li>
     *   <li>{@code pageNo}（int，可选，默认 1）— 页码从 1 开始</li>
     *   <li>{@code pageSize}（int，可选，默认 20，最大 200）— 每页行数</li>
     *   <li>{@code includeProgress}（boolean，可选，默认 false）— 是否携带 progress（开启后仍按 8KiB 截断）</li>
     * </ul>
     *
     * <p>输出数据集（节点 id）：{@code runs} 数组（JobRun 字段，includeProgress 时含 progress），
     * 以及 {@code count / pageNo / pageSize / hasMore}。
     *
     * @param bizModel 业务模型，用于变量插值与写入输出数据集
     * @param bizOptNode 当前算子节点，提供 callParams
     * @param dataOptContext 数据操作上下文，提供租户/应用与执行许可
     * @return 成功返回命中行数；指定 runId 不存在或无权访问返回 NOT_FOUND 错误
     * @throws Exception 执行中抛出，由上层按 DDE 错误策略处理
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode,
                               DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String topUnit = dataOptContext.fetchTopUnit();
        String applicationId = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.getOptApiInfo().getApplicationId();
        if (StringUtils.isBlank(topUnit)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                "jobRunQuery 缺少当前租户上下文");
        }
        Date businessDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "businessDate", null);
        List<String> states = split(OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "jobState"));
        List<String> triggers = split(OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "triggerType"));
        int pageNo = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "pageNo", 1);
        int pageSize = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "pageSize",
            JobOrchestrationService.DEFAULT_PAGE_SIZE);
        boolean includeProgress = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans,
            "includeProgress", false);
        try {
            PageDesc page = new PageDesc(pageNo, pageSize);
            JobOrchestrationService.QueryResult result = jobOrchestrationService.queryRuns(
                topUnit, applicationId,
                new JobOrchestrationService.QuerySpec(
                    OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "runId", null),
                    OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optApiId", null),
                    businessDate, states, triggers, includeProgress), page);
            if (result.exactNotFound()) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_NOT_FOUND,
                    "jobRunQuery 指定 runId 不存在或无权访问");
            }
            JSONObject output = new JSONObject(new LinkedHashMap<>());
            JSONArray runs = new JSONArray();
            for (JobRun run : result.runs()) {
                dataOptContext.checkExecutionAllowed();
                runs.add(toJson(run, includeProgress));
            }
            output.put("runs", runs);
            output.put("count", result.count());
            output.put("pageNo", result.pageNo());
            output.put("pageSize", result.pageSize());
            output.put("hasMore", result.hasMore());
            dataOptContext.checkOutputForPublication(output, runs.size());
            bizModel.putDataSet(bizOptNode.getId(), output);
            return BizOptUtil.createResponseSuccessData(runs.size());
        } catch (ObjectException e) {
            return ResponseData.makeErrorMessage(e.getExceptionCode(), safeMessage(e.getMessage()));
        } catch (RuntimeException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                "jobRunQuery 查询失败");
        }
    }

    private static JSONObject toJson(JobRun run, boolean includeProgress) {
        JSONObject result = new JSONObject(new LinkedHashMap<>());
        result.put("runId", run.getRunId());
        result.put("optApiId", run.getOptApiId());
        result.put("topUnit", run.getTopUnit());
        result.put("applicationId", run.getApplicationId());
        result.put("businessDate", run.getBusinessDate());
        result.put("jobState", run.getJobState());
        result.put("triggerType", run.getTriggerType());
        result.put("parentRunId", run.getParentRunId());
        result.put("retryAttempt", run.getRetryAttempt());
        result.put("nextRetryTime", run.getNextRetryTime());
        result.put("beginTime", run.getBeginTime());
        result.put("endTime", run.getEndTime());
        result.put("errorMessage", run.getErrorMessage());
        if (includeProgress && run.getProgressJson() != null) {
            result.put("progress", run.getProgressJson());
        }
        return result;
    }

    private static List<String> split(List<String> values) {
        if (values == null || values.isEmpty()) {
            return Collections.emptyList();
        }
        List<String> result = new ArrayList<>();
        for (String value : values) {
            if (StringUtils.isBlank(value)) {
                continue;
            }
            for (String item : value.split(",")) {
                String normalized = item.trim().toUpperCase(Locale.ROOT);
                if (StringUtils.isNotBlank(normalized) && !result.contains(normalized)) {
                    result.add(normalized);
                }
            }
        }
        return result;
    }

    private static String safeMessage(String message) {
        if (StringUtils.isBlank(message)) {
            return "jobRunQuery 参数或权限校验失败";
        }
        return message.length() > 512 ? message.substring(0, 512) : message;
    }
}
