package net.locode.platform.dde.engine;

import net.locode.platform.dde.model.DataOptCancellationToken;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;

import java.util.Map;

public interface RunOptApi {

    DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext);

    DataOptResult directCallApi(String apiId, Map<String, Object> queryParams);

    /**
     * 带执行关联 ID 的直接调用（R-A）：runId 非空时写入 CallApiLog.runId，
     * 供调用方（工作流 correlationId）与 DDE 执行明细互相检索；空则保持随机 runId。
     */
    DataOptResult directCallApi(String apiId, Map<String, Object> queryParams, String runId);

    /**
     * 以作业方式调用 API（数据中台作业执行器使用）：将作业运行实例ID注入 DDE 上下文（runId 与 __job_run_id），
     * 供流程内的 jobContext 算子读写作业状态；按 JobConfig.timeoutSeconds 设置执行截止时间；
     * 绑定外部取消令牌以支持作业取消。返回执行结果用于 JobRun 状态机联动。
     *
     * @param cancellationToken 取消令牌；非空时绑定到上下文，由引擎在各算子检查点响应
     */
    DataOptResult callApiForJob(String apiId, String jobRunId,
                                DataOptCancellationToken cancellationToken, Map<String, Object> extraParams);
}
