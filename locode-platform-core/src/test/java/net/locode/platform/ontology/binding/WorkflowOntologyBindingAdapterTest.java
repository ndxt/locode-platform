package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.validation.DefinitionSchemaValidator;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class WorkflowOntologyBindingAdapterTest {
    @Test
    void workflowCandidateUsesStableNodeIdsAndCanonicalSchema() {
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
        JSONObject definition = JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"sample","displayName":"样本",
                 "scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "version":{"number":1,"state":"draft","baseVersion":0},
                 "objects":[{"id":"case","displayName":"办件","properties":[{"id":"id","displayName":"主键","type":"string"}],"key":{"properties":["id"]}}]}
                """ );
        definition.put("lifecycles", new com.alibaba.fastjson2.JSONArray().fluentAdd(lifecycle));
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(definition).isEmpty(),
                () -> JSONObject.toJSONString(new DefinitionSchemaValidator().validate(definition)));
    }
}
