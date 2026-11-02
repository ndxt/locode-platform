package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportApplyManager.ObjectAction;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

class ProjectImportRetentionReportTest {
    @Test
    void sevenRetainedObjectsHaveThreeDistinctMeaningsWithoutChangingFrozenFacts() {
        FrozenPlan plan = plan(true); JSONObject before = plan.toFacts(); String digest = plan.digest();
        JSONObject report = ProjectImportRetentionReport.of(plan);
        Assertions.assertEquals(JSONObject.of("TARGET_CONFIG", 3, "EXISTING_RESOURCE", 2, "SOURCE_CONTEXT", 2), report.getJSONObject("counts"));
        Assertions.assertEquals(7, report.getJSONArray("objects").size());
        Assertions.assertEquals("OA", row(report, "APPLICATION_CONFIG").getString("name"));
        Assertions.assertEquals("workspace", row(report, "WORKSPACE_CONTAINER").getString("name"));
        Assertions.assertEquals("Public role", row(report, "EXISTING_EXTERNAL_ROLE").getString("name"));
        Assertions.assertEquals(key("module", "moduleId", "target-common"), row(report, "COMMON_MODULE").getJSONObject("targetKey"));
        Assertions.assertEquals(key("service", "serviceId", "target-database"), row(report, "EXISTING_SERVICE").getJSONObject("targetKey"));
        Assertions.assertEquals(key("role", "roleCode", "public"), row(report, "EXISTING_EXTERNAL_ROLE").getJSONObject("targetKey"));
        Assertions.assertEquals(JSONObject.of("kind", "resource-binding", "key", JSONObject.of("applicationId", "app", "resourceId", "service")),
                row(report, "RESOURCE_BINDING_CONTEXT").getJSONObject("sourceKey"));
        for (String reason : List.of("APPLICATION_CONFIG", "WORKSPACE_CONTAINER", "RESOURCE_BINDING_CONTEXT", "FORMAL_ONTOLOGY_CONTEXT"))
            Assertions.assertFalse(row(report, reason).containsKey("targetKey"));
        Assertions.assertTrue(report.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .allMatch(value -> Set.of("category", "reason", "sourceKey", "name", "targetKey").containsAll(value.keySet())));
        Assertions.assertEquals(before, plan.toFacts()); Assertions.assertEquals(digest, plan.digest());
        row(report, "APPLICATION_CONFIG").getJSONObject("sourceKey").getJSONObject("key").put("applicationId", "client-display-change");
        Assertions.assertEquals(before, plan.toFacts());
        Assertions.assertEquals("app", row(ProjectImportRetentionReport.of(plan), "APPLICATION_CONFIG").getJSONObject("sourceKey").getJSONObject("key").getString("applicationId"));
        Assertions.assertEquals(8, plan.actions().size(), "The ordinary ontology document remains a separate non-retained action");
    }

