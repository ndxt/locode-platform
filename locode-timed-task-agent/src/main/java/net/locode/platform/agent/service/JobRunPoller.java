package net.locode.platform.agent.service;

import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobRunManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 作业轮询器：定期拉取 PENDING JobRun，markRunning 原子抢占（CAS，多 agent 竞争只有一个成功），
 * 抢到的提交 {@link JobExecutor#execute} 异步执行。
 *
 * <p>控制面（主 API JobController）/ 执行面（agent）分离：所有触发只创建 PENDING，
 * 由本轮询器消费，多 agent 节点自然负载均衡；agent 重启后未消费的 PENDING 不丢。</p>
 */
@Service
public class JobRunPoller {

    private static final Logger logger = LoggerFactory.getLogger(JobRunPoller.class);

    @Autowired
    private JobRunManager jobRunManager;

    @Autowired
    private JobExecutor jobExecutor;

    @Scheduled(fixedDelayString = "${agent.jobPollIntervalMs:5000}")
    public void pollAndExecute() {
        try {
            List<JobRun> pending = jobRunManager.listByState(JobRunState.PENDING.name());
            if (pending == null || pending.isEmpty()) {
                return;
            }
            for (JobRun run : pending) {
                if (run == null || run.getOptApiId() == null) {
                    continue;
                }
                // 抢占：markRunning CAS（PENDING→RUNNING），多 agent 竞争只有一个成功
                if (jobRunManager.markRunning(run.getRunId())) {
                    logger.info("agent 抢占到作业：runId={}, optApiId={}", run.getRunId(), run.getOptApiId());
                    jobExecutor.execute(run.getRunId(), run.getOptApiId());
                }
            }
        } catch (Exception e) {
            logger.error("轮询 PENDING 作业失败", e);
        }
    }
}
