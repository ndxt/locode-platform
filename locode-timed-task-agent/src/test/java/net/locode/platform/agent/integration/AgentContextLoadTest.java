package net.locode.platform.agent.integration;

import net.locode.platform.agent.AgentApplication;
import net.locode.platform.agent.service.JobExecutor;
import net.locode.platform.agent.service.RunTaskJob;
import net.locode.platform.agent.service.TaskSchedulers;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.resource.transaction.MetadataJdbcTransactionAspect;
import net.locode.platform.resource.transaction.ResourcePoolLifecycle;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assertions;
import org.quartz.Scheduler;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;

import javax.sql.DataSource;
import java.util.Date;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/** timed-task-agent 真实入口的 Spring Bean 边界验证。 */
@SpringBootTest(classes = AgentApplication.class)
@ActiveProfiles("test")
class AgentContextLoadTest {

    @Autowired
    private ApplicationContext context;

    @Autowired
    private DataSource dataSource;

    @Autowired
    private JobRunManager jobRunManager;

    @Test
    void contextLoadsWithResourceLifecycleAndDdeBeans() {
        assertNotNull(context.getBean(ResourcePoolLifecycle.class),
            "Agent 应注册动态资源池生命周期 Bean");
        assertNotNull(context.getBean(MetadataJdbcTransactionAspect.class),
            "Agent 应注册动态 JDBC 事务切面");
        RunOptApi runOptApi = context.getBean(RunOptApi.class);
        assertNotNull(runOptApi, "Agent 应注册 RunOptApi");
        assertNotNull(context.getBean(BizOptFlowExecutor.class),
            "Agent 应注册 DDE 流程执行 Bean");
        assertNotNull(context.getBean(Scheduler.class), "Agent 应注册 Quartz Scheduler");
        assertNotNull(context.getBean(TaskSchedulers.class), "Agent 应注册 Quartz 任务协调 Bean");
        assertNotNull(context.getBean(SimpMessagingTemplate.class),
            "Agent 应提供共享 IM 发送器依赖的消息模板");
        assertNotNull(context.getBean(SimpUserRegistry.class),
            "Agent 应提供共享 IM 发送器依赖的用户注册表");
        Assertions.assertFalse(context.containsBean("subProtocolWebSocketHandler"),
            "Agent 不应开放面向客户端的 WebSocket 端点");
        Assertions.assertFalse(context.containsBean("specialtyCatalogGit"));
        Assertions.assertFalse(context.containsBean("specialtyIndexWorker"));
        Assertions.assertFalse(context.containsBean("llmPlatformProperties"));
        Assertions.assertFalse(context.containsBean("llmServiceConfigManager"));
        assertNotNull(context.getBean(JdbcIndexedSessionRepository.class),
            "Agent 应使用真实的共享 JDBC 会话仓库");
        assertNotNull(new RunTaskJob(context.getBean(JobExecutor.class)),
            "Quartz Job 应能取得 JobExecutor 构造依赖");
        JdbcTemplate jdbcTemplate = new JdbcTemplate(dataSource);
        assertEquals(0, jdbcTemplate.queryForObject("select count(*) from f_opt_api_info", Integer.class));
        assertEquals(0, jdbcTemplate.queryForObject("select count(*) from f_dde_job_run", Integer.class));

        JobRun first = jobRunManager.createJobRun(null, "agent-test-api", "agent-test", "agent-app",
            new Date(), "MANUAL", null, 0, null, "agent-test-dedupe");
        JobRun duplicate = jobRunManager.createJobRun(null, "agent-test-api", "agent-test", "agent-app",
            new Date(), "MANUAL", null, 0, null, "agent-test-dedupe");
        assertEquals(first.getRunId(), duplicate.getRunId(), "重复 dedupeKey 必须返回同一实例");

        ExecutorService writers = Executors.newFixedThreadPool(4);
        try {
            for (int i = 0; i < 4; i++) {
                final int index = i;
                writers.submit(() -> jobRunManager.updateProgressValue(
                    first.getRunId(), "variables.k" + index, String.valueOf(index)));
            }
        } finally {
            writers.shutdown();
            try {
                if (!writers.awaitTermination(10, TimeUnit.SECONDS)) {
                    writers.shutdownNow();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new AssertionError(e);
            }
        }
        assertEquals("0", jobRunManager.getProgress(first.getRunId()).getJSONObject("variables").getString("k0"));
        assertEquals("3", jobRunManager.getProgress(first.getRunId()).getJSONObject("variables").getString("k3"));
        jobRunManager.deleteJobRun(first.getRunId());
        assertEquals(0, jdbcTemplate.queryForObject("select count(*) from f_dde_job_run", Integer.class));
    }

}
