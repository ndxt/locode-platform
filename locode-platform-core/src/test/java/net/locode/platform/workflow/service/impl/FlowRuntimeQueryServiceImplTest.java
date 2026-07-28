package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowStageDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * 运行时实体查询迁移后的字段补全和空结果保护测试。
 */
@ExtendWith(MockitoExtension.class)
class FlowRuntimeQueryServiceImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;
    @Mock
    private NodeInfoDao nodeInfoDao;
    @Mock
    private FlowStageDao flowStageDao;

    private FlowRuntimeQueryServiceImpl queryService;

    @BeforeEach
    void setUp() {
        queryService = new FlowRuntimeQueryServiceImpl();
        ReflectionTestUtils.setField(queryService, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(queryService, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(queryService, "nodeInfoDao", nodeInfoDao);
        ReflectionTestUtils.setField(queryService, "flowStageDao", flowStageDao);
    }

    @Test
    void listFlowInstNodes_preservesNodeProjectionFields() {
        NodeInstance nodeInstance = new NodeInstance();
        nodeInstance.setNodeId("node-1");
        NodeInfo nodeInfo = new NodeInfo();
        nodeInfo.setApplicationId("app-1");
        nodeInfo.setModuleId("module-1");
        nodeInfo.setOptCode("api-1");
        nodeInfo.setOptParam("{}");
        nodeInfo.setFlowCode("flow-1");
        nodeInfo.setNodeName("节点一");
        when(nodeInstanceDao.listNodeInstByFlowInst("flow-inst-1")).thenReturn(List.of(nodeInstance));
        when(nodeInfoDao.getObjectById("node-1")).thenReturn(nodeInfo);

        List<NodeInstance> result = queryService.listFlowInstNodes("flow-inst-1");

        assertEquals(1, result.size());
        assertEquals("节点一", result.get(0).getNodeName());
        assertNotNull(result.get(0).getOptParamsJson());
        assertEquals("app-1", result.get(0).getOptParamsJson().getString("applicationId"));
        assertEquals("api-1", result.get(0).getOptParamsJson().getString("optApiId"));
    }

    @Test
    void listFlowInstNodes_returnsEmptyListWhenDaoReturnsNull() {
        when(nodeInstanceDao.listNodeInstByFlowInst("missing")).thenReturn(null);

        List<NodeInstance> result = queryService.listFlowInstNodes("missing");

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void listFlowActiveNodesUsesNormalState() {
        when(nodeInstanceDao.listNodeInstByState(eq("flow-inst-1"), eq(NodeInstance.NODE_STATE_NORMAL)))
            .thenReturn(List.of());

        assertTrue(queryService.listFlowActiveNodes("flow-inst-1").isEmpty());
    }
}
