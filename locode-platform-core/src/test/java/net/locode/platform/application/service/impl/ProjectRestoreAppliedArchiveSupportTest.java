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
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

class ProjectRestoreAppliedArchiveSupportTest {
    @Test
    void compressedEvidencePreservesMultiMegabyteNativeContentAndNullFactsThroughDurableJson() throws IOException {
        ProjectArchivePackage original = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740994L,
                "原生文本\n" + "native application metadata\n".repeat(160000));
        ApplicationVersionOperation operation = operation(original, true);
        String persisted = JSON.toJSONString(operation.getCheckpointJson(), JSONWriter.Feature.WriteMapNullValue);
        operation.setCheckpointJson(JSON.parseObject(persisted));
        ProjectArchivePackage restored = ProjectRestoreAppliedArchiveSupport.read(operation);
        Map<String, byte[]> before = ProjectArchiveIO.versionTreeFiles(original), after = ProjectArchiveIO.versionTreeFiles(restored);
        Assertions.assertEquals(before.keySet(), after.keySet()); before.forEach((path, bytes) -> Assertions.assertArrayEquals(bytes, after.get(path)));
        long rawBytes = before.values().stream().mapToLong(bytes -> bytes.length).sum();
        Assertions.assertTrue(rawBytes > (4L << 20));
        Assertions.assertTrue(persisted.getBytes(StandardCharsets.UTF_8).length < rawBytes / 5);
        Assertions.assertEquals(Set.of("zipBase64", "treeDigest"), frozen(operation).keySet());
        Assertions.assertEquals(treeDigest(before), frozen(operation).getString("treeDigest"));
        Assertions.assertArrayEquals(ProjectArchiveIO.writeVersionZip(original),
                Base64.getDecoder().decode(frozen(operation).getString("zipBase64")));
        JSONObject nativeBody = JSON.parseObject(after.get(".locode/application.json"));
        Assertions.assertTrue(nativeBody.containsKey("logoFileId")); Assertions.assertNull(nativeBody.get("logoFileId"));
        Assertions.assertTrue(after.get(ProjectArchiveIO.MANIFEST_PATH).length > 0);
    }

    @Test
    void rejectsMismatchedScopeCountersCaptureContentAndEvidenceDigest() {
        ProjectArchivePackage archive = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740994L, "Original");
        for (Consumer<ApplicationVersionOperation> corrupt : List.<Consumer<ApplicationVersionOperation>>of(
                value -> value.setApplicationId("different"), value -> value.setTopUnit("different"), value -> value.setProjectIdentity("Z".repeat(22)),
                value -> value.setExpectedRevision(1L), value -> value.setExpectedGeneration(1L),
                value -> value.setOperationPhase("PREPARED"), value -> value.setOperationPhase("ARTIFACT_READY"),
                value -> value.getResultJson().put("changed", false), value -> value.getResultJson().put("appliedRevision", 9007199254740994L),
                value -> value.getResultJson().put("appliedGeneration", "9"), value -> value.getResultJson().put("appliedGeneration", "08"),
                value -> value.getResultJson().put("projectRevision", "1"), value -> value.getResultJson().put("generation", "9"),
                value -> value.getResultJson().put("restoreContentDigest", "a".repeat(64)),
                value -> value.getCheckpointJson().put("restoreContentDigest", "a".repeat(64)),
                value -> value.getCheckpointJson().put("restoreCaptureRevision", "1"), value -> value.getCheckpointJson().put("dbApplied", false),
                value -> value.getCheckpointJson().put("appliedRevision", "1"), value -> value.getCheckpointJson().put("generation", "9"),
                value -> frozen(value).put("treeDigest", "a".repeat(64)), value -> frozen(value).put("treeDigest", 1),
                value -> frozen(value).remove("treeDigest"), value -> frozen(value).put("zipBase64", JSONObject.of("not", "zip")),
                value -> frozen(value).remove("zipBase64"), value -> frozen(value).put("unexpected", true))) {
            ApplicationVersionOperation operation = operation(archive, true); corrupt.accept(operation);
            Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(operation));
        }
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "not-base64!", "AA=A", "AA==\n", " AA==", "AA== ", "AB==", "\uD800"})
    void rejectsMalformedOrNonCanonicalBase64(String encoded) {
        ApplicationVersionOperation operation = operation(archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 21L, "Original"), true);
        frozen(operation).put("zipBase64", encoded);
        Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(operation));
    }

    @Test
    void rejectsNonZipTruncationAndChangedCompressedBytes() throws IOException {
        ProjectArchivePackage archive = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 21L, "Original");
        ApplicationVersionOperation original = operation(archive, true);
        byte[] validZip = Base64.getDecoder().decode(frozen(original).getString("zipBase64"));
        byte[] changedZip = zip(new TreeMap<>(ProjectArchiveIO.versionTreeFiles(archive)));
        ByteBuffer localHeader = ByteBuffer.wrap(changedZip).order(ByteOrder.LITTLE_ENDIAN);
        Assertions.assertEquals(0x04034b50, localHeader.getInt(0));
        int payloadOffset = 30 + Short.toUnsignedInt(localHeader.getShort(26)) + Short.toUnsignedInt(localHeader.getShort(28));
        // Reserved DEFLATE block type: damage compressed content rather than an optional ZIP field.
        changedZip[payloadOffset] = (byte) ((changedZip[payloadOffset] & ~6) | 6);
        for (byte[] invalidZip : List.of(new byte[]{1, 2, 3}, Arrays.copyOf(validZip, validZip.length - 16), changedZip)) {
            ApplicationVersionOperation operation = operation(archive, true);
            frozen(operation).put("zipBase64", Base64.getEncoder().encodeToString(invalidZip));
            Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(operation));
        }
    }

    @Test
    void recomputedTreeDigestCannotBypassNativeArchiveValidation() throws IOException {
        ProjectArchivePackage archive = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740993L, "Original");
        ApplicationVersionOperation unchanged = operation(archive, false);
        Map<String, byte[]> tree = new TreeMap<>(ProjectArchiveIO.versionTreeFiles(archive));
        String nativeText = new String(tree.get(".locode/application.json"), StandardCharsets.UTF_8);
        tree.put(".locode/application.json", nativeText.replace("Original", "Corrupted").getBytes(StandardCharsets.UTF_8));
        frozen(unchanged).put("zipBase64", Base64.getEncoder().encodeToString(zip(tree)));
        frozen(unchanged).put("treeDigest", treeDigest(tree));
        Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(unchanged));
    }

    @Test
    void replacementZipWithItsCorrectTreeDigestStillMustMatchOperationScope() throws IOException {
        ProjectArchivePackage original = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 21L, "Original");
        ProjectArchivePackage replacement = archive("different-app", "different-tenant", "Z".repeat(22), 21L, "Original");
        ApplicationVersionOperation operation = operation(original, true);
        frozen(operation).put("zipBase64", Base64.getEncoder().encodeToString(ProjectArchiveIO.writeVersionZip(replacement)));
        frozen(operation).put("treeDigest", treeDigest(ProjectArchiveIO.versionTreeFiles(replacement)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectRestoreAppliedArchiveSupport.read(operation));
    }

    @Test
    void noChangePreservesExactCountersBeyondJavaScriptIntegerPrecision() {
        ProjectArchivePackage archive = archive("actual-app", "actual-tenant", "ABCDEFGHIJKLMNOPQRSTUV", 9007199254740993L, "Original");
        ApplicationVersionOperation unchanged = operation(archive, false);
        Assertions.assertEquals("9007199254740993", ProjectRestoreAppliedArchiveSupport.read(unchanged).manifest().getString("captureRevision"));
        Assertions.assertEquals("7", unchanged.getResultJson().get("appliedGeneration"));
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
        ProjectArchiveIO.validateVersionArchive(archive); return archive;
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

    private static String treeDigest(Map<String, byte[]> tree) {
        Map<String, String> hashes = new TreeMap<>(); tree.forEach((path, bytes) -> hashes.put(path, ProjectArchiveSupport.sha256(bytes)));
        return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(hashes));
    }

    private static byte[] zip(Map<String, byte[]> files) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8)) {
            for (Map.Entry<String, byte[]> file : files.entrySet()) {
                ZipEntry entry = new ZipEntry(file.getKey()); entry.setTime(0);
                zip.putNextEntry(entry); zip.write(file.getValue()); zip.closeEntry();
            }
        }
        return output.toByteArray();
    }
}
