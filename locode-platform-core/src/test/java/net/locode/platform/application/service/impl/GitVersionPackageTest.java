package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.dircache.DirCache;
import org.eclipse.jgit.dircache.DirCacheBuilder;
import org.eclipse.jgit.dircache.DirCacheEntry;
import org.eclipse.jgit.lib.*;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;

class GitVersionPackageTest {
    @TempDir Path temporary;
    private GitRepoManagerImpl manager() {
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
        config.setRepoDir(temporary.resolve("repos").toString()); properties.setApp(config);
        return new GitRepoManagerImpl(properties);
    }
    private ApplicationInfo app() {
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("SourceA"); app.setAppName("测试应用"); app.setTopUnit("TenantA");
        app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV");
        app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity()));
        return app;
    }
    private byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }

    static Map<String, byte[]> nativeFiles(String content, String path, String snapshotType) throws Exception {
        ProjectArchivePackage original = ProjectArchiveIO.readDirectory(Path.of(GitVersionPackageTest.class.getResource("/project-version-v2/full-package").toURI()));
        JSONObject manifest = original.manifest();
        Map<String, byte[]> files = new LinkedHashMap<>(original.files());
        String oldPath = "资料/计划.md.json";
        JSONObject body = JSON.parseObject(files.remove(oldPath)); body.put("docContent", content);
        files.put(path, body.toJSONString(JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8));
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject file = (JSONObject) value; if (oldPath.equals(file.getString("path"))) file.put("path", path);
        }
        for (Object value : manifest.getJSONArray("objects")) for (Object definitionValue : ((JSONObject) value).getJSONArray("definitions")) {
            JSONObject definition = (JSONObject) definitionValue;
            if ("RELEASE".equals(snapshotType) && "DRAFT".equals(definition.getString("state"))) definition.put("state", "PUBLISHED");
            for (Object locationValue : definition.getJSONArray("locations")) {
                JSONObject location = (JSONObject) locationValue; if (oldPath.equals(location.getString("path"))) location.put("path", path);
            }
        }
        manifest.put("snapshotType", snapshotType);
        return ProjectArchiveIO.treeFiles(ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)));
    }

    static Map<String, byte[]> developmentVersionFiles(String content, boolean rawConfiguration, boolean missingDependency) throws Exception {
        ProjectArchivePackage original = ProjectArchiveIO.readTree(nativeFiles(content, "资料/计划.md.json", "DRAFT"));
        JSONObject manifest = original.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(original.files());
        if (rawConfiguration) {
            JSONObject application = JSON.parseObject(files.get(".locode/application.json"));
            application.put("appSetUp", JSONObject.of("loginPage", "legacy-login", "customSettings",
                    JSONObject.of("enabled", false, "label", "原配置", "optional", null), "i18n", true));
            files.put(".locode/application.json", application.toJSONString(JSONWriter.Feature.PrettyFormat,
                    JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8));
        }
        if (missingDependency) {
            JSONObject from = ProjectArchiveSupport.objectKey("document", JSONObject.of("docId", "doc-plan"));
            manifest.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", from,
                    "toObjectKey", ProjectArchiveSupport.objectKey("api", JSONObject.of("optApiId", "missing-api")),
                    "referencePath", "$.docContent.api", "dependencyType", "PROJECT", "required", true));
            manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "DEPENDENCY_MISSING",
                    "severity", "WARN", "message", "Unresolved development reference", "objectKey", from,
                    "referencePath", "$.docContent.api"));
        }
        ProjectArchivePackage version = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        return ProjectArchiveIO.treeFiles(version);
    }

    @Test
    void gitRejectsUnlistedFilesInTheReservedStaticDirectory() throws Exception {
        GitRepoManagerImpl manager = manager();
        ApplicationInfo app = app();
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        Map<String, byte[]> files = new LinkedHashMap<>(nativeFiles("正文", "资料/计划.md.json", "DRAFT"));
        files.put(ProjectArchiveLayout.STATIC_PREFIX + "unlisted.bin", new byte[]{(byte) 0xff});
        String commit = seedRepositoryCommit(app, Path.of(manager.buildLocalRepoPath(app)), branch, null, files);
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, commit));
    }

    @ParameterizedTest
    @CsvSource({"development,DRAFT", "release,RELEASE"})
    void gitTreesFreezeStaticAssetsAndRemoveMissingFilesOnlyFromTheNewCommit(String branch, String type) throws Exception {
        GitRepoManagerImpl manager = manager();
        ApplicationInfo app = app();
        String fixture = "RELEASE".equals(type) ? "release-package" : "full-package";
        ProjectArchivePackage baseline = ProjectArchiveIO.readDirectory(
                Path.of(getClass().getResource("/project-version-v2/" + fixture).toURI()));
        String replacedPath = ProjectArchiveLayout.STATIC_PREFIX + "images/logo.png";
        String removedPath = ProjectArchiveLayout.STATIC_PREFIX + "templates/template.bin";
        byte[] oldBytes = {(byte) 0x89, 0x50, 0x4e, 0x47};
        byte[] newBytes = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x01};
        byte[] removed = {(byte) 0xff};
        Map<String, byte[]> firstFiles = new LinkedHashMap<>(baseline.files());
        firstFiles.put(replacedPath, oldBytes);
        firstFiles.put(removedPath, removed);
        String first = manager.createSnapshotCommit(app, treeWithFiles(baseline.manifest(), firstFiles),
                branch, null, "0000000000000000000001", "first").getString("commitId");
        Map<String, byte[]> secondFiles = new LinkedHashMap<>(baseline.files());
        secondFiles.put(replacedPath, newBytes);
        String second = manager.createSnapshotCommit(app, treeWithFiles(baseline.manifest(), secondFiles),
                branch, first, "0000000000000000000002", "second").getString("commitId");

        Map<String, byte[]> historical = manager.readCommit(app, first);
        Map<String, byte[]> current = manager.readCommit(app, second);
        Assertions.assertArrayEquals(oldBytes, historical.get(replacedPath));
        Assertions.assertArrayEquals(removed, historical.get(removedPath));
        Assertions.assertArrayEquals(newBytes, current.get(replacedPath));
        Assertions.assertFalse(current.containsKey(removedPath));
        Assertions.assertNotEquals(ProjectArchiveIO.readTree(historical).manifest().getString("contentDigest"),
                ProjectArchiveIO.readTree(current).manifest().getString("contentDigest"));
    }

    private static Map<String, byte[]> treeWithFiles(JSONObject manifest, Map<String, byte[]> files) {
        manifest.put("files", ProjectArchiveSupport.fileInventory(files));
        return ProjectArchiveIO.treeFiles(ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)));
    }

    @Test
    void developmentGitVersionsPreserveTheCompleteApplicationSetupWithoutRequiringRuntimeReadiness() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app(); String branch = "development";
        Map<String, byte[]> files = developmentVersionFiles("正文", true, false);
        String commit = manager.createSnapshotCommit(app, files, branch, null, "0000000000000000000001", "backup").getString("commitId");
        Map<String, byte[]> stored = manager.readCommit(app, commit);
        Assertions.assertEquals(files.keySet(), stored.keySet());
        for (String path : files.keySet()) Assertions.assertArrayEquals(files.get(path), stored.get(path));
        JSONObject setup = JSON.parseObject(stored.get(".locode/application.json")).getJSONObject("appSetUp");
        Assertions.assertEquals("legacy-login", setup.getString("loginPage"));
        Assertions.assertEquals(Boolean.TRUE, setup.get("i18n"));
        Assertions.assertTrue(setup.getJSONObject("customSettings").containsKey("optional"));
        Assertions.assertEquals("FULL", manager.getCommits(app, branch, 100).getJSONObject(0).getString("packageScope"));
        Assertions.assertEquals(1, manager.getObjectHistory(app, branch, "document", "doc-plan", 100).getJSONArray("commits").size());
        var decoded = ProjectArchiveIO.decodeDefinitions(ProjectArchiveIO.readTree(stored));
        Assertions.assertEquals(setup, decoded.stream().filter(value -> "application".equals(value.objectKey().getString("kind")))
                .findFirst().orElseThrow().body().getJSONObject("appSetUp"));
    }

    @Test
    void developmentGitVersionsKeepUnresolvedDependencyFactsWithoutArchiveReadinessRules() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        Map<String, byte[]> files = developmentVersionFiles("正文", false, true);
        String commit = manager.createSnapshotCommit(app, files, "development", null, "0000000000000000000001", "backup").getString("commitId");
        Map<String, byte[]> stored = manager.readCommit(app, commit);
        ProjectArchivePackage version = ProjectArchiveIO.readTree(stored);
        Assertions.assertTrue(version.manifest().getJSONArray("dependencies").stream().anyMatch(value ->
                "missing-api".equals(((JSONObject) value).getJSONObject("toObjectKey").getString("portableKey"))));
        Assertions.assertEquals("WARN", version.manifest().getJSONObject("coverage").getJSONArray("diagnostics")
                .getJSONObject(version.manifest().getJSONObject("coverage").getJSONArray("diagnostics").size() - 1).getString("severity"));
        Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(version).isEmpty());
        Assertions.assertEquals(version.manifest(), ProjectArchiveIO.readTree(stored).manifest());
        Assertions.assertEquals(1, manager.getCommits(app, "development", 100).size());
    }

    @Test
    void releaseGitTreesPreserveFormalBodiesAndEditorErrorMetadataWithoutArchiveReadinessRules() throws Exception {
        Map<String, byte[]> files = new LinkedHashMap<>(developmentVersionFiles("正文", true, true));
        JSONObject manifest = JSON.parseObject(files.get(ProjectArchiveIO.MANIFEST_PATH)); manifest.put("snapshotType", "RELEASE");
        manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "STORED_EDITOR_FACT",
                "severity", "ERROR", "message", "Retained source metadata"));
        for (Object value : manifest.getJSONArray("objects")) for (Object definitionValue : ((JSONObject) value).getJSONArray("definitions")) {
            JSONObject definition = (JSONObject) definitionValue;
            if ("DRAFT".equals(definition.getString("state"))) definition.put("state", "PUBLISHED");
        }
        manifest.put("contentDigest", ProjectArchiveSupport.contentDigest(manifest));
        files.put(ProjectArchiveIO.MANIFEST_PATH, manifest.toJSONString(JSONWriter.Feature.PrettyFormat,
                JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8));
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String commit = manager.createSnapshotCommit(app, files, "release", null,
                "0000000000000000000001", "release").getString("commitId");
        Map<String, byte[]> stored = manager.readCommit(app, commit);
        for (String path : files.keySet()) Assertions.assertArrayEquals(files.get(path), stored.get(path));
        ProjectArchivePackage version = ProjectArchiveIO.readTree(stored);
        Assertions.assertEquals("RELEASE", version.manifest().getString("snapshotType"));
        Assertions.assertEquals("ERROR", version.manifest().getJSONObject("coverage").getJSONArray("diagnostics")
                .getJSONObject(version.manifest().getJSONObject("coverage").getJSONArray("diagnostics").size() - 1).getString("severity"));
        Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(version).isEmpty());
        Assertions.assertEquals(version.manifest(), ProjectArchiveIO.readTree(stored).manifest());
        Assertions.assertEquals(commit, manager.getRepositoryStatus(app, "release").getString("head"));
    }

    @Test
    void keepsIdePathsAndReadsFixedCommitWithoutChangingRepository() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        JSONObject first = manager.createSnapshotCommit(app, nativeFiles("正文", "设计/子目录/需求.md.json", "DRAFT"), branch, null, "0000000000000000000001", "first");
        String oldId = first.getString("commitId");
        JSONObject next = manager.createSnapshotCommit(app, nativeFiles("新正文", "设计/新需求.md.json", "DRAFT"), branch, oldId, "0000000000000000000002", "second");
        String nextId = next.getString("commitId");
        Path repo = Path.of(manager.buildLocalRepoPath(app));
        Assertions.assertTrue(repo.startsWith(temporary.resolve("repos")));
        Assertions.assertFalse(repo.toString().contains("custom project"));
        try (Git git = Git.open(repo.toFile())) {
            Assertions.assertTrue(git.getRepository().isBare());
            String beforeHead = git.getRepository().getFullBranch();
            Assertions.assertEquals("正文", JSON.parseObject(manager.readCommit(app, oldId).get("设计/子目录/需求.md.json")).getString("docContent"));
            Assertions.assertFalse(manager.readCommit(app, nextId).containsKey("设计/子目录/需求.md.json"));
            Assertions.assertEquals(2, manager.getCommits(app, branch, 100).size());
            Assertions.assertEquals(3, manager.getDiff(app, oldId, nextId).size());
            Assertions.assertEquals(beforeHead, git.getRepository().getFullBranch());
            Assertions.assertEquals(nextId, manager.getRepositoryStatus(app, branch).getString("head"));
            Assertions.assertFalse(java.nio.file.Files.exists(repo.resolve("index")));
        }
    }

    @Test
    void retryReusesExactOperationButStaleHeadCannotOverwriteNewCommit() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app(); String branch = "development";
        Map<String, byte[]> files = nativeFiles("正文", "资料/计划.md.json", "DRAFT");
        JSONObject first = manager.createSnapshotCommit(app, files, branch, null, "0000000000000000000001", "first");
        JSONObject repeated = manager.createSnapshotCommit(app, files, branch, null, "0000000000000000000001", "first");
        Assertions.assertTrue(repeated.getBooleanValue("reused"));
        Assertions.assertEquals(first.getString("commitId"), repeated.getString("commitId"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, files, branch, null,
                "0000000000000000000002", "second"));
        Assertions.assertEquals(1, manager.getCommits(app, branch, 100).size());
    }

    @Test
    void concurrentFirstWritersHaveOneWinnerAndNoPartialTree() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app(); String branch = "development";
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> first = executor.submit(() -> write(manager, app, start, "0000000000000000000001"));
            Future<Boolean> second = executor.submit(() -> write(manager, app, start, "0000000000000000000002"));
            start.countDown();
            Assertions.assertNotEquals(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
            Assertions.assertEquals(1, manager.getCommits(app, branch, 100).size());
            String commit = manager.getRepositoryStatus(app, branch).getString("head");
            Assertions.assertEquals(nativeFiles("正文", "资料/计划.md.json", "DRAFT").keySet(), manager.readCommit(app, commit).keySet());
        } finally { executor.shutdownNow(); }
    }
    private boolean write(GitRepoManagerImpl manager, ApplicationInfo app, CountDownLatch start, String operation) throws Exception {
        start.await();
        try { manager.createSnapshotCommit(app, nativeFiles(operation, "资料/计划.md.json", "DRAFT"), "development", null, operation, "save"); return true; }
        catch (ObjectException conflict) { return false; }
    }

    @Test
    void rejectsUnsafePathsAndShortShaBeforeSideEffects() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app(); String branch = "development";
        for (String path : new String[]{"../escape", "/absolute", ".git/config", ".GIT/config", "a\\b", "a:b", "a//b"})
            Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, Map.of(path, bytes("x")),
                    branch, null, "0000000000000000000001", "save"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, "deadbee"));
        Assertions.assertFalse(java.nio.file.Files.exists(Path.of(manager.buildLocalRepoPath(app))));
    }

    @Test
    void projectHistoryStopsAtTheFirstUnmanagedAncestorAndDoesNotExposeEarlierManagedCommits() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        Path repository = Path.of(manager.buildLocalRepoPath(app));
        Map<String, byte[]> nativeTree = nativeFiles("正文", "资料/计划.md.json", "DRAFT");
        String earlier = seedRepositoryCommit(app, repository, branch, null, nativeTree);
        String boundary = seedRepositoryCommit(app, repository, branch, earlier, Map.of("README.md", bytes("ordinary repository")));
        String first = seedRepositoryCommit(app, repository, branch, boundary, nativeTree);
        String latest = manager.createSnapshotCommit(app, nativeFiles("新正文", "资料/计划.md.json", "DRAFT"),
                branch, first, "0000000000000000000001", "changed").getString("commitId");
        var history = manager.getCommits(app, branch, 100);
        Assertions.assertEquals(2, history.size());
        Assertions.assertEquals(latest, history.getJSONObject(0).getString("commitId"));
        Assertions.assertEquals(first, history.getJSONObject(1).getString("commitId"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, boundary));
        try (Git git = Git.open(repository.toFile())) {
            Assertions.assertEquals(latest, git.getRepository().exactRef("refs/heads/" + branch).getObjectId().name());
        }
    }

    @Test
    void projectHistoryRejectsAnUnmanagedHeadAndAnAncestorWithACorruptManifest() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        Path repository = Path.of(manager.buildLocalRepoPath(app));
        String unmanaged = seedRepositoryCommit(app, repository, branch, null, Map.of("README.md", bytes("ordinary repository")));
        Assertions.assertThrows(ObjectException.class, () -> manager.getCommits(app, branch, 100));
        Map<String, byte[]> malformed = new LinkedHashMap<>(nativeFiles("正文", "资料/计划.md.json", "DRAFT"));
        malformed.put(ProjectArchiveIO.MANIFEST_PATH, bytes("{}"));
        String corrupt = seedRepositoryCommit(app, repository, branch, unmanaged, malformed);
        seedRepositoryCommit(app, repository, branch, corrupt, nativeFiles("新正文", "资料/计划.md.json", "DRAFT"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getCommits(app, branch, 100));
    }

    /** Raw fixture commits allow testing non-managed ancestry without weakening product write validation. */
    static String seedRepositoryCommit(ApplicationInfo app, Path directory, String branch, String parent, Map<String, byte[]> files) throws Exception {
        if (!Files.exists(directory)) {
            Files.createDirectories(directory);
            try (Git initialized = Git.init().setBare(true).setDirectory(directory.toFile()).call()) {
                StoredConfig stored = initialized.getRepository().getConfig(); stored.setString("locode", "project", "identity", app.getProjectIdentity());
                stored.setString("locode", "project", "applicationId", app.getApplicationId()); stored.setString("locode", "project", "topUnit", app.getTopUnit()); stored.save();
            }
        }
        try (Git git = Git.open(directory.toFile()); ObjectInserter inserter = git.getRepository().newObjectInserter()) {
            DirCache cache = DirCache.newInCore(); DirCacheBuilder builder = cache.builder();
            List<DirCacheEntry> entries = new ArrayList<>();
            for (Map.Entry<String, byte[]> file : files.entrySet()) {
                DirCacheEntry entry = new DirCacheEntry(file.getKey()); entry.setFileMode(FileMode.REGULAR_FILE);
                entry.setObjectId(inserter.insert(Constants.OBJ_BLOB, file.getValue())); entries.add(entry);
            }
            entries.sort((first, second) -> Arrays.compareUnsigned(first.getRawPath(), second.getRawPath()));
            for (DirCacheEntry entry : entries) builder.add(entry); builder.finish();
            CommitBuilder commit = new CommitBuilder(); commit.setTreeId(cache.writeTree(inserter));
            if (parent != null) commit.setParentId(ObjectId.fromString(parent));
            PersonIdent author = new PersonIdent("Fixture", "fixture@example.test");
            commit.setAuthor(author); commit.setCommitter(author); commit.setMessage("History boundary fixture\n");
            ObjectId id = inserter.insert(commit); inserter.flush();
            Ref previous = git.getRepository().exactRef("refs/heads/" + branch);
            RefUpdate update = git.getRepository().updateRef("refs/heads/" + branch);
            update.setExpectedOldObjectId(previous == null ? ObjectId.zeroId() : previous.getObjectId()); update.setNewObjectId(id);
            Assertions.assertTrue(Set.of(RefUpdate.Result.NEW, RefUpdate.Result.FAST_FORWARD, RefUpdate.Result.NO_CHANGE).contains(update.update()));
            return id.name();
        }
    }

    @Test
    void annotatedTagHasImmutableOperationEvidenceAndCannotBeReassigned() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String commit = manager.createSnapshotCommit(app, nativeFiles("已发布", "资料/计划.md.json", "RELEASE"),
                "release", null, "0000000000000000000001", "release").getString("commitId");
        JSONObject tag = manager.withRepositoryLock(app, () -> manager.createAnnotatedTag(app, "V1", commit, "0000000000000000000001", "first"));
        Assertions.assertTrue(tag.getBooleanValue("created"));
        JSONObject repeated = manager.createAnnotatedTag(app, "V1", commit, "0000000000000000000001", "first");
        Assertions.assertFalse(repeated.getBooleanValue("created"));
        Assertions.assertEquals(tag.getString("tagObjectId"), repeated.getString("tagObjectId"));
        Assertions.assertEquals("0000000000000000000001", manager.readTag(app, "V1").getString("operationId"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "V1", commit, "0000000000000000000002", "first"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "V1", commit, "0000000000000000000001", "changed"));
        Assertions.assertNull(manager.readTag(app, "missing"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "../invalid", commit, "0000000000000000000001", "first"));
        Assertions.assertEquals(commit, manager.readTag(app, "V1").getString("commitId"));
        Assertions.assertEquals(commit, manager.getRepositoryStatus(app, "release").getString("head"));
    }
}
