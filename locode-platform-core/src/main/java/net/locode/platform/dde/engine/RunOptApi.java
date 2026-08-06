package net.locode.platform.dde.engine;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;

import java.util.Map;

public interface RunOptApi {

    DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext);

    DataOptResult directCallApi(String apiId, Map<String, Object> queryParams);

    void callApiFromAgent(String apiId);

    /**
     * 以作业方式调用 API（数据中台作业执行器使用）：将作业运行实例ID注入 DDE 上下文，
     * 供流程内的 jobContext 算子读写作业状态；返回执行结果用于 JobRun 状态机联动。
     */
    DataOptResult callApiForJob(String apiId, String jobRunId, Map<String, Object> extraParams);
}
