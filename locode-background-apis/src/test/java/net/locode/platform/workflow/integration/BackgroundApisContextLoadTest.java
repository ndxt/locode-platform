package net.locode.platform.workflow.integration;

import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.config.LlmPlatformProperties;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.resource.transaction.MetadataJdbcTransactionAspect;
import net.locode.platform.resource.transaction.ResourcePoolLifecycle;
import net.locode.platform.system.controller.McpAccessTokenController;
import net.locode.platform.system.service.LlmServiceConfigManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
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
@TestPropertySource(properties = {
    "locode.specialty.enabled=false",
    "spring.sql.init.mode=always",
    "spring.sql.init.schema-locations=classpath:context-startup-schema.sql",
    "framework.jdbc.url=jdbc:h2:mem:locode-context-load;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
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
        Assertions.assertFalse(context.containsBean("specialtyController"));
        Assertions.assertFalse(context.containsBean("specialtyIndexWorker"));
        Assertions.assertFalse(context.containsBean("specialtyCatalogStartup"));
        assertNotNull(context.getBean(LlmPlatformProperties.class));
        assertNotNull(context.getBean(LlmServiceConfigManager.class));
        assertTrue(applicationProperties.getCors().getAllowedOrigins().contains("https://cloud.centit.com"),
            "Locode 后台默认应允许云端前台发起 CORS/CSRF 写请求");
        assertTrue(applicationProperties.getWebsocket().getAllowedOrigins().contains("https://cloud.centit.com"),
            "Locode 后台默认应允许云端前台建立 WebSocket 连接");
    }

    @Test
    void startupMarksInterruptedOperationsForReviewWithoutResumingThem() {
        JdbcTemplate jdbc = new JdbcTemplate(context.getBean("dataSource", DataSource.class));
        var operation = jdbc.queryForMap("select OPERATION_STATE, OPERATION_PHASE, ERROR_CODE, CHECKPOINT_JSON "
            + "from F_APPLICATION_VERSION_OPERATION where OPERATION_ID=?", "AAAAAAAAAAAAAAAAAAAAAA");
        Assertions.assertEquals("NEEDS_REVIEW", operation.get("OPERATION_STATE"));
        Assertions.assertEquals("ARTIFACT_READY", operation.get("OPERATION_PHASE"));
        Assertions.assertEquals("PROCESS_INTERRUPTED", operation.get("ERROR_CODE"));
        Assertions.assertEquals("{\"commitId\":\"unchanged\"}", jdbc.queryForObject(
            "select CHECKPOINT_JSON from F_APPLICATION_VERSION_OPERATION where OPERATION_ID=?",
            String.class, "AAAAAAAAAAAAAAAAAAAAAA"));
    }

}
