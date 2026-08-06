package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

/**
 * type: jobContext
 * 作业运行上下文读写（数据中台作业内部步骤与作业执行器交互的桥梁）。
 *
 * <p>action : "get | set，默认 get"<br>
 * key    : "businessDate | runId | watermark | progress | variables.&lt;name&gt;，必填"<br>
 * value  : "set 时的值（表达式），set 必填"</p>
 *
 * <p>get：businessDate/runId 从作业上下文(stackData)读；watermark/progress/variables 从 JobRun.progress_json 读。<br>
 * set：watermark/progress/variables 写入 JobRun.progress_json（持久，供断点续跑/下游读）。<br>
 * businessDate/runId 只读（由作业执行器设定）。</p>
 *
 * <p>仅在作业运行（callApiForJob 注入了 __job_run_id）时可用；普通 API 调用返回错误。</p>
 */
@Service("jobContextOperation")
public class JobContextOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "job-context-v1";
    private static final String VARIABLES_PREFIX = "variables.";

    private final JobRunManager jobRunManager;
    private final MessageSource messageSource;

    public JobContextOperation(JobRunManager jobRunManager, MessageSource messageSource) {
        this.jobRunManager = jobRunManager;
        this.messageSource = messageSource;
    }

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String action = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "action", "get");
        String key = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "key", null);

        if (StringUtils.isBlank(key)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"jobContext key"}, dataOptContext.getLocale()));
        }

        String runId = (String) dataOptContext.getStackData(ConstantValue.JOB_RUN_ID_TAG);
        if (StringUtils.isBlank(runId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                "jobContext 仅在作业运行中可用（当前非作业上下文）");
        }

        JSONObject progress = jobRunManager.getProgress(runId);
        if (progress == null) {
            progress = new JSONObject();
        }

        if ("set".equalsIgnoreCase(action)) {
            String value = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "value", null);
            writeValue(key, value, progress);
            jobRunManager.updateProgress(runId, progress);
            bizModel.putDataSet(bizOptNode.getId(), true);
            return BizOptUtil.createResponseSuccessData(1);
        }

        // 默认 get
        Object value = readValue(key, runId, dataOptContext, progress);
        dataOptContext.checkOutputForPublication(value, value == null ? 0 : 1);
        bizModel.putDataSet(bizOptNode.getId(), value);
        return BizOptUtil.createResponseSuccessData(value == null ? 0 : 1);
    }

    private Object readValue(String key, String runId, DataOptContext ctx, JSONObject progress) {
        switch (key) {
            case "businessDate":
                return ctx.getStackData(ConstantValue.JOB_BUSINESS_DATE_TAG);
            case "runId":
                return runId;
            case "watermark":
                return progress.get("watermark");
            case "progress":
                return progress.get("progress");
            default:
                if (key.startsWith(VARIABLES_PREFIX)) {
                    JSONObject vars = progress.getJSONObject("variables");
                    return vars == null ? null : vars.get(key.substring(VARIABLES_PREFIX.length()));
                }
                return progress.get(key);
        }
    }

    private void writeValue(String key, Object value, JSONObject progress) {
        switch (key) {
            case "businessDate":
            case "runId":
                // 只读，忽略
                return;
            case "watermark":
            case "progress":
                progress.put(key, value);
                return;
            default:
                if (key.startsWith(VARIABLES_PREFIX)) {
                    JSONObject vars = progress.getJSONObject("variables");
                    if (vars == null) {
                        vars = new JSONObject();
                        progress.put("variables", vars);
                    }
                    vars.put(key.substring(VARIABLES_PREFIX.length()), value);
                    return;
                }
                progress.put(key, value);
        }
    }
}
