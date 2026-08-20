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

import static org.junit.jupiter.api.Assertions.*;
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
        nodeInfo.setOptCode("page-1");
        // PageBinding JSON（P1-4 统一出参：pageId=optCode，params 数组转 map）
        nodeInfo.setOptParam("{\"mode\":\"form\",\"viewPageId\":\"page-9\","
            + "\"params\":[{\"name\":\"amount\",\"from\":\"const\",\"expr\":\"100\"}]}");
        nodeInfo.setFlowCode("flow-1");
        nodeInfo.setNodeName("节点一");
        when(nodeInstanceDao.listNodeInstByFlowInst("flow-inst-1")).thenReturn(List.of(nodeInstance));
        when(nodeInfoDao.getObjectById("node-1")).thenReturn(nodeInfo);

        List<NodeInstance> result = queryService.listFlowInstNodes("flow-inst-1");

        assertEquals(1, result.size());
        assertEquals("节点一", result.get(0).getNodeName());
        assertNotNull(result.get(0).getOptParamsJson());
        assertEquals("app-1", result.get(0).getOptParamsJson().getString("applicationId"));
        // 统一出参：pageId（原 optApiId 更名，页面绑定权威来源=optCode）
        assertEquals("page-1", result.get(0).getOptParamsJson().getString("pageId"));
        assertEquals("page-9", result.get(0).getOptParamsJson().getString("viewPageId"));
        assertEquals("form", result.get(0).getOptParamsJson().getString("mode"));
        assertEquals("100", result.get(0).getOptParamsJson().getJSONObject("params").getString("amount"));
    }

    /**
     * P1-4 兼容：旧格式 optParam（k=v&k=v2）降级解析为常量参数；空 optParam 输出空 params。
     */
    @Test
    void listFlowInstNodes_parsesLegacyOptParamAsConstParams() {
        NodeInstance nodeInstance = new NodeInstance();
        nodeInstance.setNodeId("node-2");
        NodeInfo legacyNode = new NodeInfo();
        legacyNode.setOptCode("page-2");
        legacyNode.setOptParam("bizType=leave&dept=HR");
        when(nodeInstanceDao.listNodeInstByFlowInst("flow-inst-2")).thenReturn(List.of(nodeInstance));
        when(nodeInfoDao.getObjectById("node-2")).thenReturn(legacyNode);

        List<NodeInstance> result = queryService.listFlowInstNodes("flow-inst-2");

        assertEquals("page-2", result.get(0).getOptParamsJson().getString("pageId"));
        assertEquals("leave", result.get(0).getOptParamsJson().getJSONObject("params").getString("bizType"));
        assertEquals("HR", result.get(0).getOptParamsJson().getJSONObject("params").getString("dept"));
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
