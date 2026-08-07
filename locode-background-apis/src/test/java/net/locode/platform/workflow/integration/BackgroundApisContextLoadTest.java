package net.locode.platform.workflow.integration;

import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.resource.transaction.MetadataJdbcTransactionAspect;
import net.locode.platform.resource.transaction.ResourcePoolLifecycle;
import net.locode.platform.system.controller.McpAccessTokenController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 主应用集成测试可行性验证：centit framework + 完整上下文 + H2（禁用 Redis/ES/Mail）能否启动。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
@Import(BackgroundApisContextLoadTest.TestSessionConfiguration.class)
@TestPropertySource(properties = "spring.sql.init.mode=never")
class BackgroundApisContextLoadTest {

    @Autowired
    private ApplicationContext context;

    @Autowired
    private ApplicationProperties applicationProperties;

    @Test
    void contextLoads() {
        assertNotNull(context, "主应用应以 H2 + 禁用 Redis/ES 启动");
        assertNotNull(context.getBean(ResourcePoolLifecycle.class),
            "主应用应注册动态资源池生命周期 Bean");
        assertNotNull(context.getBean(MetadataJdbcTransactionAspect.class),
            "主应用应注册动态 JDBC 事务切面");
        assertNotNull(context.getBean(RunOptApi.class),
            "主应用应注册 DDE API 执行 Bean");
        assertNotNull(context.getBean(BizOptFlowExecutor.class),
            "主应用应注册 DDE 流程执行 Bean");
        assertNotNull(context.getBean(McpAccessTokenController.class),
            "Locode 后台默认应注册 MCP PAT 接口");
        assertTrue(applicationProperties.getCors().getAllowedOrigins().contains("https://cloud.centit.com"),
            "Locode 后台默认应允许云端前台发起 CORS/CSRF 写请求");
        assertTrue(applicationProperties.getWebsocket().getAllowedOrigins().contains("https://cloud.centit.com"),
            "Locode 后台默认应允许云端前台建立 WebSocket 连接");
    }

    /** 测试环境不连接 Redis，但保留 SessionDataManager 的仓库类型依赖。 */
    @TestConfiguration(proxyBeanMethods = false)
    static class TestSessionConfiguration {

        @Bean
        RedisIndexedSessionRepository sessionRepository() {
            return new NoOpRedisIndexedSessionRepository();
        }
    }

    private static final class NoOpRedisIndexedSessionRepository extends RedisIndexedSessionRepository {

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
