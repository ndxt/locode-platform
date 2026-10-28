package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportApplyManager.ObjectAction;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.utils.ProjectArchiveIO;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

class ProjectImportDraftSourceTest {
    @Test
    void externalRoleDescriptionsAreContextButProjectRolesAndExplicitPowersRemainImportCandidates() {
        for (String type : List.of("F", "D", "S")) {
            var role = ProjectImportDefinition.of("role", JSONObject.of("roleCode", "source-role"), "CURRENT", null, "PROJECT", null,
                    JSONObject.of("roleCode", "source-role", "roleType", type));
            Assertions.assertEquals(!"S".equals(type), ProjectImportDraftSource.externalRole(role));
            Assertions.assertEquals(!"S".equals(type), ProjectImportDraftSource.context(role));
        }
        var power = ProjectImportDefinition.of("role", JSONObject.of("roleCode", "public", "optApiId", "source-api"), "CURRENT", null, "PROJECT", null,
                JSONObject.of("roleCode", "public", "optApiId", "source-api", "powerType", "A"));
        Assertions.assertFalse(ProjectImportDraftSource.externalRole(power)); Assertions.assertFalse(ProjectImportDraftSource.context(power));
    }

    @Test
    void frozenFactsRoundTripFullKeysNullsCountersAndDigestAndIgnoreOnlyOperationId() {
        ProjectArchivePackage archive = archive(ProjectSnapshotRequest.SnapshotType.DRAFT);
        TypedKey source = key("page", "pageId", "page-react"), target = key("page", "pageId", "target-page");
        ProjectImportBindingIndex index = new ProjectImportBindingIndex(List.of(new Binding(source, target, "NEW", "W", null)));
        FrozenPlan plan = new FrozenPlan(null, "B".repeat(22), Long.MAX_VALUE - 1, 2L, archive, List.of(source), index,
                List.of(new ObjectAction(source, Decision.CREATE, "CREATED", null, false, null)), null, null, List.of());
        JSONObject saved = JSON.parseObject(JSON.toJSONString(plan.toFacts(), JSONWriter.Feature.WriteMapNullValue));
        FrozenPlan restored = FrozenPlan.fromFacts(saved, archive).withOperationId("O".repeat(22));
        Assertions.assertEquals(plan.digest(), restored.digest()); Assertions.assertEquals(Long.MAX_VALUE - 1, restored.expectedProjectRevision());
        Assertions.assertEquals(source, restored.actions().get(0).sourceKey()); Assertions.assertNull(restored.actions().get(0).expectedMapping());
        Assertions.assertTrue(saved.containsKey("targetDirectoryId")); Assertions.assertNull(saved.get("targetDirectoryId"));
        saved.put("expectedGeneration", "3"); Assertions.assertThrows(ObjectException.class, () -> FrozenPlan.fromFacts(saved, archive));
        JSONObject forged = plan.toFacts(); forged.getJSONArray("bindings").getJSONObject(0).getJSONObject("target").getJSONObject("key").put("pageId", "different-target");
        Assertions.assertThrows(ObjectException.class, () -> FrozenPlan.fromFacts(forged, archive));
        JSONObject rounded = plan.toFacts(); rounded.put("expectedProjectRevision", Long.MAX_VALUE - 1);
        Assertions.assertThrows(ObjectException.class, () -> FrozenPlan.fromFacts(rounded, archive));
    }

