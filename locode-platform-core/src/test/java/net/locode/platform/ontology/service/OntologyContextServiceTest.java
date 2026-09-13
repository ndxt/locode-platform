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
    void fullPreservesGenerationFieldContractsAndOnlyVisibleEnumDefinitions() {
        JSONObject definition = JSONObject.parseObject("""
                {"objects":[{"id":"outbound","properties":[
                  {"id":"quantity","type":"number","required":true,"title":false,"derived":false,
                   "constraints":[{"rule":"gt","value":0,"message":"数量须为正"}]},
                  {"id":"state","type":"enum","enumRef":"reviewState","required":true},
                  {"id":"calculated","type":"number","derived":true,"computed":{"kind":"expression","expression":"privateCalculation"}},
                  {"id":"secret","type":"enum","enumRef":"secretState","sensitive":"hide"},
                  {"id":"unconfirmed","type":"enum","enumRef":"unconfirmedState"}]}],
                 "valueTypes":[
                  {"id":"reviewState","type":"enum","values":[{"id":"approved","label":"单据审核通过"}]},
                  {"id":"secretState","type":"enum","values":[{"id":"secret","label":"HIDDEN_ENUM"}]},
                  {"id":"unrelated","type":"enum","values":[{"id":"other","label":"UNRELATED_ENUM"}]},
                  {"id":"unconfirmedState","type":"enum","values":[{"id":"guess","label":"INFERRED_ENUM"}]}],
                 "provenance":{"valueTypes":{"unconfirmedState":{"status":"inferred"}}}}
                """);
        String original = definition.toJSONString();
        JSONObject result = context(definition).full("business", "outbound");
        JSONObject quantity = result.getJSONObject("object").getJSONArray("properties").getJSONObject(0);
        assertEquals(true, quantity.getBoolean("required"));
        assertEquals(false, quantity.getBoolean("derived"));
        assertEquals("gt", quantity.getJSONArray("constraints").getJSONObject(0).getString("rule"));
        assertEquals(1, result.getJSONArray("valueTypes").size());
        assertEquals("单据审核通过", result.getJSONArray("valueTypes").getJSONObject(0)
                .getJSONArray("values").getJSONObject(0).getString("label"));
        assertTrue(result.getJSONArray("omittedContractSections").contains("action.effects"));
        for (String denied : new String[]{"HIDDEN_ENUM", "UNRELATED_ENUM", "INFERRED_ENUM", "privateCalculation"}) {
            assertTrue(!result.toJSONString().contains(denied));
        }
        assertEquals(original, definition.toJSONString());
    }

    @Test
    void summaryPagesAcrossObjectsAndActionsAfterAuthorization() {
        OntologyContextService service = businessContext();
        JSONObject first = service.summary("business", null, 1, 0);
        assertEquals(2, first.getIntValue("total"));
        assertEquals(1, first.getIntValue("nextOffset"));
        assertTrue(first.getBooleanValue("hasMore"));
        JSONObject second = service.summary("business", null, 1, first.getInteger("nextOffset"));
        assertTrue(second.getJSONArray("objects").isEmpty());
        assertEquals("submitExpense", second.getJSONArray("actions").getJSONObject(0).getString("id"));
        assertEquals(false, second.getBooleanValue("hasMore"));
        assertEquals(false, second.containsKey("nextOffset"));
        assertEquals(first.get("version"), second.get("version"));
        assertEquals(first.get("sourceVersion"), second.get("sourceVersion"));
        assertEquals(0, service.summary("business", null, 1, Integer.MAX_VALUE).getIntValue("returned"));
        assertEquals(0, service.summary("business", "保密预算", 1, 0).getIntValue("total"));
        org.junit.jupiter.api.Assertions.assertThrows(RuntimeException.class,
                () -> service.summary("business", null, 1, -1));
    }

    @Test
    void fullWithLargeEnumStillHonorsTransportBudgetAndReportsTruncation() {
        JSONObject property = new JSONObject().fluentPut("id", "state").fluentPut("type", "enum")
                .fluentPut("enumRef", "states");
        JSONObject object = object("request", "申请单").fluentPut("properties", new JSONArray().fluentAdd(property));
        JSONObject type = new JSONObject().fluentPut("id", "states").fluentPut("type", "enum")
                .fluentPut("values", new JSONArray().fluentAdd(new JSONObject().fluentPut("id", "approved")
                        .fluentPut("label", "超长标签".repeat(10000))));
        JSONObject result = context(new JSONObject().fluentPut("objects", new JSONArray().fluentAdd(object))
                .fluentPut("valueTypes", new JSONArray().fluentAdd(type))).full("business", "request");
        assertTrue(result.getBooleanValue("truncated"));
        assertTrue(result.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 32768);
        assertEquals("business", result.getString("ontologyId"));
        assertTrue(result.containsKey("version"));
        assertTrue(result.containsKey("sourceVersion"));
    }

    @Test
    void summaryBudgetNeverSkipsAnEntryOrStallsOnAnOversizedDescription() {
        JSONArray objects = new JSONArray();
        for (int i = 0; i < 4; i++) {
            objects.add(object("item" + i, "条目").fluentPut("description", "长".repeat(i == 1 ? 20000 : 5000)));
        }
        OntologyContextService service = context(new JSONObject().fluentPut("objects", objects));
        java.util.List<String> ids = new java.util.ArrayList<>();
        int offset = 0;
        do {
            JSONObject page = service.summary("business", null, 10, offset);
            assertTrue(page.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 32768);
            for (JSONObject item : page.getJSONArray("objects").toJavaList(JSONObject.class)) {
                ids.add(item.getString("id"));
                if ("item1".equals(item.getString("id"))) { assertTrue(item.getBooleanValue("detailsOmitted")); }
            }
            if (!page.getBooleanValue("hasMore")) { break; }
            assertTrue(page.getIntValue("nextOffset") > offset);
            offset = page.getIntValue("nextOffset");
        } while (offset < 4);
        assertEquals(java.util.List.of("item0", "item1", "item2", "item3"), ids);
    }

    @Test
    void filtersSummaryAndTraversesTwoHopNeighborhoodWithLimit() {
        OntologyManager manager = mock(OntologyManager.class);
        OntologyContextService service = new OntologyContextService();
        ReflectionTestUtils.setField(service, "ontologyManager", manager);
        OntologyContextPolicy policy = mock(OntologyContextPolicy.class);
        when(policy.filter(org.mockito.ArgumentMatchers.any())).thenAnswer(call -> JSONObject.parseObject((String) call.getArgument(0)));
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

        JSONObject summary = service.summary("order-center", "订单", 10, 0);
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

        JSONObject alias = service.summary("business", "  报销单  ", 10, 0);
        assertEquals("expense", alias.getJSONArray("objects").getJSONObject(0).getString("id"));
        assertEquals("submitExpense", alias.getJSONArray("actions").getJSONObject(0).getString("id"));
        assertEquals("员工差旅费用申请", alias.getJSONArray("objects").getJSONObject(0).getString("description"));
        assertEquals("送交负责人审核", alias.getJSONArray("actions").getJSONObject(0).getString("description"));

        JSONObject description = service.summary("business", "差旅", 10, 0);
        assertEquals(1, description.getJSONArray("objects").size());
        assertEquals(1, description.getJSONArray("actions").size());
        JSONObject action = service.summary("business", "负责人审核", 10, 0);
        assertEquals(0, action.getJSONArray("objects").size());
        assertEquals(1, action.getJSONArray("actions").size());
    }

    @Test
    void searchesOnlyAuthorizedConfirmedContentAndKeepsUnknownQueriesEmpty() {
        OntologyContextService service = businessContext();
        for (String keyword : new String[]{"保密预算", "候选预算", "未定义业务问题"}) {
            JSONObject summary = service.summary("business", keyword, 10, 0);
            assertTrue(summary.getJSONArray("objects").isEmpty());
            assertTrue(summary.getJSONArray("actions").isEmpty());
        }
        JSONObject summary = service.summary("business", null, 10, 0);
        assertEquals(1, summary.getJSONArray("objects").size());
        assertEquals(1, summary.getJSONArray("actions").size());
        assertTrue(!summary.toJSONString().contains("保密预算"));
        assertTrue(!summary.toJSONString().contains("候选预算"));
    }

    @Test
    void businessSearchStillHonorsItemAndTransportBudgets() {
        OntologyContextService service = businessContext();
        JSONObject limited = service.summary("business", "差旅", 1, 0);
        assertEquals(1, limited.getJSONArray("objects").size());
        assertTrue(limited.getJSONArray("actions").isEmpty());
        assertTrue(limited.getBooleanValue("truncated"));

        JSONObject large = object("large", "大对象")
                .fluentPut("description", "长业务描述".repeat(10000));
        JSONObject result = context(new JSONObject().fluentPut("objects", new JSONArray().fluentAdd(large)))
                .summary("business", null, 10, 0);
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
            JSONObject actual = service.summary("business", query.getString("keyword"), 50, 0);
            for (String category : new String[]{"objects", "actions"}) {
                java.util.List<String> ids = actual.getJSONArray(category).toJavaList(JSONObject.class)
                        .stream().map(item -> item.getString("id")).toList();
                assertEquals(query.getJSONArray(category).toJavaList(String.class), ids, query.getString("name"));
            }
        }
    }

    @Test
    void fullRetainsConfirmedNumericScaleAndUnitWithoutDefaultingUnknownPrecision() {
        JSONObject quantity = new JSONObject().fluentPut("id", "quantity").fluentPut("type", "number")
                .fluentPut("scale", 2).fluentPut("unit", "升");
        JSONObject unknown = new JSONObject().fluentPut("id", "unknown").fluentPut("type", "number");
        JSONObject definition = new JSONObject().fluentPut("objects", new JSONArray().fluentAdd(
                object("line", "明细").fluentPut("properties", new JSONArray().fluentAdd(quantity).fluentAdd(unknown))));
        JSONArray properties = context(definition).full("business", "line").getJSONObject("object")
                .getJSONArray("properties");
        assertEquals(2, properties.getJSONObject(0).getIntValue("scale"));
        assertEquals("升", properties.getJSONObject(0).getString("unit"));
        assertTrue(!properties.getJSONObject(1).containsKey("scale"));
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
                new OntologyContextPolicy().filter(JSONObject.parseObject((String) call.getArgument(0)), roles));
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
