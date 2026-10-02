package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Consumer;

class ProjectRestoreAppliedArchiveSupportTest {
    @Test
    void nativeTextTreePreservesEveryByteAndNullFactThroughDurableJsonBeyondTheMetadataLimit() {
        ProjectArchivePackage original = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740994L, "原生文本\n" + "x".repeat(300000));
        ApplicationVersionOperation operation = operation(original, true);
        operation.setCheckpointJson(JSON.parseObject(JSON.toJSONString(operation.getCheckpointJson(), JSONWriter.Feature.WriteMapNullValue)));
        ProjectArchivePackage restored = ProjectRestoreAppliedArchiveSupport.read(operation);
        Map<String, byte[]> before = ProjectArchiveIO.treeFiles(original), after = ProjectArchiveIO.treeFiles(restored);
        Assertions.assertEquals(before.keySet(), after.keySet()); before.forEach((path, bytes) -> Assertions.assertArrayEquals(bytes, after.get(path)));
        JSONObject nativeBody = JSON.parseObject(after.get(".locode/application.json"));
        Assertions.assertTrue(nativeBody.containsKey("logoFileId")); Assertions.assertNull(nativeBody.get("logoFileId"));
        Assertions.assertTrue(after.get(ProjectArchiveIO.MANIFEST_PATH).length > 0);
    }

    @Test
    void mismatchedScopeCountersMissingNativeTextAndAnyByteOrManifestChangeReject() {
        ProjectArchivePackage archive = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740994L, "Original");
        for (Consumer<ApplicationVersionOperation> corrupt : List.<Consumer<ApplicationVersionOperation>>of(
                value -> value.setApplicationId("different"), value -> value.setTopUnit("different"), value -> value.setProjectIdentity("Z".repeat(22)),
                value -> value.setExpectedRevision(1L), value -> value.setExpectedGeneration(1L),
                value -> value.getResultJson().put("changed", false), value -> value.getResultJson().put("appliedRevision", 9007199254740994L),
                value -> value.getCheckpointJson().put("restoreContentDigest", "a".repeat(64)),
                value -> frozen(value).getJSONObject("tree").remove(".locode/application.json"),
                value -> frozen(value).getJSONObject("tree").put(".locode/application.json", JSONObject.of("not", "native text")),
                value -> frozen(value).getJSONObject("tree").put(".locode/application.json", "changed bytes"),
                value -> frozen(value).getJSONObject("tree").put(ProjectArchiveIO.MANIFEST_PATH, "changed manifest"),
                value -> frozen(value).getJSONObject("tree").put(".locode/application.json", "\uD800"))) {
            ApplicationVersionOperation operation = operation(archive, true); corrupt.accept(operation);
            Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(operation));
        }
    }

    @Test
    void recomputedTreeDigestCannotBypassNativeArchiveValidationAndNoChangeUsesExactOriginalCounters() {
        ProjectArchivePackage archive = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740993L, "Original");
        ApplicationVersionOperation unchanged = operation(archive, false);
        Assertions.assertEquals("9007199254740993", ProjectRestoreAppliedArchiveSupport.read(unchanged).manifest().getString("captureRevision"));
        JSONObject tree = frozen(unchanged).getJSONObject("tree");
        tree.put(".locode/application.json", tree.getString(".locode/application.json").replace("Original", "Corrupted"));
        Map<String, String> hashes = new TreeMap<>(); tree.forEach((path, value) -> hashes.put(path, ProjectArchiveSupport.sha256(((String) value).getBytes(StandardCharsets.UTF_8))));
        frozen(unchanged).put("treeDigest", ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(hashes)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(unchanged));
    }

    static ProjectArchivePackage archive(String appId, String tenant, String identity, long revision, String description) {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(appId); app.setTopUnit(tenant); app.setProjectIdentity(identity); app.setProjectRevision(revision); app.setGeneration(7L);
        JSONObject tree = JSONObject.of("applicationId", appId, "nodes", new JSONArray(), "tombstones", new JSONArray());
        JSONObject application = JSONObject.of("applicationId", appId, "topUnit", tenant, "appName", "Native application", "applicationDesc", description, "logoFileId", null);
        String docId = ApplicationDocument.buildSingletonDocId(appId, "workspace");
        JSONObject document = JSONObject.of("docId", docId, "applicationId", appId, "docType", "workspace", "docContent", JSON.toJSONString(JSONObject.of("fileTree", tree), JSONWriter.Feature.WriteMapNullValue));
        List<SnapshotDefinition> definitions = List.of(new SnapshotDefinition("application", JSONObject.of("applicationId", appId), "CURRENT", null, null, "PROJECT", application),
                new SnapshotDefinition("document", JSONObject.of("docId", docId), "CURRENT", null, null, "PROJECT", document));
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(app, tree, definitions, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "original-author");
        ProjectArchiveIO.validate(archive); return archive;
    }

    static ApplicationVersionOperation operation(ProjectArchivePackage archive, boolean changed) {
        JSONObject manifest = archive.manifest(); long revision = Long.parseLong(manifest.getString("captureRevision"));
        ApplicationVersionOperation operation = new ApplicationVersionOperation(); operation.setApplicationId(manifest.getString("sourceApplicationId")); operation.setTopUnit(manifest.getString("sourceTopUnit")); operation.setProjectIdentity(manifest.getString("sourceProjectIdentity"));
        operation.setOperationType("RESTORE"); operation.setOperationPhase("DB_APPLIED"); operation.setOperationState("RUNNING"); operation.setExpectedRevision(changed ? revision - 1 : revision); operation.setExpectedGeneration(7L);
        JSONObject checkpoint = ProjectRestoreAppliedArchiveSupport.checkpoint(archive);
        String generation = changed ? "8" : "7"; checkpoint.put("dbApplied", true); checkpoint.put("appliedRevision", Long.toString(revision)); checkpoint.put("generation", generation);
        operation.setCheckpointJson(checkpoint); operation.setResultJson(JSONObject.of("changed", changed, "appliedRevision", Long.toString(revision), "appliedGeneration", generation, "projectRevision", Long.toString(revision), "generation", generation, "restoreContentDigest", manifest.getString("contentDigest"))); return operation;
    }
    private static JSONObject frozen(ApplicationVersionOperation operation) { return operation.getCheckpointJson().getJSONObject(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD); }
}
