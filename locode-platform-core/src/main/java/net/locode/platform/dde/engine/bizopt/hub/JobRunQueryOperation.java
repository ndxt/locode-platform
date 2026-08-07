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

import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;

/** type: jobRunQuery；只读查询平台 JobRun，不触发执行或修改状态。 */
@Service("jobRunQueryOperation")
public class JobRunQueryOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "job-run-query-v1";

    private final JobOrchestrationService jobOrchestrationService;

    public JobRunQueryOperation(JobOrchestrationService jobOrchestrationService) {
        this.jobOrchestrationService = jobOrchestrationService;
    }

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
