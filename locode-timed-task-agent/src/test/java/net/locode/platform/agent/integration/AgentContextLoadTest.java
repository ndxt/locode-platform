package net.locode.platform.agent.integration;

import net.locode.platform.agent.AgentApplication;
import net.locode.platform.agent.service.JobExecutor;
import net.locode.platform.agent.service.RunTaskJob;
import net.locode.platform.agent.service.TaskSchedulers;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.resource.transaction.MetadataJdbcTransactionAspect;
import net.locode.platform.resource.transaction.ResourcePoolLifecycle;
import org.junit.jupiter.api.Test;
import org.quartz.Scheduler;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.messaging.support.ExecutorSubscribableChannel;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.socket.messaging.DefaultSimpUserRegistry;

import static org.junit.jupiter.api.Assertions.assertNotNull;

/** timed-task-agent 真实入口的 Spring Bean 边界验证。 */
@SpringBootTest(classes = AgentApplication.class)
@ActiveProfiles("test")
@Import(AgentContextLoadTest.TestSessionConfiguration.class)
@TestPropertySource(properties = "spring.sql.init.mode=never")
class AgentContextLoadTest {

    @Autowired
    private ApplicationContext context;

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
        assertNotNull(new RunTaskJob(context.getBean(JobExecutor.class)),
            "Quartz Job 应能取得 JobExecutor 构造依赖");
    }

    /** 测试环境不连接 Redis，但保留 SessionDataManager 的仓库类型依赖。 */
    @TestConfiguration(proxyBeanMethods = false)
    static class TestSessionConfiguration {

        @Bean
        SimpMessagingTemplate simpMessagingTemplate() {
            return new SimpMessagingTemplate(new ExecutorSubscribableChannel());
        }

        @Bean
        SimpUserRegistry simpUserRegistry() {
            return new DefaultSimpUserRegistry();
        }

        @Bean
        RedisIndexedSessionRepository sessionRepository() {
            return new NoOpRedisIndexedSessionRepository();
        }
    }

    private static final class NoOpRedisIndexedSessionRepository
            extends RedisIndexedSessionRepository {

        private NoOpRedisIndexedSessionRepository() {
            super(new RedisTemplate<String, Object>());
        }

        @Override
        public void afterPropertiesSet() {
            // 测试仓库不连接 Redis，也不注册过期监听器。
        }

        @Override
        public void destroy() {
            // 无外部资源需要释放。
        }
    }
}
