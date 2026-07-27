package net.locode.platform.workflow.integration;

import net.locode.platform.config.IdePlatformApplication;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * 主应用集成测试可行性验证：centit framework + 完整上下文 + H2（禁用 Redis/ES/Mail）能否启动。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class BackgroundApisContextLoadTest {

    @Autowired
    private ApplicationContext context;

    @Test
    void contextLoads() {
        assertNotNull(context, "主应用应以 H2 + 禁用 Redis/ES 启动");
    }
}
