package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class WorkflowOntologyBindingAdapterTest {
    @Test
    void workflowCandidatePreservesSourceAndStableNodeIds() {
        FlowInfo flow = new FlowInfo(); flow.setFlowCode("001592"); flow.setFlowVersion(2);
        flow.setFlowState("E"); flow.setFirstNodeId("node-b"); flow.setDeleted(false);
        flow.setFlowJsonDesc(JSONObject.parseObject("""
                {"nodeList":[{"nodeId":"node-a","nodeName":"提交"},{"nodeId":"node-b","nodeName":"审批"}],
                 "transList":[{"transId":"123","startNodeId":"node-b","endNodeId":"node-a"}]}
                """));
        var dao = Mockito.mock(FlowInfoDao.class);
        Mockito.when(dao.listObjectsByProperties(Mockito.anyMap())).thenReturn(List.of(flow));
        var adapter = new WorkflowOntologyBindingAdapter(); ReflectionTestUtils.setField(adapter, "flowInfoDao", dao);
        JSONObject lifecycle = adapter.buildLifecycleCandidates("module").getJSONArray("lifecycles").getJSONObject(0);
        Assertions.assertTrue(lifecycle.getString("id").startsWith("flow-"));
        Assertions.assertTrue(lifecycle.getJSONArray("states").contains(lifecycle.getString("initial")));
        Assertions.assertEquals(lifecycle.getString("initial"), lifecycle.getJSONArray("transitions").getJSONObject(0).getJSONArray("from").getString(0));
        Assertions.assertEquals("001592", lifecycle.getJSONObject("source").getString("flowCode"));
        Assertions.assertEquals("2", lifecycle.getJSONObject("source").getString("version"));
    }
}
