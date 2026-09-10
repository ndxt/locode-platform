package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.po.OntologyDefine;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OntologyContextServiceTest {

    @Test
    void filtersSummaryAndTraversesTwoHopNeighborhoodWithLimit() {
        OntologyManager manager = mock(OntologyManager.class);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        OntologyContextPolicy policy = mock(OntologyContextPolicy.class);
        when(policy.filter(org.mockito.ArgumentMatchers.any())).thenAnswer(call -> call.getArgument(0));
        ReflectionTestUtils.setField(service, "contextPolicy", policy);

        JSONObject definition = new JSONObject()
                .fluentPut("displayName", "订单中心")
                .fluentPut("objects", new JSONArray()
                        .fluentAdd(object("order", "订单"))
                        .fluentAdd(object("customer", "客户"))
                        .fluentAdd(object("invoice", "发票")))
                .fluentPut("links", new JSONArray()
                        .fluentAdd(link("orderCustomer", "order", "customer"))
                        .fluentAdd(link("customerInvoice", "customer", "invoice")));
        OntologyDefine define = new OntologyDefine();
        define.setOntologyId("order-center");
        define.setVersion(3);
        define.setDefinitionJson(definition.toJSONString());
        when(manager.getLatestPublished("order-center")).thenReturn(define);

        JSONObject summary = service.summary("order-center", "订单", 10);
        JSONObject neighborhood = service.neighborhood("order-center", "order", 2, 1);

        assertEquals(3, summary.getIntValue("version"));
        assertEquals(1, summary.getJSONArray("objects").size());
        assertEquals(1, neighborhood.getJSONArray("neighbors").size());
        assertTrue(neighborhood.getBooleanValue("truncated"));
    }

    private JSONObject object(String id, String displayName) {
        return new JSONObject().fluentPut("id", id).fluentPut("displayName", displayName)
                .fluentPut("properties", new JSONArray());
    }

    private JSONObject link(String id, String from, String to) {
        return new JSONObject().fluentPut("id", id).fluentPut("from", from).fluentPut("to", to)
                .fluentPut("displayName", id).fluentPut("cardinality", "many-to-one");
    }
}
