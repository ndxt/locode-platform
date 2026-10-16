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
import net.locode.platform.application.service.ProjectImportApplyManager.OntologyShadow;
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
    void frozenFactsRoundTripFullKeysNullsCountersAndDigestAndIgnoreOnlyOperationId() {
        ProjectArchivePackage archive = archive(ProjectSnapshotRequest.SnapshotType.DRAFT);
        TypedKey source = key("page", "pageId", "page-react"), target = key("page", "pageId", "target-page");
        ProjectImportBindingIndex index = new ProjectImportBindingIndex(List.of(new Binding(source, target, "NEW", "W", null, Map.of())));
        FrozenPlan plan = new FrozenPlan(null, "B".repeat(22), Long.MAX_VALUE - 1, 2L, archive, List.of(source), index,
                List.of(new ObjectAction(source, Decision.CREATE, "CREATED", null, false, null)), List.of(), null, null);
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
    void releaseOntologyUsesActualFormalB0OnAssociatedDraftDocumentWithoutChangingNativeArchive() {
        ProjectArchivePackage archive = archive(ProjectSnapshotRequest.SnapshotType.RELEASE); String originalDigest = archive.manifest().getString("contentDigest");
        List<TypedKey> selected = keys(archive); OntologyShadow shadow = new OntologyShadow(key("ontology", "ontologyId", "ontology"), key("document", "docId", "ontology-draft"));
        String originalDoc = ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> shadow.documentSource().key().equals(value.sourceKey())).findFirst().orElseThrow().body().getString("docContent");
        String formal = ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> shadow.ontologySource().key().equals(value.sourceKey())).findFirst().orElseThrow().body().getString("definitionJson");
        var candidates = ProjectImportDraftSource.candidates(archive, selected, List.of(shadow));
        ProjectImportDefinition doc = candidates.stream().filter(value -> shadow.documentSource().equals(value.sourceKey())).findFirst().orElseThrow();
        Assertions.assertEquals(formal, doc.body().getString("docContent")); Assertions.assertNotEquals(originalDoc, doc.body().getString("docContent"));
        Assertions.assertTrue(doc.version().startsWith("ontology-shadow:")); Assertions.assertFalse(candidates.stream().anyMatch(value -> "ontology".equals(value.sourceKey().kind())));
        Assertions.assertEquals(originalDigest, archive.manifest().getString("contentDigest"));
        Assertions.assertEquals(originalDoc, ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> shadow.documentSource().key().equals(value.sourceKey())).findFirst().orElseThrow().body().getString("docContent"));
        Assertions.assertEquals(ProjectImportNativeTargetLoader.sourceDefinitionDigest(List.of(doc)), ProjectImportNativeTargetLoader.sourceDefinitionDigest(ProjectImportDraftSource.candidates(archive, selected, List.of(shadow)).stream().filter(value -> shadow.documentSource().equals(value.sourceKey())).toList()));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(archive, selected, List.of()));
        List<TypedKey> missing = selected.stream().filter(value -> !value.equals(shadow.documentSource())).toList();
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(archive, missing, List.of(shadow)));
    }

    @Test
    void developmentOntologyKeepsD1AndDuplicateDocumentShadowIsRejected() {
        ProjectArchivePackage archive = archive(ProjectSnapshotRequest.SnapshotType.DRAFT); List<TypedKey> selected = keys(archive);
        OntologyShadow shadow = new OntologyShadow(key("ontology", "ontologyId", "ontology"), key("document", "docId", "ontology-draft"));
        var sourceDoc = ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> shadow.documentSource().key().equals(value.sourceKey())).findFirst().orElseThrow();
        var doc = ProjectImportDraftSource.candidates(archive, selected, List.of(shadow)).stream().filter(value -> shadow.documentSource().equals(value.sourceKey())).findFirst().orElseThrow();
        Assertions.assertEquals(sourceDoc.body().getString("docContent"), doc.body().getString("docContent")); Assertions.assertNull(doc.version());
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(archive, selected, List.of(shadow, shadow)));
    }

    @Test
    void exactNativeFlowHistoryIsProofEvidenceWhileOnlyCurrentDraftIsWriteCandidate() {
        LoadedProject loaded = ProjectSnapshotManagerTest.mixed();
        JSONObject api = JSONObject.of("optApiId", "create-history", "applicationId", "app", "moduleId", "business", "dataOptDescJson", JSONObject.of("nodes",
                JSONArray.of(JSONObject.of("id", "call", "type", "createFlow", "callParams", JSONObject.of("flowCode", "approval", "optParams", JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowVersion", "value", "1")))))), "edges", new JSONArray()));
        loaded.definitions().add(new SnapshotDefinition("api", JSONObject.of("optApiId", "create-history"), "DRAFT", "0", "api", "PROJECT", api));
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(loaded,
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(net.locode.platform.application.utils.ProjectArchiveSupport.objectKey("api", JSONObject.of("optApiId", "create-history")))), "author");
        ProjectArchiveIO.validate(archive); List<TypedKey> selected = keys(archive);
        var candidates = ProjectImportDraftSource.candidates(archive, selected, List.of());
        Assertions.assertEquals(List.of("0"), candidates.stream().filter(value -> "flow".equals(value.sourceKey().kind())).map(ProjectImportDefinition::version).toList());
        AtomicReference<List<ProjectImportDefinition>> seen = new AtomicReference<>(); ProjectImportBindingVerifier actual = (app, user, definitions, bindings) -> { seen.set(definitions); return Map.of(); };
        var proof = ProjectImportDraftSource.withSourceEvidence(archive, selected, List.of(), actual); proof.proveBindings(null, null, candidates, List.of());
        Assertions.assertEquals(Set.of("0", "1", "2"), seen.get().stream().filter(value -> "flow".equals(value.sourceKey().kind())).map(ProjectImportDefinition::version).collect(java.util.stream.Collectors.toSet()));
        ProjectImportDefinition historical = seen.get().stream().filter(value -> "flow".equals(value.sourceKey().kind()) && "1".equals(value.version())).findFirst().orElseThrow();
        Assertions.assertEquals("PUBLISHED", historical.state()); Assertions.assertEquals(1, historical.body().getJSONArray("nodeList").getJSONObject(0).getIntValue("flowVersion"));
    }

    @Test
    void irrelevantResourceDescriptorsAreContextAndFormalTableHasNoPrivateDraftPromotion() {
        ProjectArchivePackage archive = archive(ProjectSnapshotRequest.SnapshotType.DRAFT); List<TypedKey> selected = keys(archive);
        List<ProjectImportDefinition> candidates = ProjectImportDraftSource.candidates(archive, selected, List.of());
        var filtered = ProjectImportDraftSource.forPreflight(candidates, new ProjectImportBindingIndex(List.of()));
        Assertions.assertTrue(filtered.stream().noneMatch(value -> Set.of("service", "catalog", "rule", "formula").contains(value.sourceKey().kind())));
        Assertions.assertTrue(filtered.stream().anyMatch(value -> "table".equals(value.sourceKey().kind()) && "FORMAL_BASELINE".equals(value.state())));
        JSONObject body = JSONObject.of("version", JSONObject.of("number", 99, "baseVersion", 98), "x-draft-revisions", JSONArray.of("source-history"), "objects", new JSONArray());
        JSONObject cleaned = JSON.parseObject(ProjectImportDraftWriter.cleanOntologyDraft(body.toJSONString()));
        Assertions.assertFalse(cleaned.containsKey("x-draft-revisions")); Assertions.assertFalse(cleaned.getJSONObject("version").containsKey("baseVersion")); Assertions.assertEquals("draft", cleaned.getJSONObject("version").getString("state"));
        Assertions.assertEquals(99, body.getJSONObject("version").getIntValue("number"));
    }

    @Test
    void releaseGroupDocumentWithoutActualFormalAssociationIsAnErrorWhileCurrentDraftRemainsImportable() {
        LoadedProject loaded = ProjectSnapshotManagerTest.mixed();
        loaded.definitions().add(new SnapshotDefinition("document", JSONObject.of("docId", "ontology-group"), "CURRENT", null, "ontology", "PROJECT",
                JSONObject.of("docId", "ontology-group", "moduleId", "business", "docType", "ontology", "docName", "Group", "docContent", "{\"objects\":[],\"groupId\":\"group-a\"}")));
        ProjectArchivePackage release = new ProjectSnapshotManagerImpl().assemble(loaded, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        var shadow = new OntologyShadow(key("ontology", "ontologyId", "ontology"), key("document", "docId", "ontology-draft"));
        Assertions.assertEquals(List.of(key("document", "docId", "ontology-group")), ProjectImportDraftSource.unprovenReleaseOntologyDocuments(release, keys(release), List.of(shadow)));
        ObjectException error = Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(release, keys(release), List.of(shadow)));
        Assertions.assertEquals("RELEASE_ONTOLOGY_GROUP_UNPROVEN", ((JSONObject) error.getObjectData()).getString("code"));
        ProjectArchivePackage current = new ProjectSnapshotManagerImpl().assemble(loaded, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        Assertions.assertTrue(ProjectImportDraftSource.unprovenReleaseOntologyDocuments(current, keys(current), List.of(shadow)).isEmpty());
        Assertions.assertTrue(ProjectImportDraftSource.candidates(current, keys(current), List.of(shadow)).stream().anyMatch(value -> key("document", "docId", "ontology-group").equals(value.sourceKey())));
        loaded.definitions().stream().filter(value -> "ontology-draft".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow().body().put("moduleId", "app_common");
        ProjectArchivePackage badAssociation = new ProjectSnapshotManagerImpl().assemble(loaded, new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        ProjectArchiveIO.validate(badAssociation);
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportDraftSource.candidates(badAssociation, keys(badAssociation), List.of(shadow)));
    }

    private static ProjectArchivePackage archive(ProjectSnapshotRequest.SnapshotType type) {
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(ProjectSnapshotManagerTest.mixed(), new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        ProjectArchiveIO.validate(archive); return archive;
    }
    private static TypedKey key(String kind, String field, String id) { return TypedKey.of(kind, JSONObject.of(field, id)); }
    private static List<TypedKey> keys(ProjectArchivePackage archive) { return archive.manifest().getJSONArray("objects").stream().map(value -> { JSONObject row = (JSONObject) value; return TypedKey.of(row.getJSONObject("objectKey").getString("kind"), row.getJSONObject("sourceKey")); }).toList(); }
}
