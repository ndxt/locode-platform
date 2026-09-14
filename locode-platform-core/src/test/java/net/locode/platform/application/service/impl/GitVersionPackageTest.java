package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

class GitVersionPackageTest {
    @TempDir Path temporary;

    @Test
    void preservesWorkspacePathsAndRemovesFilesAbsentFromNextVersion() throws Exception {
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
        config.setRepoDir(temporary.resolve("repos").toString()); properties.setApp(config);
        GitRepoManagerImpl manager = new GitRepoManagerImpl(properties);
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("app"); app.setAppName("测试应用");
        app.setGitConfig(JSONObject.of("localBranch", "master"));
        Path source = Files.createDirectories(temporary.resolve("package"));
        Files.createDirectories(source.resolve("设计/子目录"));
        Files.writeString(source.resolve("设计/子目录/需求.md"), "正文");
        Files.writeString(source.resolve("application.json"), "{}");
        JSONObject first = manager.createVersionCommit(app, source, "first");
        Path repo = Path.of(manager.buildLocalRepoPath(app));
        Assertions.assertEquals("正文", Files.readString(repo.resolve("设计/子目录/需求.md")));
        Assertions.assertFalse(Files.exists(repo.resolve("需求.md")));
        Files.delete(source.resolve("设计/子目录/需求.md"));
        Files.writeString(source.resolve("设计/新需求.md"), "新正文");
        JSONObject next = manager.createVersionCommit(app, source, "second");
        Assertions.assertNotEquals(first.getString("commitId"), next.getString("commitId"));
        Assertions.assertFalse(Files.exists(repo.resolve("设计/子目录/需求.md")));
        Assertions.assertEquals("新正文", Files.readString(repo.resolve("设计/新需求.md")));
        try (Git git = Git.open(repo.toFile())) { Assertions.assertTrue(git.status().call().isClean()); }
    }
}
