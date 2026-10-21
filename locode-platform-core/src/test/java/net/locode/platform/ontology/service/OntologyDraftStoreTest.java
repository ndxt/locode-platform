package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.validation.ReferenceValidator;
import net.locode.platform.ontology.validation.SemanticGraphValidator;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

class OntologyDraftStoreTest {
    private JSONObject merge(JSONObject root, JSONObject groupA, JSONObject groupB) {
        OntologyDocumentStore documents = Mockito.mock(OntologyDocumentStore.class);
        Mockito.when(documents.listDocumentJsons("app", "module", "ontology"))
                .thenReturn(Map.of("", root, "b", groupB, "a", groupA));
        OntologyDraftStore store = new OntologyDraftStore();
        ReflectionTestUtils.setField(store, "documentManager", documents);
        return store.getMergedDraft("app", "module");
    }

    @Test
    void mergesSharedAndGroupPoliciesInStableOrderAndResolvesCrossGroupReferences() {
        JSONObject root = JSONObject.of("policies", JSONArray.of(JSONObject.of("id", "shared", "object", "order")));
        JSONObject a = JSONObject.of("objects", JSONArray.of(JSONObject.of("id", "order", "policyRefs", JSONArray.of("groupB"))),
                "policies", JSONArray.of(JSONObject.of("id", "groupA", "object", "order")));
        JSONObject b = JSONObject.of("policies", JSONArray.of(JSONObject.of("id", "groupB", "object", "order")),
                "actions", JSONArray.of(JSONObject.of("id", "readOrder", "target", "order", "security", JSONObject.of("policy", "groupA"))));
        JSONObject merged = merge(root, a, b);
        Assertions.assertEquals("shared", merged.getJSONArray("policies").getJSONObject(0).getString("id"));
        Assertions.assertEquals("groupA", merged.getJSONArray("policies").getJSONObject(1).getString("id"));
        Assertions.assertEquals("groupB", merged.getJSONArray("policies").getJSONObject(2).getString("id"));
        Assertions.assertTrue(new ReferenceValidator().validate(merged).isEmpty());
    }

    @Test
    void duplicateGroupPolicyIsRetainedAndReportedInsteadOfOverwritten() {
        JSONObject merged = merge(JSONObject.of("policies", JSONArray.of(JSONObject.of("id", "shared", "object", "missing"))),
                JSONObject.of("policies", JSONArray.of(JSONObject.of("id", "shared", "object", "missing"))), new JSONObject());
        Assertions.assertEquals(2, merged.getJSONArray("policies").size());
        Assertions.assertTrue(new SemanticGraphValidator().validate(merged).stream().anyMatch(d -> "ONT-SEM-001".equals(d.getCode())));
        Assertions.assertTrue(new ReferenceValidator().validate(merged).stream().anyMatch(d -> "ONT-REF-202".equals(d.getCode()) && "policies[1].object".equals(d.getPath())));
    }
    @Test
    void unreadableCollectionOnlySkipsItsOwnSourceAndNeverMutatesInputs() {
        JSONObject root = JSONObject.of("objects", JSONArray.of(JSONObject.of("id", "base")),
                "provenance", "unfinished");
        JSONObject broken = JSONObject.of("objects", "unfinished");
        JSONObject healthy = JSONObject.of("objects", JSONArray.of(JSONObject.of("id", "peer")),
                "provenance", JSONObject.of("objects", JSONObject.of("peer", JSONObject.of("status", "inferred"))));
        String rootBefore = root.toJSONString();
        String brokenBefore = broken.toJSONString();
        String healthyBefore = healthy.toJSONString();
        JSONObject merged = OntologyDraftStore.mergeDocuments(Map.of("", root, "a", broken, "b", healthy));
        Assertions.assertEquals(JSONArray.of("base", "peer"), new JSONArray(merged.getJSONArray("objects").stream()
                .map(value -> ((JSONObject) value).getString("id")).toList()));
        Assertions.assertTrue(merged.getJSONObject("provenance").getJSONObject("objects").containsKey("peer"));
        Assertions.assertEquals(rootBefore, root.toJSONString());
        Assertions.assertEquals(brokenBefore, broken.toJSONString());
        Assertions.assertEquals(healthyBefore, healthy.toJSONString());
        JSONObject rootBroken = JSONObject.of("objects", 42);
        JSONObject fromPeer = OntologyDraftStore.mergeDocuments(Map.of("", rootBroken, "b", healthy));
        Assertions.assertEquals("peer", fromPeer.getJSONArray("objects").getJSONObject(0).getString("id"));
    }

}
