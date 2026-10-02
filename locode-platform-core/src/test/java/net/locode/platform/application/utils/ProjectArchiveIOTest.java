package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

class ProjectArchiveIOTest {
    @TempDir Path temporary;

    private Path fixturePath(String name) throws Exception {
        return Path.of(getClass().getResource("/project-version-v2/" + name + "/project-manifest.json").toURI()).getParent();
    }

    private ProjectArchivePackage fixture(String name) throws Exception { return ProjectArchiveIO.readDirectory(fixturePath(name)); }

    private ProjectArchivePackage mutate(ProjectArchivePackage source, Consumer<JSONObject> change) {
        JSONObject manifest = source.manifest(); change.accept(manifest); return new ProjectArchivePackage(manifest, source.files());
    }

    private ProjectArchivePackage changeJson(ProjectArchivePackage source, String path, Consumer<JSONObject> change) {
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        JSONObject value = JSONObject.parseObject(new String(files.get(path), StandardCharsets.UTF_8)); change.accept(value);
        files.put(path, ProjectArchiveSupport.canonicalBytes(value)); return new ProjectArchivePackage(source.manifest(), files);
    }

    @ParameterizedTest
    @ValueSource(strings = {"full-package", "partial-package"})
    void readsS01FixturesAndRoundTripsTheActualWriter(String name) throws Exception {
        ProjectArchivePackage original = fixture(name);
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(original));
        Assertions.assertEquals(original.manifest(), read.manifest());
        Assertions.assertEquals(original.files().keySet(), read.files().keySet());
        for (String path : original.files().keySet()) Assertions.assertArrayEquals(original.files().get(path), read.files().get(path));
        Path output = temporary.resolve(name); ProjectArchiveIO.writeDirectory(output, original);
        Assertions.assertEquals(original.manifest(), ProjectArchiveIO.readDirectory(output).manifest());
        if ("full-package".equals(name)) Assertions.assertTrue(Files.isDirectory(output.resolve("workspace/空目录")));
    }

    @Test
    void restoresRealReactCodecShapeAndOwnedModules() throws Exception {
        ProjectArchivePackage archive = fixture("full-package");
        JSONObject restored = ProjectArchiveIO.decodeArtifact(archive, JSONObject.of("kind", "page", "portableKey", "page-react"), "DRAFT", "0");
        JSONObject config = restored.getJSONObject("pageDefinition").getJSONObject("config");
        Assertions.assertEquals("react-page", config.getString("type"));
        Assertions.assertEquals(new String(archive.files().get("workspace/React/sample.page.tsx"), StandardCharsets.UTF_8), config.getString("source"));
        Assertions.assertTrue(config.getJSONObject("modules").getString("main.tsx").contains("'api-query'"));
        Assertions.assertFalse(archive.manifest().containsKey("token"));
    }

    @Test
    void roundTripsRealPageAndEmptyMarkdownThroughTheWriter() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        JSONObject page = JSONObject.of("pageId", "page-main", "pageName", "类别", "moduleId", "business",
                "pageDefinition", JSONObject.of("body", JSONObject.of("component", "Container"), "futureView", "api-query"),
                "dataStructure", JSONObject.of("state", JSONObject.of("value", 7)), "futureMetadata", true);
        JSONObject markdown = JSONObject.of("docId", "doc-plan", "docName", "计划", "docType", "plan", "docContent", "", "futureMetadata", 9);
        source = addCodec(source, "page-main", WorkspaceArtifactCodec.encode("page", page), "workspace/请假类别/类别.page.json");
        source = addCodec(source, "doc-plan", WorkspaceArtifactCodec.encode("md", markdown), "workspace/资料/计划.md");
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(source));
        Assertions.assertEquals(page, ProjectArchiveIO.decodeArtifact(read, JSONObject.of("kind", "page", "portableKey", "page-main"), "DRAFT", "0"));
        Assertions.assertEquals(markdown, ProjectArchiveIO.decodeArtifact(read, JSONObject.of("kind", "document", "portableKey", "doc-plan"), "CURRENT", null));
    }

    @Test
    void originalSourceModuleAndMarkdownCrlfBytesSurviveTheWriter() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        JSONObject markdown = JSONObject.of("docId", "doc-plan", "docName", "计划", "docType", "plan", "docContent", "# 计划\r\n第一行\r\n");
        source = addCodec(source, "doc-plan", WorkspaceArtifactCodec.encode("md", markdown), "workspace/资料/计划.md");
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        for (String path : java.util.List.of("workspace/React/sample.page.tsx", "workspace/React/sample.modules/main.tsx")) {
            files.put(path, new String(files.get(path), StandardCharsets.UTF_8).replace("\n", "\r\n").getBytes(StandardCharsets.UTF_8));
        }
        ProjectArchivePackage frozen = ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files));
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(frozen));
        for (String path : files.keySet()) Assertions.assertArrayEquals(files.get(path), read.files().get(path));
        Assertions.assertEquals(markdown, ProjectArchiveIO.decodeArtifact(read, JSONObject.of("kind", "document", "portableKey", "doc-plan"), "CURRENT", null));
        JSONObject config = ProjectArchiveIO.decodeArtifact(read, JSONObject.of("kind", "page", "portableKey", "page-react"), "DRAFT", "0").getJSONObject("pageDefinition").getJSONObject("config");
        Assertions.assertTrue(config.getString("source").contains("\r\n"));
        Assertions.assertTrue(config.getJSONObject("modules").getString("main.tsx").contains("\r\n"));
        Assertions.assertNotEquals(source.manifest().getString("contentDigest"), read.manifest().getString("contentDigest"));
    }

    private ProjectArchivePackage addCodec(ProjectArchivePackage source, String portableKey, WorkspaceArtifact artifact, String bodyPath) {
        JSONObject manifest = source.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        JSONObject index = JSONObject.parseObject(new String(files.get(".locode/artifact-index.json"), StandardCharsets.UTF_8));
        JSONArray entries = index.getJSONArray("entries"); int entryIndex = entries.size();
        entries.add(JSONObject.of("remoteId", artifact.remoteId(), "fileType", artifact.fileType(), "name", artifact.name(), "docType", artifact.docType(), "metadata", artifact.metadata()));
        files.put(".locode/artifact-index.json", ProjectArchiveSupport.canonicalBytes(index)); files.put(bodyPath, artifact.content().getBytes(StandardCharsets.UTF_8));
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            if (portableKey.equals(object.getJSONObject("objectKey").getString("portableKey"))) {
                JSONObject definition = object.getJSONArray("definitions").getJSONObject(0);
                definition.getJSONArray("locations").add(JSONObject.of("path", ".locode/artifact-index.json", "role", "METADATA", "pointer", "/entries/" + entryIndex));
            }
        }
        return ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
    }

    @Test
    void scopeDigestAndWideCompositeIdentitiesSurvive() throws Exception {
        ProjectArchivePackage full = fixture("full-package"), partial = fixture("partial-package");
        Assertions.assertNotEquals(full.manifest().getString("contentDigest"), partial.manifest().getString("contentDigest"));
        JSONObject directory = full.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> "directory".equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow();
        Assertions.assertEquals(160, directory.getJSONObject("sourceKey").getString("id").length());
        Assertions.assertEquals(71, directory.getJSONObject("objectKey").getString("portableKey").length());
    }

    @Test
    void rejectsTamperedBytesAndBusinessDigestWithoutRepairingReads() throws Exception {
        ProjectArchivePackage original = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(original.files());
        files.get("workspace/React/sample.page.tsx")[0] ^= 1;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(new ProjectArchivePackage(original.manifest(), files)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(mutate(original, m -> m.put("contentDigest", "0".repeat(64)))));
    }

    @ParameterizedTest
    @ValueSource(strings = {"../outside.json", "/outside.json", "C:/outside.json", ".git/config", "workspace/../outside.json", "workspace/CON.txt", "workspace/a\\b.json"})
    void rejectsUnsafeZipPathsBeforeReadingAnyBusinessContent(String path) throws Exception {
        byte[] zip = rawZip(Map.of(path, new byte[0]));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip));
    }

    @Test
    void rejectsUnknownTypesSourceAliasesAndScopeStateConflicts() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.put("formatVersion", 1))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").getJSONObject(0).getJSONObject("objectKey").put("kind", "user"))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").getJSONObject(0).put("sourceKey", JSONObject.of("id", "api-cycle")))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.put("snapshotType", "RELEASE"))));
        ProjectArchivePackage unknown = changeJson(source, ".locode/workspace.json", w -> w.getJSONArray("nodes").getJSONObject(11).put("fileType", "react"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(unknown));
    }

    @Test
    void rejectsMissingDependencyExactVersionDuplicateObjectAndDefinition() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("dependencies").getJSONObject(0).put("toObjectKey", JSONObject.of("kind", "api", "portableKey", "missing")))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> {
            m.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", JSONObject.of("kind", "api", "portableKey", "api-query"),
                "toObjectKey", JSONObject.of("kind", "flow", "portableKey", "flow-main"), "referencePath", "/normalizedBindings/flow",
                "dependencyType", "PROJECT", "required", true, "version", "99"));
        })));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").add(m.getJSONArray("objects").getJSONObject(0)))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> {
            JSONArray definitions = m.getJSONArray("objects").getJSONObject(0).getJSONArray("definitions"); definitions.add(definitions.getJSONObject(0));
        })));
    }

    @Test
    void nativeReceiptVersionsArePreservedWithoutPretendingTheyAreArtifactVersions() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        ProjectArchivePackage frozen = ProjectArchiveIO.prepare(mutate(source, m -> {
            JSONObject owner = JSONObject.of("kind", "ontology", "portableKey", "ontology-project");
            for (String kind : java.util.List.of("table", "api", "flow")) {
                String id = "table".equals(kind) ? "table-category" : "api".equals(kind) ? "api-query" : "flow-main";
                String version = "table".equals(kind) ? "a".repeat(32) : "api".equals(kind) ? "1700000000000" : "1";
                m.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", owner, "toObjectKey", JSONObject.of("kind", kind, "portableKey", id),
                    "referencePath", "/normalizedBindings/" + kind, "dependencyType", "PROJECT", "required", true, "version", version));
            }
        }));
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(frozen));
        Assertions.assertEquals(frozen.manifest().getJSONArray("dependencies"), read.manifest().getJSONArray("dependencies"));
        Assertions.assertTrue(read.manifest().getJSONArray("dependencies").stream().anyMatch(value -> "1700000000000".equals(((JSONObject) value).getString("version"))));
        Assertions.assertTrue(read.manifest().getJSONArray("dependencies").stream().anyMatch(value -> "a".repeat(32).equals(((JSONObject) value).getString("version"))));
        Assertions.assertEquals(frozen.manifest().getString("contentDigest"), read.manifest().getString("contentDigest"));
    }

    @Test
    void rejectsExtraFilesDirectoryEntriesAndCaseCollisions() throws Exception {
        ProjectArchivePackage source = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(source.files()); files.put("workspace/unowned.md", new byte[0]);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
        Map<String, byte[]> entries = allEntries(source); entries.put("workspace/unowned/", new byte[0]);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(rawZip(entries)));
        entries.remove("workspace/unowned/"); entries.put(".locode/APPLICATION.JSON", entries.get(".locode/application.json"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(rawZip(entries)));
    }

    @Test
    void rejectsInvalidPointersAndInvalidUtf8() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").getJSONObject(0)
                .getJSONArray("definitions").getJSONObject(0).getJSONArray("locations").getJSONObject(0).put("pointer", "/bad~2"))));
        Map<String, byte[]> files = new LinkedHashMap<>(source.files()); files.put("workspace/React/sample.page.tsx", new byte[]{(byte) 0xff});
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
    }

    @Test
    void preflightRejectsSecretsOnlineReceiptsErrorsAndDuplicateJsonKeys() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertTrue(ProjectArchiveIO.preflight(source).valid());
        ProjectArchivePackage unsafe = changeJson(source, ".locode/application.json", application -> application.put("gitConfig", JSONObject.of("tokenCiphertext", "synthetic-test-value")));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(unsafe));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source, ".locode/workspace.json", w -> w.put("workspaceSync", new JSONObject()))));
        ProjectArchivePackage diagnosticError = mutate(source, m -> m.getJSONObject("coverage").getJSONArray("diagnostics")
                .add(JSONObject.of("code", "MISSING_BODY", "severity", "ERROR", "message", "Synthetic test diagnostic")));
        Assertions.assertFalse(ProjectArchiveIO.preflight(diagnosticError).valid());
        Map<String, byte[]> entries = allEntries(source);
        entries.put(ProjectArchiveIO.MANIFEST_PATH, new String(entries.get(ProjectArchiveIO.MANIFEST_PATH), StandardCharsets.UTF_8)
                .replace("\"formatVersion\":2", "\"formatVersion\":2,\"formatVersion\":2").getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(rawZip(entries)));
    }

    @Test
    void rejectsCentralDirectorySymlinksEncryptionAndZip64() throws Exception {
        byte[] normal = ProjectArchiveIO.writeZip(fixture("partial-package"));
        int central = signature(normal, 0x02014b50), end = signature(normal, 0x06054b50);
        byte[] link = normal.clone(); ByteBuffer.wrap(link).order(ByteOrder.LITTLE_ENDIAN).putInt(central + 38, 0xa000 << 16);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(link));
        byte[] encrypted = normal.clone(); encrypted[central + 8] |= 1;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(encrypted));
        byte[] zip64 = normal.clone(); zip64[end + 10] = (byte) 0xff; zip64[end + 11] = (byte) 0xff;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip64));
    }

    @Test
    void enforcesCompressedFileTotalAndCountLimitsAndLeavesDestinationUntouched() throws Exception {
        ProjectArchivePackage source = fixture("partial-package"); byte[] zip = ProjectArchiveIO.writeZip(source);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(1, 32L << 20, 256L << 20, 10000)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(64L << 20, 8, 256L << 20, 10000)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(64L << 20, 32L << 20, 100, 10000)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(64L << 20, 32L << 20, 256L << 20, 1)));
        Path sentinel = temporary.resolve("keep.txt"); Files.writeString(sentinel, "keep");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.writeDirectory(temporary, source)); Assertions.assertEquals("keep", Files.readString(sentinel));
        Assertions.assertEquals(1, Files.list(temporary).count());
    }

    @Test
    void workspaceUsesTypedIdsAndAllowsUnknownDocumentTypes() {
        JSONArray nodes = JSONArray.of(JSONObject.of("id", "p", "type", "file", "fileType", "page", "name", "Page", "remoteId", "same"),
                JSONObject.of("id", "a", "type", "file", "fileType", "api", "name", "Api", "remoteId", "same"));
        Assertions.assertEquals(2, WorkspaceFilePaths.paths(nodes).size());
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("document", JSONObject.of("docId", "d", "docName", "自定义", "docType", "future-custom-type", "docContent", "{}"));
        Assertions.assertEquals("future-custom-type", artifact.docType());
    }

    private Map<String, byte[]> allEntries(ProjectArchivePackage source) {
        Map<String, byte[]> result = new LinkedHashMap<>(source.files()); result.put(ProjectArchiveIO.MANIFEST_PATH, ProjectArchiveSupport.canonicalBytes(source.manifest())); return result;
    }

    private byte[] rawZip(Map<String, byte[]> entries) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            for (Map.Entry<String, byte[]> value : entries.entrySet()) { zip.putNextEntry(new ZipEntry(value.getKey())); zip.write(value.getValue()); zip.closeEntry(); }
        }
        return bytes.toByteArray();
    }

    private int signature(byte[] bytes, int value) {
        ByteBuffer buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        for (int index = 0; index <= bytes.length - 4; index++) if (buffer.getInt(index) == value) return index;
        throw new AssertionError("ZIP signature missing");
    }
}