    @Test
    void ontologyDocumentsRemainFrozenAuxiliaryJsonInBothSnapshotTypes() {
        for (ProjectSnapshotRequest.SnapshotType type : ProjectSnapshotRequest.SnapshotType.values()) {
            ProjectArchivePackage archive = archive(type);
            String digest = archive.manifest().getString("contentDigest");
            TypedKey document = key("document", "docId", "ontology-draft");
            var original = ProjectArchiveIO.decodeDefinitions(archive).stream()
                    .filter(value -> document.key().equals(value.sourceKey())).findFirst().orElseThrow();
            var candidates = ProjectImportDraftSource.candidates(archive, keys(archive));
            var imported = candidates.stream().filter(value -> document.equals(value.sourceKey())).findFirst().orElseThrow();
            Assertions.assertEquals(original.body().getString("docContent"), imported.body().getString("docContent"));
            Assertions.assertNull(imported.version());
            Assertions.assertTrue(candidates.stream().noneMatch(value -> "ontology".equals(value.sourceKey().kind())));
            Assertions.assertEquals(digest, archive.manifest().getString("contentDigest"));
            Assertions.assertEquals(1, ProjectImportDraftSource.candidates(archive, List.of(document)).size());
            Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(archive, List.of(document, document)));
            Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(archive, List.of(key("document", "docId", "absent"))));
        }
    }

    @Test
    void currentFlowSourceDoesNotAcquireHistoryThroughAnExactVersionReference() {
        LoadedProject loaded = ProjectSnapshotManagerTest.mixed();
        JSONObject api = JSONObject.of("optApiId", "create-history", "applicationId", "app", "moduleId", "business", "dataOptDescJson", JSONObject.of("nodes",
                JSONArray.of(JSONObject.of("id", "call", "type", "createFlow", "callParams", JSONObject.of("flowCode", "approval", "optParams", JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowVersion", "value", "1")))))), "edges", new JSONArray()));
        loaded.definitions().add(new SnapshotDefinition("api", JSONObject.of("optApiId", "create-history"), "DRAFT", "0", "api", "PROJECT", api));
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(loaded,
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(net.locode.platform.application.utils.ProjectArchiveSupport.objectKey("api", JSONObject.of("optApiId", "create-history")))), "author");
        ProjectArchiveIO.validate(archive); List<TypedKey> selected = keys(archive);
        var candidates = ProjectImportDraftSource.candidates(archive, selected);
        Assertions.assertEquals(List.of("0"), candidates.stream().filter(value -> "flow".equals(value.sourceKey().kind())).map(ProjectImportDefinition::version).toList());
        AtomicReference<List<ProjectImportDefinition>> seen = new AtomicReference<>(); ProjectImportBindingVerifier actual = (app, user, definitions, bindings) -> { seen.set(definitions); return Map.of(); };
        var proof = ProjectImportDraftSource.withSourceEvidence(archive, selected, actual); proof.proveBindings(null, null, candidates, List.of());
        Assertions.assertEquals(Set.of("0"), seen.get().stream().filter(value -> "flow".equals(value.sourceKey().kind())).map(ProjectImportDefinition::version).collect(java.util.stream.Collectors.toSet()));
    }

    @Test
    void irrelevantResourceDescriptorsAreContextAndFormalTableHasNoPrivateDraftPromotion() {
        ProjectArchivePackage archive = archive(ProjectSnapshotRequest.SnapshotType.DRAFT); List<TypedKey> selected = keys(archive);
        List<ProjectImportDefinition> candidates = ProjectImportDraftSource.candidates(archive, selected);
        var filtered = ProjectImportDraftSource.forPreflight(candidates, new ProjectImportBindingIndex(List.of()));
        Assertions.assertTrue(filtered.stream().noneMatch(value -> Set.of("service", "catalog", "rule", "formula").contains(value.sourceKey().kind())));
        Assertions.assertTrue(filtered.stream().anyMatch(value -> "table".equals(value.sourceKey().kind()) && "FORMAL_BASELINE".equals(value.state())));
    }

    @Test
    void incompleteOntologyGroupAndUnrelatedFormalLineageNeverBlockCandidateSelection() {
        LoadedProject loaded = ProjectSnapshotManagerTest.mixed();
        JSONObject auxiliary = JSONObject.of("objects", new JSONArray(), "groupId", "group-a",
                "version", JSONObject.of("number", 99, "baseVersion", 98),
                "x-draft-revisions", JSONArray.of("source-history"), "x-design-review", JSONObject.of("status", "pending"));
        loaded.definitions().add(new SnapshotDefinition("document", JSONObject.of("docId", "ontology-group"), "CURRENT", null, "ontology", "PROJECT",
                JSONObject.of("docId", "ontology-group", "moduleId", "business", "docType", "ontology", "docName", "Group", "docContent", auxiliary.toJSONString())));
        loaded.definitions().stream().filter(value -> "ontology".equals(value.kind())).forEach(value -> value.body().remove("sourceDraftId"));
        for (ProjectSnapshotRequest.SnapshotType type : ProjectSnapshotRequest.SnapshotType.values()) {
            ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(loaded,
                    new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
            ProjectArchiveIO.validate(archive);
            var document = ProjectImportDraftSource.candidates(archive, keys(archive)).stream()
                    .filter(value -> key("document", "docId", "ontology-group").equals(value.sourceKey())).findFirst().orElseThrow();
            Assertions.assertEquals(auxiliary, JSON.parseObject(document.body().getString("docContent")));
        }
    }

    private static ProjectArchivePackage archive(ProjectSnapshotRequest.SnapshotType type) {
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(ProjectSnapshotManagerTest.mixed(), new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        ProjectArchiveIO.validate(archive); return archive;
    }
    private static TypedKey key(String kind, String field, String id) { return TypedKey.of(kind, JSONObject.of(field, id)); }
    private static List<TypedKey> keys(ProjectArchivePackage archive) { return archive.manifest().getJSONArray("objects").stream().map(value -> { JSONObject row = (JSONObject) value; return TypedKey.of(row.getJSONObject("objectKey").getString("kind"), row.getJSONObject("sourceKey")); }).toList(); }
}
