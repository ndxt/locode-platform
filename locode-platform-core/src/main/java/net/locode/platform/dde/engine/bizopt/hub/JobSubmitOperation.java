package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.LinkedHashMap;

/**
 * type: jobSubmit
 * 在平台主库创建 PENDING JobRun 并立即返回；不调用 agent、HTTP 或等待目标作业执行。
 */
@Service("jobSubmitOperation")
public class JobSubmitOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "job-submit-v1";

    private final JobOrchestrationService jobOrchestrationService;

    public JobSubmitOperation(JobOrchestrationService jobOrchestrationService) {
        this.jobOrchestrationService = jobOrchestrationService;
    }

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode,
                               DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        dataOptContext.checkExecutionAllowed();
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optApiId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optApiId", null);
        if (StringUtils.isBlank(optApiId)) {
            return invalid("jobSubmit optApiId 不能为空");
        }
        String topUnit = dataOptContext.fetchTopUnit();
        String applicationId = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.getOptApiInfo().getApplicationId();
        if (StringUtils.isBlank(topUnit)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                "jobSubmit 缺少当前租户上下文");
        }
        Date businessDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "businessDate", null);
        String triggerType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,
            "triggerType", "MANUAL");
        JSONObject variables = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "variables");
        String requestKey = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "requestKey", null);
        String parentRunId = String.valueOf(dataOptContext.getStackData(ConstantValue.JOB_RUN_ID_TAG));
        if ("null".equals(parentRunId)) {
            parentRunId = null;
        }
        try {
            JobOrchestrationService.Submission submission = jobOrchestrationService.submitPending(
                optApiId.trim(), topUnit, applicationId, parentRunId,
                new JobOrchestrationService.SubmitSpec(businessDate, triggerType, variables, requestKey));
            JobRun run = submission.run();
            JSONObject result = new JSONObject(new LinkedHashMap<>());
            result.put("runId", run.getRunId());
            result.put("optApiId", run.getOptApiId());
            result.put("jobState", run.getJobState());
            result.put("businessDate", run.getBusinessDate());
            result.put("triggerType", run.getTriggerType());
            result.put("deduplicated", submission.deduplicated());
            dataOptContext.checkOutputForPublication(result, 1);
            bizModel.putDataSet(bizOptNode.getId(), result);
            return BizOptUtil.createResponseSuccessData(1);
        } catch (ObjectException e) {
            return ResponseData.makeErrorMessage(e.getExceptionCode(), safeMessage(e.getMessage()));
        } catch (RuntimeException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                "jobSubmit 提交失败");
        }
    }

    private static ResponseData invalid(String message) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, message);
    }

    private static String safeMessage(String message) {
        if (StringUtils.isBlank(message)) {
            return "jobSubmit 参数或权限校验失败";
        }
        return message.length() > 512 ? message.substring(0, 512) : message;
    }
}
