package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Map;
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
        app.setApplicationId("../custom project"); app.setAppName("测试应用");
        app.setProjectIdentity("0123456789abcdefghijAB");
        app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity()));
        return app;
    }
    private byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }

    @Test
    void keepsIdePathsAndReadsFixedCommitWithoutChangingRepository() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String branch = app.getGitConfig().getString("developmentBranch");
        JSONObject first = manager.createSnapshotCommit(app, Map.of("workspace/设计/子目录/需求.md", bytes("正文"),
                "project-manifest.json", bytes("{}")), branch, null, "0000000000000000000001", "first");
        String oldId = first.getString("commitId");
        JSONObject next = manager.createSnapshotCommit(app, Map.of("workspace/设计/新需求.md", bytes("新正文"),
                "project-manifest.json", bytes("{}")), branch, oldId, "0000000000000000000002", "second");
        String nextId = next.getString("commitId");
        Path repo = Path.of(manager.buildLocalRepoPath(app));
        Assertions.assertTrue(repo.startsWith(temporary.resolve("repos")));
        Assertions.assertFalse(repo.toString().contains("custom project"));
        try (Git git = Git.open(repo.toFile())) {
            Assertions.assertTrue(git.getRepository().isBare());
            String beforeHead = git.getRepository().getFullBranch();
            Assertions.assertEquals("正文", new String(manager.readCommit(app, oldId).get("workspace/设计/子目录/需求.md"), StandardCharsets.UTF_8));
            Assertions.assertFalse(manager.readCommit(app, nextId).containsKey("workspace/设计/子目录/需求.md"));
            Assertions.assertEquals(2, manager.getCommits(app, branch, 100).size());
            Assertions.assertEquals(2, manager.getDiff(app, oldId, nextId).size());
            Assertions.assertEquals(beforeHead, git.getRepository().getFullBranch());
            Assertions.assertEquals(nextId, manager.getRepositoryStatus(app, branch).getString("head"));
            Assertions.assertFalse(java.nio.file.Files.exists(repo.resolve("index")));
        }
    }

    @Test
    void retryReusesExactOperationButStaleHeadCannotOverwriteNewCommit() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app(); String branch = "development";
        Map<String, byte[]> files = Map.of("project-manifest.json", bytes("{}"));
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
            Assertions.assertEquals(1, manager.readCommit(app, commit).size());
        } finally { executor.shutdownNow(); }
    }
    private boolean write(GitRepoManagerImpl manager, ApplicationInfo app, CountDownLatch start, String operation) throws Exception {
        start.await();
        try { manager.createSnapshotCommit(app, Map.of("project-manifest.json", bytes(operation)), "development", null, operation, "save"); return true; }
        catch (ObjectException conflict) { return false; }
    }

    @Test
    void rejectsUnsafePathsAndShortShaBeforeSideEffects() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app(); String branch = "development";
        for (String path : new String[]{"../escape", "/absolute", ".git/config", "workspace/.GIT/config", "a\\b", "a:b", "a//b"})
            Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, Map.of(path, bytes("x")),
                    branch, null, "0000000000000000000001", "save"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, "deadbee"));
        Assertions.assertFalse(java.nio.file.Files.exists(Path.of(manager.buildLocalRepoPath(app))));
    }

    @Test
    void annotatedTagHasImmutableOperationEvidenceAndCannotBeReassigned() throws Exception {
        GitRepoManagerImpl manager = manager(); ApplicationInfo app = app();
        String commit = manager.createSnapshotCommit(app, Map.of("project-manifest.json", bytes("{}")),
                "release", null, "0000000000000000000001", "release").getString("commitId");
        JSONObject tag = manager.withRepositoryLock(app, () -> manager.createAnnotatedTag(app, "v/1", commit, "0000000000000000000001", "first"));
        Assertions.assertTrue(tag.getBooleanValue("created"));
        JSONObject repeated = manager.createAnnotatedTag(app, "v/1", commit, "0000000000000000000001", "first");
        Assertions.assertFalse(repeated.getBooleanValue("created"));
        Assertions.assertEquals(tag.getString("tagObjectId"), repeated.getString("tagObjectId"));
        Assertions.assertEquals("0000000000000000000001", manager.readTag(app, "v/1").getString("operationId"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "v/1", commit, "0000000000000000000002", "first"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "v/1", commit, "0000000000000000000001", "changed"));
        Assertions.assertNull(manager.readTag(app, "missing"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "../invalid", commit, "0000000000000000000001", "first"));
        Assertions.assertEquals(commit, manager.readTag(app, "v/1").getString("commitId"));
        Assertions.assertEquals(commit, manager.getRepositoryStatus(app, "release").getString("head"));
    }
}
