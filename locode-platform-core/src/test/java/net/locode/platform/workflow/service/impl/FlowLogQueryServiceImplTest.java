package net.locode.platform.workflow.service.impl;

import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Assertions;

class FlowLogQueryServiceImplTest {
    @Test
    void nodeLogsRequireOriginalBindingAndUseItsActualTenantWithPositivePagination() {
        OperationLogWriter writer = Mockito.mock(OperationLogWriter.class);
        NodeInstanceDao nodes = Mockito.mock(NodeInstanceDao.class);
        FlowInstanceDao instances = Mockito.mock(FlowInstanceDao.class);
        FlowLogQueryServiceImpl service = new FlowLogQueryServiceImpl();
        ReflectionTestUtils.setField(service, "optLogManager", writer);
        ReflectionTestUtils.setField(service, "nodeInstanceDao", nodes);
        ReflectionTestUtils.setField(service, "flowInstanceDao", instances);
        NodeInstance node = new NodeInstance(); node.setFlowInstId("original-flow");
        FlowInstance instance = new FlowInstance(); instance.setTopUnit("actual-tenant");
        Mockito.when(nodes.getObjectById("original-node")).thenReturn(node);
        Mockito.when(instances.getObjectById("original-flow")).thenReturn(instance);
        service.listNodeActionLogs("original-flow", "original-node");
        Mockito.verify(writer).listOptLog("actual-tenant", Map.of("optTag", "original-flow",
            "moduleId", "workflow", "orderBy", "optTime desc"), 1, 200);
        Mockito.clearInvocations(writer, instances);
        service.listNodeActionLogs("different-flow", "original-node");
        service.listNodeActionLogs("original-flow", "missing-node");
        Mockito.verifyNoInteractions(writer, instances);
        Mockito.when(instances.getObjectById("original-flow")).thenReturn(null);
        service.listNodeActionLogs("original-flow", "original-node");
        Mockito.verifyNoInteractions(writer);
    }

    @Test
    void nodeReceiptsUseExactStoredIdentityAndScanPastUnrelatedFlowEvents() {
        OperationLogWriter writer = Mockito.mock(OperationLogWriter.class);
        NodeInstanceDao nodes = Mockito.mock(NodeInstanceDao.class);
        FlowInstanceDao instances = Mockito.mock(FlowInstanceDao.class);
        FlowLogQueryServiceImpl service = new FlowLogQueryServiceImpl();
        ReflectionTestUtils.setField(service, "optLogManager", writer);
        ReflectionTestUtils.setField(service, "nodeInstanceDao", nodes);
        ReflectionTestUtils.setField(service, "flowInstanceDao", instances);
        NodeInstance node = new NodeInstance(); node.setFlowInstId("flow");
        FlowInstance instance = new FlowInstance(); instance.setTopUnit("tenant");
        Mockito.when(nodes.getObjectById("node")).thenReturn(node);
        Mockito.when(instances.getObjectById("flow")).thenReturn(instance);
        Map<String, Object> filter = Map.of("optTag", "flow", "moduleId", "workflow", "orderBy", "optTime desc");
        OperationLog unrelated = new OperationLog(); unrelated.setOldValue("{\"nodeInstId\":\"node\"}");
        OperationLog receipt = new OperationLog(); receipt.setOldValue("node");
        Mockito.when(writer.listOptLog("tenant", filter, 1, 200))
            .thenReturn(Collections.nCopies(200, unrelated));
        Mockito.when(writer.listOptLog("tenant", filter, 2, 200)).thenReturn(List.of(unrelated, receipt));
        Assertions.assertEquals(List.of(receipt), service.listNodeActionLogs("flow", "node"));
        Mockito.verify(writer).listOptLog("tenant", filter, 2, 200);
        Mockito.verify(writer, Mockito.never()).listOptLog("tenant", filter, 3, 200);
    }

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
