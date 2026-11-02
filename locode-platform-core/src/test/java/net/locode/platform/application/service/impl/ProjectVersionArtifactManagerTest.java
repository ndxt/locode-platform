package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayOutputStream;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

class ProjectVersionArtifactManagerTest {
    @TempDir Path temporary;
    private static final String OPERATION = "ABCDEFGHIJKLMNOPQRSTUV";
    private ProjectVersionArtifactManagerImpl store() {
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setRepoDir(temporary.toString()); properties.setApp(app); return new ProjectVersionArtifactManagerImpl(properties);
    }
    private Path path(String key) { return temporary.resolve("project-version-artifacts").resolve(key); }
    private ProjectArchivePackage archive() throws Exception {
        Path file = Path.of(getClass().getResource("/project-version-v2/full-package/manifest.json").toURI());
        return ProjectArchiveIO.readDirectory(file.getParent());
    }

    @Test void persistsAndReadsRealZipWithIdempotentSameOperationBytes() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        String key = store.write(OPERATION, "snapshot", archive); byte[] first = Files.readAllBytes(path(key));
        Assertions.assertEquals("operations/" + OPERATION + "/snapshot.zip", key);
        ProjectArchivePackage read = store.read(key, archive.manifest().getString("contentDigest"));
        Assertions.assertEquals(archive.manifest(), read.manifest());
        for (String file : archive.files().keySet()) Assertions.assertArrayEquals(archive.files().get(file), read.files().get(file));
        Assertions.assertEquals(key, store.write(OPERATION, "snapshot", archive));
        Assertions.assertArrayEquals(first, Files.readAllBytes(path(key)));
        try (var files = Files.list(path(key).getParent())) { Assertions.assertEquals(1, files.count()); }
    }

    @Test void allArtifactsFreezeNativeContentWithoutRunningBusinessValidation() throws Exception {
        ProjectArchivePackage source = archive(); JSONObject manifest = source.manifest();
        manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "DEVELOPMENT_NOT_READY", "severity", "ERROR", "message", "Unresolved reference"));
        ProjectArchivePackage archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, source.files()));
        ProjectVersionArtifactManagerImpl store = store(); String key = store.write(OPERATION, "snapshot", archive);
        Assertions.assertEquals(archive.manifest(), store.read(key, archive.manifest().getString("contentDigest")).manifest());
        for (String kind : List.of("release", "restore-source", "restore", "protection", "import")) {
            String versionKey = store.write(OPERATION, kind, archive);
            Assertions.assertEquals(archive.manifest(), store.read(versionKey, archive.manifest().getString("contentDigest")).manifest());
        }
    }

    @Test void sameOriginalArchiveCanRestoreMissingAndCorruptStorageButCannotReplaceAnotherManifest() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage original = archive();
        String key = store.write(OPERATION, "import", original);
        String digest = original.manifest().getString("contentDigest");
        Files.delete(path(key));
        store.restoreSameArchive(key, digest, original);
        Assertions.assertEquals(original.manifest(), store.read(key, digest).manifest());
        Files.writeString(path(key), "interrupted archive bytes");
        store.restoreSameArchive(key, digest, original);
        Assertions.assertEquals(original.manifest(), store.read(key, digest).manifest());
        byte[] frozen = Files.readAllBytes(path(key));
        JSONObject manifest = original.manifest(); manifest.put("createdBy", "another-capture");
        ProjectArchivePackage different = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, original.files()));
        Assertions.assertEquals(digest, different.manifest().getString("contentDigest"));
        Assertions.assertThrows(ObjectException.class, () -> store.restoreSameArchive(key, digest, different));
        Assertions.assertThrows(ObjectException.class, () -> store.restoreSameArchive(key, "0".repeat(64), original));
        Assertions.assertThrows(ObjectException.class, () -> store.restoreSameArchive("../outside.zip", digest, original));
        Assertions.assertArrayEquals(frozen, Files.readAllBytes(path(key)));
    }

    @Test void restoreSourceProtectionAndAppliedResultHaveIndependentImmutableArtifacts() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        String source = store.write(OPERATION, "restore-source", archive), protection = store.write(OPERATION, "protection", archive), result = store.write(OPERATION, "restore", archive);
        Assertions.assertEquals("operations/" + OPERATION + "/restore-source.zip", source);
        Assertions.assertNotEquals(source, protection); Assertions.assertNotEquals(source, result); Assertions.assertNotEquals(protection, result);
        for (String key : List.of(source, protection, result)) Assertions.assertEquals(archive.manifest(), store.read(key, archive.manifest().getString("contentDigest")).manifest());
        JSONObject manifest = archive.manifest(); manifest.put("captureRevision", "8"); ProjectArchivePackage differentEnvelope = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, archive.files()));
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "restore-source", differentEnvelope));
        Assertions.assertEquals(archive.manifest(), store.read(result, archive.manifest().getString("contentDigest")).manifest());
    }

    @Test void sameBusinessDigestWithDifferentFrozenManifestCannotOverwriteOriginalOperation() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        String key = store.write(OPERATION, "release", archive); byte[] first = Files.readAllBytes(path(key));
        JSONObject manifest = archive.manifest(); manifest.put("createdAt", "2030-01-01T00:00:00Z");
        manifest.put("createdBy", "other-capture"); manifest.put("captureRevision", "4");
        ProjectArchivePackage recaptured = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, archive.files()));
        Assertions.assertEquals(archive.manifest().getString("contentDigest"), recaptured.manifest().getString("contentDigest"));
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "release", recaptured));
        Assertions.assertArrayEquals(first, Files.readAllBytes(path(key)));
    }

    @Test void changedBusinessPayloadCannotOverwriteOriginalOperationAndWrongDigestCannotRead() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        String key = store.write(OPERATION, "import", archive); byte[] first = Files.readAllBytes(path(key));
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        JSONObject page = com.alibaba.fastjson2.JSON.parseObject(files.get("React/sample.page.tsx.json"));
        page.put("pageName", "Changed page name");
        files.put("React/sample.page.tsx.json", ProjectArchiveSupport.canonicalBytes(page));
        ProjectArchivePackage changed = ProjectArchiveIO.prepare(new ProjectArchivePackage(archive.manifest(), files));
        Assertions.assertNotEquals(archive.manifest().getString("contentDigest"), changed.manifest().getString("contentDigest"));
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "import", changed));
        Assertions.assertThrows(ObjectException.class, () -> store.read(key, "0".repeat(64)));
        Assertions.assertArrayEquals(first, Files.readAllBytes(path(key)));
    }

    @Test void validZipWithTamperedBodyFailsWholeArchiveCheckAndWritePreservesTheCorruptionForReview() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        String key = store.write(OPERATION, "restore", archive);
        Map<String, byte[]> tree = new LinkedHashMap<>(ProjectArchiveIO.treeFiles(archive));
        byte[] body = tree.get("React/sample.page.tsx.json").clone(); body[0] ^= 1; tree.put("React/sample.page.tsx.json", body);
        byte[] tampered = rawZip(tree); Files.write(path(key), tampered);
        Assertions.assertThrows(ObjectException.class, () -> store.read(key, archive.manifest().getString("contentDigest")));
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "restore", archive));
        Assertions.assertArrayEquals(tampered, Files.readAllBytes(path(key)));
    }

    @ParameterizedTest
    @ValueSource(strings = {"../outside.zip", "/outside.zip", "C:/outside.zip", "operations/../snapshot.zip",
        "operations/ABCDEFGHIJKLMNOPQRSTUV/../snapshot.zip", "operations/ABCDEFGHIJKLMNOPQRSTUV/unknown.zip",
        "operations/ABCDEFGHIJKLMNOPQRSTUV/SNAPSHOT.zip", "operations/ABCDEFGHIJKLMNOPQRSTUV/snapshot.zip/child",
        "operations/short/snapshot.zip", "operations\\ABCDEFGHIJKLMNOPQRSTUV\\snapshot.zip"})
    void invalidKeysCannotReadOrCreateOutsideControlledNamespace(String key) throws Exception {
        ProjectVersionArtifactManagerImpl store = store();
        Assertions.assertThrows(ObjectException.class, () -> store.read(key, "a".repeat(64)));
        Assertions.assertFalse(Files.exists(temporary.resolve("project-version-artifacts")));
    }

    @Test void invalidWriteInputsAndDigestAreRejectedBeforeCreatingAnyFiles() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        Assertions.assertThrows(ObjectException.class, () -> store.write("../" + OPERATION, "snapshot", archive));
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "../snapshot", archive));
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "export", archive));
        Assertions.assertThrows(ObjectException.class, () -> store.read("operations/" + OPERATION + "/snapshot.zip", null));
        Assertions.assertFalse(Files.exists(temporary.resolve("project-version-artifacts")));
    }

    @Test void absentNonRegularOversizedAndUnconfiguredArtifactsAreRejected() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); String key = "operations/" + OPERATION + "/protection.zip";
        Assertions.assertThrows(ObjectException.class, () -> store.read(key, "a".repeat(64)));
        Files.createDirectories(path(key));
        Assertions.assertThrows(ObjectException.class, () -> store.read(key, "a".repeat(64)));
        Files.delete(path(key));
        try (RandomAccessFile file = new RandomAccessFile(path(key).toFile(), "rw")) {
            file.setLength(ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes() + 1);
        }
        Assertions.assertThrows(ObjectException.class, () -> store.read(key, "a".repeat(64)));
        Assertions.assertThrows(ObjectException.class, () -> new ProjectVersionArtifactManagerImpl(new ApplicationProperties()).write(OPERATION, "snapshot", archive()));
    }

    @Test void concurrentSameOperationWritersUseOneFrozenArtifactWithoutTemporaryFiles() throws Exception {
        ProjectVersionArtifactManagerImpl store = store(); ProjectArchivePackage archive = archive();
        var pool = Executors.newFixedThreadPool(4);
        try {
            List<Callable<String>> calls = new ArrayList<>();
            for (int count = 0; count < 8; count++) calls.add(() -> store.write(OPERATION, "snapshot", archive));
            List<java.util.concurrent.Future<String>> results = pool.invokeAll(calls, 20, TimeUnit.SECONDS);
            for (var result : results) Assertions.assertEquals("operations/" + OPERATION + "/snapshot.zip", result.get(20, TimeUnit.SECONDS));
            String key = results.get(0).get();
            Assertions.assertEquals(archive.manifest(), store.read(key, archive.manifest().getString("contentDigest")).manifest());
            try (var files = Files.list(path(key).getParent())) { Assertions.assertEquals(List.of("snapshot.zip"), files.map(file -> file.getFileName().toString()).toList()); }
        } finally { pool.shutdownNow(); Assertions.assertTrue(pool.awaitTermination(20, TimeUnit.SECONDS)); }
    }

    /** 存储根目录内部的数据树不允许通过符号链接逃逸：project-version-artifacts 本身被替换为链接时必须拒绝。 */
    @Test void symlinkInsideStorageTreeIsRejected() throws Exception {
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setRepoDir(temporary.toString()); properties.setApp(app);
        Path escape = Files.createDirectories(temporary.resolve("escape"));
        createSymbolicLinkOrSkip(temporary.resolve("project-version-artifacts"), escape);
        ProjectVersionArtifactManagerImpl store = new ProjectVersionArtifactManagerImpl(properties);
        Assertions.assertThrows(ObjectException.class, () -> store.write(OPERATION, "snapshot", archive()));
    }

    /** 存储根目录自身经过符号链接到达（如 macOS 的 /var）是配置方职责，应当放行。 */
    @Test void repoDirReachedThroughSymbolicLinkIsAccepted() throws Exception {
        Path real = Files.createDirectories(temporary.resolve("real-storage"));
        createSymbolicLinkOrSkip(temporary.resolve("link-storage"), real);
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setRepoDir(temporary.resolve("link-storage").toString()); properties.setApp(app);
        ProjectVersionArtifactManagerImpl store = new ProjectVersionArtifactManagerImpl(properties);
        ProjectArchivePackage archive = archive();
        String key = store.write(OPERATION, "snapshot", archive);
        Assertions.assertTrue(Files.exists(real.resolve("project-version-artifacts").resolve(key)));
        Assertions.assertEquals(archive.manifest(), store.read(key, archive.manifest().getString("contentDigest")).manifest());
    }

    private byte[] rawZip(Map<String, byte[]> entries) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output)) {
            for (Map.Entry<String, byte[]> file : entries.entrySet()) { zip.putNextEntry(new ZipEntry(file.getKey())); zip.write(file.getValue()); zip.closeEntry(); }
        }
        return output.toByteArray();
    }
    private void createSymbolicLinkOrSkip(Path link, Path target) throws java.io.IOException {
        try {
            Files.createSymbolicLink(link, target);
        } catch (java.nio.file.FileSystemException failure) {
            String reason = failure.getReason();
            boolean privilegeMissing = "客户端没有所需的特权。".equals(reason)
                    || "A required privilege is not held by the client.".equals(reason);
            if (!System.getProperty("os.name", "").startsWith("Windows") || !privilegeMissing) throw failure;
            org.junit.jupiter.api.Assumptions.abort("Windows symbolic-link privilege missing at " + link + ": " + failure.getReason());
        } catch (UnsupportedOperationException failure) {
            org.junit.jupiter.api.Assumptions.abort("Test filesystem does not support symbolic links");
        }
    }

}
