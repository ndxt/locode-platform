package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;

import java.util.Date;
import java.util.List;

/**
 * DDE 作业编排公共规则层。
 *
 * <p>该服务只组合 core 已有的 API 定义、日期解析、安全边界和 JobRunManager；不负责
 * agent 执行，也不引入第二套作业状态机。JobController 和 hub 作业算子必须通过此服务
 * 共享提交、依赖、查询和控制规则。</p>
 */
public interface JobOrchestrationService {

    int MAX_DEPENDENCIES = 50;
    int MAX_PAGE_SIZE = 200;
    int DEFAULT_PAGE_SIZE = 20;
    int MAX_VARIABLES = 50;
    int MAX_VARIABLE_BYTES = 8 * 1024;
    int MAX_REQUEST_KEY_LENGTH = 128;
    int MAX_PROGRESS_BYTES = 8 * 1024;

    /** 校验 API 存在、可运行并符合当前租户/应用边界。 */
    OptApiInfo requireRunnableApi(String optApiId, String topUnit, String applicationId);

    /** 创建 PENDING；重复 dedupe 返回已有实例并标记 deduplicated。 */
    Submission submitPending(String optApiId, String topUnit, String applicationId,
                              String parentRunId, SubmitSpec spec);

    /** 按业务日期逐日创建 BACKFILL PENDING。 */
    int submitBackfill(String optApiId, String topUnit, String applicationId,
                       Date startDate, Date endDate);

    /** 查询上游最新运行状态；不声明或修改 DAG 配置。 */
    DependencyResult checkDependency(String topUnit, String applicationId,
                                     DependencySpec spec);

    /** 安全分页读取 JobRun；结果已按 includeProgress 规则裁剪。 */
    QueryResult queryRuns(String topUnit, String applicationId, QuerySpec spec, PageDesc pageDesc);

    /** 取消活动实例；终态是幂等 no-op。 */
    ControlResult cancel(String runId, String topUnit, String applicationId);

    /** 重跑终态实例，返回新 PENDING；活动实例拒绝。 */
    JobRun rerun(String runId, String topUnit, String applicationId);

    record SubmitSpec(Date businessDate, String triggerType, JSONObject variables, String requestKey) {
        public SubmitSpec {
            triggerType = triggerType == null || triggerType.isBlank() ? "MANUAL" : triggerType.trim();
        }
    }

    record Submission(JobRun run, boolean deduplicated) {
    }

    record DependencySpec(List<String> upstreamJobIds, Date businessDate, boolean requireAll,
                          boolean failOnUpstreamError) {
    }

    record DependencyItem(String optApiId, String latestRunId, String state, Date businessDate) {
    }

    record DependencyResult(String status, List<DependencyItem> upstreams) {
    }

    record QuerySpec(String runId, String optApiId, Date businessDate,
                     List<String> jobStates, List<String> triggerTypes, boolean includeProgress) {
    }

    record QueryResult(List<JobRun> runs, int count, boolean exactNotFound,
                       int pageNo, int pageSize, boolean hasMore) {
    }

    record ControlResult(JobRun run, boolean alreadyTerminal) {
    }
}
