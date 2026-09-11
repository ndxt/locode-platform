package net.locode.platform.workflow.service.impl;

import net.locode.platform.framework.logbook.OperationLogWriter;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

class FlowLogQueryServiceImplTest {
    @Test
    void flowLogQuerySeparatesTenantFromModule() {
        OperationLogWriter writer = Mockito.mock(OperationLogWriter.class);
        FlowLogQueryServiceImpl service = new FlowLogQueryServiceImpl();
        ReflectionTestUtils.setField(service, "optLogManager", writer);
        service.listFlowActionLogs("isolated-flow", "test-tenant");
        Mockito.verify(writer).listOptLog("test-tenant", Map.of(
                "optTag", "isolated-flow", "moduleId", "workflow", "orderBy", "optTime desc"), 1, 200);
    }
}
