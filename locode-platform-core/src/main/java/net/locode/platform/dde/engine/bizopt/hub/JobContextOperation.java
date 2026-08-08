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

    /**
     * 读写当前作业运行上下文，是作业内部步骤与作业执行器之间的桥梁。
     * 仅在作业运行中（callApiForJob 注入了 {@code __job_run_id}）可用；普通 API 调用返回错误。
     *
     * <p>节点 callParams（均支持变量插值）：
     * <ul>
     *   <li>{@code action}（String，可选，默认 get）— get 读取；set 写入</li>
     *   <li>{@code key}（String，必填）— businessDate / runId 为只读（由作业执行器设定）；
     *   watermark / progress / variables.&lt;name&gt; 读写 JobRun.progress_json，set 持久化供断点续跑与下游读取</li>
     *   <li>{@code value}（String，仅 set 必填）— 写入值，按表达式求值后字符串化</li>
     * </ul>
     *
     * <p>输出数据集（节点 id）：get 写入读到的值（可能为 null，对应行数 0/1）；set 写入 {@code true}。
     *
     * @param bizModel 业务模型，用于变量插值与写入输出数据集
     * @param bizOptNode 当前算子节点，提供 callParams
     * @param dataOptContext 数据操作上下文，提供作业 runId、businessDate 与国际化消息
     * @return 成功返回行数（get 为 0/1、set 为 1）；参数错误或非作业上下文返回错误 ResponseData
     * @throws Exception 执行中抛出，由上层按 DDE 错误策略处理
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String action = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "action", "get");
        String key = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "key", null);

        if (!"get".equalsIgnoreCase(action) && !"set".equalsIgnoreCase(action)) {
            return invalid("jobContext action 只支持 get 或 set", dataOptContext);
        }
        if (StringUtils.isBlank(key)) {
            return invalid(messageSource.getMessage("error.701.field_is_blank",
                new String[]{"jobContext key"}, dataOptContext.getLocale()), dataOptContext);
        }
        key = key.trim();
        if (!isSupportedKey(key)) {
            return invalid("jobContext key 不受支持: " + key, dataOptContext);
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
            if (value == null) {
                return invalid("jobContext set 必须提供 value", dataOptContext);
            }
            if ("businessDate".equals(key) || "runId".equals(key)) {
                return invalid("jobContext key 只读: " + key, dataOptContext);
            }
            jobRunManager.updateProgressValue(runId, key, value);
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
                return null;
        }
    }

    private static boolean isSupportedKey(String key) {
        if ("businessDate".equals(key) || "runId".equals(key)
            || "watermark".equals(key) || "progress".equals(key)) {
            return true;
        }
        return key.startsWith(VARIABLES_PREFIX)
            && key.length() > VARIABLES_PREFIX.length()
            && key.substring(VARIABLES_PREFIX.length()).matches("[A-Za-z0-9_][A-Za-z0-9_.-]*");
    }

    private ResponseData invalid(String message, DataOptContext context) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, message);
    }
}
