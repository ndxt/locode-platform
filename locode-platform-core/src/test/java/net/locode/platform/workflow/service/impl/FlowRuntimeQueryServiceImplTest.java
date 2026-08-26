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
import static org.mockito.ArgumentMatchers.any;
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
        // 单条 join SQL 的行：节点实例列 + NODE_NAME + DEF_* 定义字段
        com.alibaba.fastjson2.JSONObject joinRow = new com.alibaba.fastjson2.JSONObject();
        joinRow.put("nodeId", "node-1");
        joinRow.put("NODE_NAME", "节点一");
        joinRow.put("DEF_OPT_CODE", "page-1");
        joinRow.put("DEF_APPLICATION_ID", "app-1");
        joinRow.put("DEF_MODULE_ID", "module-1");
        joinRow.put("DEF_FLOW_CODE", "flow-1");
        joinRow.put("DEF_OPT_PARAM", com.alibaba.fastjson2.JSONObject.of("mode", "form", "viewPageId", "page-9",
            "params", com.alibaba.fastjson2.JSONArray.of(
                com.alibaba.fastjson2.JSONObject.of("name", "amount", "from", "const", "expr", "100"))));
        when(nodeInstanceDao.listNodeInstWithNodeInfo("flow-inst-1", null))
            .thenReturn(com.alibaba.fastjson2.JSONArray.of(joinRow));

        List<NodeInstance> result = queryService.listFlowInstNodes("flow-inst-1");

        assertEquals(1, result.size());
        assertEquals("节点一", result.get(0).getNodeName());
        assertNotNull(result.get(0).getOptParamsJson());
        assertEquals("app-1", result.get(0).getOptParamsJson().getString("applicationId"));
        assertEquals("page-1", result.get(0).getOptParamsJson().getString("pageId"));
        assertEquals("page-9", result.get(0).getOptParamsJson().getString("viewPageId"));
        assertEquals("form", result.get(0).getOptParamsJson().getString("mode"));
        com.alibaba.fastjson2.JSONArray params = result.get(0).getOptParamsJson().getJSONArray("params");
        assertEquals(1, params.size());
        assertEquals("amount", params.getJSONObject(0).getString("name"));
        assertEquals("const", params.getJSONObject(0).getString("from"));
        assertEquals("100", params.getJSONObject(0).getString("expr"));
    }

    /**
     * optParam 为 null（未配置绑定）时输出空 params 数组（JSONObject 化后无旧格式降级）。
     */
    @Test
    void listFlowInstNodes_nullOptParamOutputsEmptyParams() {
        com.alibaba.fastjson2.JSONObject joinRow = new com.alibaba.fastjson2.JSONObject();
        joinRow.put("nodeId", "node-2");
        joinRow.put("NODE_NAME", "节点二");
        joinRow.put("DEF_OPT_CODE", "page-2");
        when(nodeInstanceDao.listNodeInstWithNodeInfo(eq("flow-inst-2"), any()))
            .thenReturn(com.alibaba.fastjson2.JSONArray.of(joinRow));

        List<NodeInstance> result = queryService.listFlowInstNodes("flow-inst-2");

        assertEquals(1, result.size());
        assertEquals("page-2", result.get(0).getOptParamsJson().getString("pageId"));
        com.alibaba.fastjson2.JSONArray params = result.get(0).getOptParamsJson().getJSONArray("params");
        assertEquals(0, params.size(), "未配置 optParam 时 params 为空数组");
    }

    @Test
    void listFlowInstNodes_returnsEmptyListWhenDaoReturnsNull() {
        when(nodeInstanceDao.listNodeInstWithNodeInfo(eq("missing"), any())).thenReturn(null);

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
