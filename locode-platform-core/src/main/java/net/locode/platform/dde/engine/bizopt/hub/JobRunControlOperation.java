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
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Locale;

/** type: jobRunControl；仅实现 cancel/rerun，明确拒绝 pause/resume。 */
@Service("jobRunControlOperation")
public class JobRunControlOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "job-run-control-v1";

    private final JobOrchestrationService jobOrchestrationService;

    public JobRunControlOperation(JobOrchestrationService jobOrchestrationService) {
        this.jobOrchestrationService = jobOrchestrationService;
    }

    /**
     * 对当前租户的 JobRun 执行可靠控制动作，只支持 cancel 与 rerun；pause/resume 明确不支持。
     *
     * <p>节点 callParams（均支持变量插值）：
     * <ul>
     *   <li>{@code action}（String，必填）— cancel 取消活动实例（PENDING/RUNNING），终态实例幂等返回 alreadyTerminal；
     *   rerun 对终态实例创建新 PENDING，活动实例存在时拒绝；传入 pause/resume 返回"当前版本不支持"</li>
     *   <li>{@code runId}（String，必填）— 目标 JobRun ID，须在当前租户/应用范围内</li>
     * </ul>
     *
     * <p>输出数据集（节点 id）：{@code action / alreadyTerminal / runId / optApiId / jobState / businessDate / triggerType}。
     *
     * @param bizModel 业务模型，用于变量插值与写入输出数据集
     * @param bizOptNode 当前算子节点，提供 callParams
     * @param dataOptContext 数据操作上下文，提供租户/应用边界
     * @return 成功返回单行结果；参数错误、跨租户、pause/resume 或控制竞态返回对应错误 ResponseData
     * @throws Exception 执行中抛出，由上层按 DDE 错误策略处理
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode,
                               DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String action = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "action", null);
        String runId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "runId", null);
        if (StringUtils.isBlank(action) || StringUtils.isBlank(runId)) {
            return invalid("jobRunControl 必须提供 action 和 runId");
        }
        action = action.trim().toLowerCase(Locale.ROOT);
        if (!"cancel".equals(action) && !"rerun".equals(action)) {
            if ("pause".equals(action) || "resume".equals(action)) {
                return ResponseData.makeErrorMessage(ObjectException.FUNCTION_NOT_SUPPORT,
                    "当前版本不支持 pause/resume");
            }
            return invalid("jobRunControl action 只支持 cancel 或 rerun");
        }
        String topUnit = dataOptContext.fetchTopUnit();
        String applicationId = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.getOptApiInfo().getApplicationId();
        if (StringUtils.isBlank(topUnit)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                "jobRunControl 缺少当前租户上下文");
        }
        try {
            JSONObject output = new JSONObject(new LinkedHashMap<>());
            if ("cancel".equals(action)) {
                JobOrchestrationService.ControlResult result = jobOrchestrationService.cancel(
                    runId.trim(), topUnit, applicationId);
                output.put("action", action);
                output.put("alreadyTerminal", result.alreadyTerminal());
                putRun(output, result.run());
            } else {
                JobRun run = jobOrchestrationService.rerun(runId.trim(), topUnit, applicationId);
                output.put("action", action);
                output.put("alreadyTerminal", false);
                putRun(output, run);
            }
            dataOptContext.checkOutputForPublication(output, 1);
            bizModel.putDataSet(bizOptNode.getId(), output);
            return BizOptUtil.createResponseSuccessData(1);
        } catch (ObjectException e) {
            return ResponseData.makeErrorMessage(e.getExceptionCode(), safeMessage(e.getMessage()));
        } catch (RuntimeException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                "jobRunControl 控制失败");
        }
    }

    private static void putRun(JSONObject output, JobRun run) {
        if (run == null) {
            return;
        }
        output.put("runId", run.getRunId());
        output.put("optApiId", run.getOptApiId());
        output.put("jobState", run.getJobState());
        output.put("businessDate", run.getBusinessDate());
        output.put("triggerType", run.getTriggerType());
    }

    private static ResponseData invalid(String message) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, message);
    }

    private static String safeMessage(String message) {
        if (StringUtils.isBlank(message)) {
            return "jobRunControl 参数或权限校验失败";
        }
        return message.length() > 512 ? message.substring(0, 512) : message;
    }
}
