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

    /**
     * 在平台主库为同租户目标 API 创建一条 PENDING JobRun 并立即返回，不调用 agent、不发起 HTTP、不等待执行；
     * 实际执行由 agent 的 JobRunPoller 异步消费。重复提交由 dedupeKey 原子去重，命中时返回已存在实例。
     *
     * <p>节点 callParams（均支持变量插值）：
     * <ul>
     *   <li>{@code optApiId}（String，必填）— 目标作业 API ID，必须可运行且在当前租户/应用边界内</li>
     *   <li>{@code businessDate}（Date，可选）— 业务日期 yyyy-MM-dd；省略时按目标 JobConfig 与共享时区解析并按日归一化</li>
     *   <li>{@code triggerType}（String，可选，默认 MANUAL）— 仅 MANUAL / UPSTREAM；UPSTREAM 必须存在当前作业 parentRunId</li>
     *   <li>{@code variables}（JSON 对象，可选）— 作为新实例 progress_json.variables 的初始值，最多 50 个键、8KiB；键名过滤敏感词，不放凭据</li>
     *   <li>{@code requestKey}（String，可选）— 显式幂等请求键，最长 128 字符；省略则按默认 dedupeKey 规则</li>
     * </ul>
     * parentRunId 自动取自当前作业上下文（{@link ConstantValue#JOB_RUN_ID_TAG}）。
     *
     * <p>输出数据集（节点 id）：{@code runId / optApiId / jobState / businessDate / triggerType / deduplicated}。
     *
     * @param bizModel 业务模型，用于变量插值与写入输出数据集
     * @param bizOptNode 当前算子节点，提供 callParams 与节点 id
     * @param dataOptContext 数据操作上下文，提供租户/应用边界与执行许可检查
     * @return 成功返回单行结果；参数或权限校验失败返回对应错误 ResponseData
     * @throws Exception 执行中抛出，由上层按 DDE 错误策略处理
     */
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
