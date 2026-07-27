package net.locode.platform.workflow.integration;

import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * centit DAO + H2 端到端验证：save/get FlowInstance，确认 BaseDaoImpl 在 H2 上可用。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class FlowInstanceDaoIntegrationTest {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Test
    void saveAndGetInstance() {
        FlowInstance inst = new FlowInstance();
        inst.setFlowInstId("test-fi-001");
        inst.setFlowCode("FLOW_TEST");
        inst.setFlowVersion(1);
        inst.setInstState("N");
        inst.setTopUnit("t1");
        flowInstanceDao.saveNewObject(inst);

        FlowInstance got = flowInstanceDao.getObjectById("test-fi-001");
        assertNotNull(got, "H2 应能存取 FlowInstance");
        assertEquals("FLOW_TEST", got.getFlowCode());
        assertEquals("N", got.getInstState());
    }
}