    @Test
    void anUnboundSharedDescriptorIsSourceContextInsteadOfClaimingAnExistingTarget() {
        JSONObject report = ProjectImportRetentionReport.of(plan(false));
        Assertions.assertEquals(JSONObject.of("TARGET_CONFIG", 3, "EXISTING_RESOURCE", 0, "SOURCE_CONTEXT", 4), report.getJSONObject("counts"));
        List<JSONObject> unbound = report.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> "UNBOUND_RESOURCE_CONTEXT".equals(value.getString("reason"))).toList();
        Assertions.assertEquals(2, unbound.size()); Assertions.assertTrue(unbound.stream().noneMatch(value -> value.containsKey("targetKey")));
    }

    @Test
    void nonRetainedActionsDoNotAppearInAnyRetentionCategory() {
        FrozenPlan original = plan(true);
        FrozenPlan plan = new FrozenPlan(null, original.expectedProjectIdentity(), original.expectedProjectRevision(), original.expectedGeneration(),
                original.archive(), original.selectedObjectKeys(), original.bindings(),
                original.actions().stream().map(action -> new ObjectAction(action.sourceKey(), Decision.SKIP, null, null, false, null)).toList(), null, null, List.of());
        Assertions.assertEquals(JSONObject.of("counts", JSONObject.of("TARGET_CONFIG", 0, "EXISTING_RESOURCE", 0, "SOURCE_CONTEXT", 0), "objects", new JSONArray()),
                ProjectImportRetentionReport.of(plan));
    }

    @Test
    void operationSummaryRemainsSmallForTenThousandRetainedDecisions() {
        FrozenPlan original = plan(false); List<TypedKey> keys = new ArrayList<>();
        for (int i = 0; i < 10000; i++) keys.add(typed("service", "serviceId", "unbound-service-" + i));
        FrozenPlan plan = new FrozenPlan(null, original.expectedProjectIdentity(), original.expectedProjectRevision(), original.expectedGeneration(), original.archive(),
                keys, new ProjectImportBindingIndex(List.of()), keys.stream().map(key -> new ObjectAction(key, Decision.KEEP_TARGET, null, null, false, null)).toList(), null, null, List.of());
        JSONObject summary = ProjectImportRetentionReport.summaryOf(plan);
        Assertions.assertEquals(JSONObject.of("TARGET_CONFIG", 0, "EXISTING_RESOURCE", 0, "SOURCE_CONTEXT", 10000), summary.getJSONObject("counts"));
        Assertions.assertEquals(Set.of("counts"), summary.keySet());
        Assertions.assertTrue(summary.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 128);
    }

    private static FrozenPlan plan(boolean bindResources) {
        LoadedProject source = ProjectSnapshotManagerTest.mixed();
        source.definitions().stream().filter(value -> "module".equals(value.kind()) && "app_common".equals(value.sourceKey().getString("moduleId")))
                .forEach(value -> value.body().put("moduleType", "C"));
        source.definitions().add(new SnapshotDefinition("role", JSONObject.of("roleCode", "public"), "CURRENT", null, null, "TENANT",
                JSONObject.of("roleCode", "public", "roleName", "Public role", "roleType", "D", "topUnit", "tenant")));
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(source, new ProjectSnapshotRequest(
                ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        List<TypedKey> keys = List.of(typed("application", "applicationId", "app"), typed("document", "docId", "workspace-document"),
                typed("module", "moduleId", "app_common"), typed("service", "serviceId", "service"), typed("role", "roleCode", "public"),
                TypedKey.of("resource-binding", JSONObject.of("applicationId", "app", "resourceId", "service")), typed("ontology", "ontologyId", "ontology"),
                typed("document", "docId", "ontology-draft"));
        List<Binding> bindings = new ArrayList<>();
        bindings.add(new Binding(keys.get(2), typed("module", "moduleId", "target-common"), "EXISTING", "W", "a".repeat(64)));
        if (bindResources) {
            bindings.add(new Binding(keys.get(3), typed("service", "serviceId", "target-database"), "RESOURCE", "R", "b".repeat(64)));
            bindings.add(new Binding(keys.get(4), typed("role", "roleCode", "public"), "EXISTING", "R", "c".repeat(64)));
        }
        List<ObjectAction> actions = keys.stream().map(key -> new ObjectAction(key, key.equals(keys.get(7)) ? Decision.REUSE : Decision.KEEP_TARGET, null, null, false, null)).toList();
        return new FrozenPlan(null, "T".repeat(22), 1L, 0L, archive, keys, new ProjectImportBindingIndex(bindings), actions, null, null, List.of());
    }

    private static JSONObject row(JSONObject report, String reason) {
        return report.getJSONArray("objects").stream().map(value -> (JSONObject) value).filter(value -> reason.equals(value.getString("reason"))).findFirst().orElseThrow();
    }
    private static TypedKey typed(String kind, String field, String value) { return TypedKey.of(kind, JSONObject.of(field, value)); }
    private static JSONObject key(String kind, String field, String value) { return JSONObject.of("kind", kind, "key", JSONObject.of(field, value)); }
}
