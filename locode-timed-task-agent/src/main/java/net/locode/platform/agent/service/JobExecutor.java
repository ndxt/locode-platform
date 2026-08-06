package net.locode.platform.agent.service;

import jakarta.annotation.PostConstruct;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.engine.JobTriggerType;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * 数据中台作业执行器：把"一次 DDE API 调用"封装为"一个作业实例"异步执行，
 * 并联动 JobRun 状态机（PENDING → RUNNING → SUCCESS/FAILED）。
 *
 * <p>提交后立即返回 runId，不阻塞调用方；执行在线程池中异步进行。
 * 同一 optApiId 已有 PENDING/RUNNING 实例时跳过（并发控制）。</p>
 *
 * <p>重试（M0.3）、依赖触发下游（M0.4）、失败告警（M0.5）在 {@link #executeRun} 扩展。</p>
 */
@Service
public class JobExecutor {

    private static final Logger logger = LoggerFactory.getLogger(JobExecutor.class);

    @Autowired
    private RunOptApi runOptApi;

    @Autowired
    private JobRunManager jobRunManager;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private AgentConfig agentConfig;

    private ThreadPoolExecutor executorService;

    @PostConstruct
    void init() {
        int core = Math.max(1, agentConfig.getJobCorePoolSize());
        int max = Math.max(core, agentConfig.getJobMaxPoolSize());
        int queue = Math.max(16, agentConfig.getJobQueueCapacity());
        executorService = new ThreadPoolExecutor(core, max, 60L, TimeUnit.SECONDS,
            new LinkedBlockingQueue<>(queue),
            r -> {
                Thread t = new Thread(r, "dde-job-executor");
                t.setDaemon(true);
                return t;
            },
            new ThreadPoolExecutor.CallerRunsPolicy());
        logger.info("JobExecutor 初始化：core={}, max={}, queue={}", core, max, queue);
    }

    /**
     * 提交作业：创建 PENDING 实例并异步执行。
     *
     * @param optApiId     作业API ID
     * @param triggerType  触发类型
     * @param businessDate 业务日期（补数据/依赖对齐）
     * @param parentRunId  上游运行实例ID（DAG 推模式触发下游时传入）
     * @param retryAttempt 重试次数（首次 0）
     * @return 作业运行实例ID；不可运行或已有运行中实例时返回 null。
     */
    public String submit(String optApiId, JobTriggerType triggerType, Date businessDate,
                         String parentRunId, int retryAttempt) {
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null || !api.canRunAsNormal()) {
            logger.warn("作业 {} 不可运行（不存在或已禁用），跳过提交", optApiId);
            return null;
        }
        if (jobRunManager.hasActive(optApiId)) {
            logger.info("作业 {} 已有运行中/待执行实例，跳过本次触发", optApiId);
            return null;
        }
        JobRun run = jobRunManager.createJobRun(null, optApiId, api.getTopUnit(), api.getApplicationId(),
            businessDate, triggerType.name(), parentRunId, retryAttempt);
        String runId = run.getRunId();
        executorService.submit(() -> executeRun(runId, optApiId));
        logger.info("作业已提交：optApiId={}, runId={}, trigger={}, businessDate={}",
            optApiId, runId, triggerType, businessDate);
        return runId;
    }

    private void executeRun(String runId, String optApiId) {
        try {
            jobRunManager.markRunning(runId);
            DataOptResult result = runOptApi.callApiForJob(optApiId, runId, null);
            if (result != null && result.hasErrors()) {
                String msg = safeErrorMsg(result);
                logger.warn("作业运行失败：runId={}, msg={}", runId, msg);
                jobRunManager.markFailed(runId, msg);
                // M0.3 失败重试 / M0.5 告警 在此扩展
            } else {
                jobRunManager.markSuccess(runId);
                logger.info("作业运行成功：runId={}", runId);
                // M0.4 依赖触发下游 在此扩展
            }
        } catch (Exception e) {
            logger.error("作业运行异常：runId={}", runId, e);
            jobRunManager.markFailed(runId, e.getMessage());
        }
    }

    private static String safeErrorMsg(DataOptResult result) {
        try {
            ResponseData err = result.makeErrorResponse();
            return err == null ? "unknown error" : err.getMessage();
        } catch (Exception e) {
            return "error: " + e.getMessage();
        }
    }
}
