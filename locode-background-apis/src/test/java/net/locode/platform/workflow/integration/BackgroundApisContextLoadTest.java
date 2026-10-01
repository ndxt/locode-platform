package net.locode.platform.workflow.integration;

import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.resource.transaction.MetadataJdbcTransactionAspect;
import net.locode.platform.resource.transaction.ResourcePoolLifecycle;
import net.locode.platform.system.controller.McpAccessTokenController;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assertions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;

import javax.sql.DataSource;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 主应用集成测试可行性验证：centit framework + 完整上下文 + H2（禁用 Redis/ES/Mail）能否启动。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.sql.init.mode=never")
class BackgroundApisContextLoadTest {

    @Autowired
    private ApplicationContext context;

    @Autowired
    private ApplicationProperties applicationProperties;

    @Test
    void contextLoads() {
        assertNotNull(context, "主应用应以 H2 + 禁用 Redis/ES 启动");
        assertNotNull(context.getBean(JdbcIndexedSessionRepository.class));
        Assertions.assertSame(context.getBean("dataSource"), context.getBean(DataSource.class));
        Assertions.assertSame(context.getBean("transactionManager"), context.getBean(PlatformTransactionManager.class));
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

}
