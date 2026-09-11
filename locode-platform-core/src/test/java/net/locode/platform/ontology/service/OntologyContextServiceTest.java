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
        define.setDependencyHash("source-hash-v3");
        define.setDefinitionJson(definition.toJSONString());
        when(manager.getLatestPublished("order-center")).thenReturn(define);

        JSONObject summary = service.summary("order-center", "订单", 10);
        JSONObject neighborhood = service.neighborhood("order-center", "order", 2, 1);

        assertEquals(3, summary.getIntValue("version"));
        assertEquals("source-hash-v3",
                summary.getJSONObject("sourceVersion").getString("dependencyHash"));
        assertEquals(0, summary.getJSONObject("sourceVersion").getIntValue("bindingCount"));
        assertEquals(1, summary.getJSONArray("objects").size());
        assertEquals(1, neighborhood.getJSONArray("neighbors").size());
        assertTrue(neighborhood.getBooleanValue("truncated"));
    }

    @Test
    void searchesBusinessDescriptionsAndAliasesWithRelatedActions() {
        OntologyContextService service = businessContext();

        JSONObject alias = service.summary("business", "  报销单  ", 10);
        assertEquals("expense", alias.getJSONArray("objects").getJSONObject(0).getString("id"));
        assertEquals("submitExpense", alias.getJSONArray("actions").getJSONObject(0).getString("id"));
        assertEquals("员工差旅费用申请", alias.getJSONArray("objects").getJSONObject(0).getString("description"));
        assertEquals("送交负责人审核", alias.getJSONArray("actions").getJSONObject(0).getString("description"));

        JSONObject description = service.summary("business", "差旅", 10);
        assertEquals(1, description.getJSONArray("objects").size());
        assertEquals(1, description.getJSONArray("actions").size());
        JSONObject action = service.summary("business", "负责人审核", 10);
        assertEquals(0, action.getJSONArray("objects").size());
        assertEquals(1, action.getJSONArray("actions").size());
    }

    @Test
    void searchesOnlyAuthorizedConfirmedContentAndKeepsUnknownQueriesEmpty() {
        OntologyContextService service = businessContext();
        for (String keyword : new String[]{"保密预算", "候选预算", "未定义业务问题"}) {
            JSONObject summary = service.summary("business", keyword, 10);
            assertTrue(summary.getJSONArray("objects").isEmpty());
            assertTrue(summary.getJSONArray("actions").isEmpty());
        }
        JSONObject summary = service.summary("business", null, 10);
        assertEquals(1, summary.getJSONArray("objects").size());
        assertEquals(1, summary.getJSONArray("actions").size());
        assertTrue(!summary.toJSONString().contains("保密预算"));
        assertTrue(!summary.toJSONString().contains("候选预算"));
    }

    @Test
    void businessSearchStillHonorsItemAndTransportBudgets() {
        OntologyContextService service = businessContext();
        JSONObject limited = service.summary("business", "差旅", 1);
        assertEquals(1, limited.getJSONArray("objects").size());
        assertTrue(limited.getJSONArray("actions").isEmpty());
        assertTrue(limited.getBooleanValue("truncated"));

        JSONObject large = object("large", "大对象")
                .fluentPut("description", "长业务描述".repeat(10000));
        JSONObject result = context(new JSONObject().fluentPut("objects", new JSONArray().fluentAdd(large)))
                .summary("business", null, 10);
        assertTrue(result.getBooleanValue("truncated"));
        assertTrue(result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 32768);
    }

    @Test
    void approvalDiscoveryCorpusSeparatesVisibleQueriesCommandsAndUnknownQuestions() throws Exception {
        JSONObject fixture;
        JSONArray cases;
        try (var source = getClass().getResourceAsStream("/ontology/approval-business-pilot.json");
             var corpus = getClass().getResourceAsStream("/ontology/approval-discovery-cases.json")) {
            fixture = JSONObject.parseObject(new String(java.util.Objects.requireNonNull(source).readAllBytes(),
                    java.nio.charset.StandardCharsets.UTF_8));
            cases = JSONArray.parseArray(new String(java.util.Objects.requireNonNull(corpus).readAllBytes(),
                    java.nio.charset.StandardCharsets.UTF_8));
        }
        JSONObject definition = fixture.getJSONObject("candidate");
        // Simulated published fixture only: no real candidate is confirmed or persisted here.
        JSONObject provenance = definition.getJSONObject("provenance");
        for (String id : new String[]{"approvalCase", "applicationDetail"}) {
            provenance.getJSONObject("objects").getJSONObject(id).put("status", "verified");
        }
        provenance.getJSONObject("actions").getJSONObject("approval.list").put("status", "verified");
        for (JSONObject query : cases.toJavaList(JSONObject.class)) {
            OntologyContextService service = context(definition,
                    new java.util.HashSet<>(query.getJSONArray("roles").toJavaList(String.class)));
            JSONObject actual = service.summary("business", query.getString("keyword"), 50);
            for (String category : new String[]{"objects", "actions"}) {
                java.util.List<String> ids = actual.getJSONArray(category).toJavaList(JSONObject.class)
                        .stream().map(item -> item.getString("id")).toList();
                assertEquals(query.getJSONArray(category).toJavaList(String.class), ids, query.getString("name"));
            }
        }
    }

    private OntologyContextService businessContext() {
        JSONObject definition = new JSONObject()
                .fluentPut("objects", new JSONArray()
                        .fluentAdd(object("expense", "费用申请")
                                .fluentPut("description", "员工差旅费用申请")
                                .fluentPut("aliases", new JSONArray().fluentAdd("报销单")))
                        .fluentAdd(object("secret", "保密预算")
                                .fluentPut("description", "保密预算")
                                .fluentPut("policyRefs", new JSONArray().fluentAdd("finance")))
                        .fluentAdd(object("candidate", "候选预算")
                                .fluentPut("description", "候选预算")))
                .fluentPut("actions", new JSONArray()
                        .fluentAdd(action("submitExpense", "expense", "送交负责人审核"))
                        .fluentAdd(action("secretAction", "secret", "保密预算"))
                        .fluentAdd(action("candidateAction", "candidate", "候选预算")))
                .fluentPut("policies", new JSONArray().fluentAdd(new JSONObject()
                        .fluentPut("id", "finance").fluentPut("object", "secret")
                        .fluentPut("operations", new JSONArray().fluentAdd("discover"))
                        .fluentPut("roles", new JSONArray().fluentAdd("finance-admin"))))
                .fluentPut("provenance", new JSONObject().fluentPut("objects", new JSONObject()
                        .fluentPut("candidate", new JSONObject().fluentPut("status", "inferred"))));
        return context(definition);
    }

    private OntologyContextService context(JSONObject definition) {
        return context(definition, java.util.Set.of("employee"));
    }

    private OntologyContextService context(JSONObject definition, java.util.Set<String> roles) {
        OntologyManager manager = mock(OntologyManager.class);
        OntologyDefine published = new OntologyDefine();
        published.setVersion(1);
        published.setDefinitionJson(definition.toJSONString());
        when(manager.getLatestPublished("business")).thenReturn(published);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        OntologyContextPolicy policy = mock(OntologyContextPolicy.class);
        // Exercise the real policy filter with an explicit test principal's role set.
        when(policy.filter(org.mockito.ArgumentMatchers.any())).thenAnswer(call ->
                new OntologyContextPolicy().filter(call.getArgument(0), roles));
        ReflectionTestUtils.setField(service, "contextPolicy", policy);
        return service;
    }

    private JSONObject action(String id, String target, String description) {
        return new JSONObject().fluentPut("id", id).fluentPut("displayName", id)
                .fluentPut("target", target).fluentPut("description", description);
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
