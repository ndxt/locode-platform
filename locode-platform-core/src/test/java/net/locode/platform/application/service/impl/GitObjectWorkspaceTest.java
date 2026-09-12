package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.WorkspaceArchive;
import net.locode.platform.application.vo.GitObjectVersion;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

class GitObjectWorkspaceTest {
    @TempDir Path root;

    private WorkspaceArchive.Prepared archive(String name, String content, String other) {
        JSONArray nodes = JSONArray.of(JSONObject.of("id", "folder", "type", "directory", "name", "设计"),
            JSONObject.of("id", "node-a", "type", "file", "fileType", "md", "docType", "requirement", "remoteId", "a", "name", name, "parentId", "folder"),
            JSONObject.of("id", "node-b", "type", "file", "fileType", "md", "docType", "requirement", "remoteId", "b", "name", "其他"));
        return WorkspaceArchive.prepare("app", JSONObject.of("version", 1, "applicationId", "app", "nodes", nodes),
            List.of(new WorkspaceArchive.Artifact("a", "md", name, "requirement", new JSONObject(), content),
                new WorkspaceArchive.Artifact("b", "md", "其他", "requirement", new JSONObject(), other)), Map.of(), false);
    }

    @Test
    void identityHistorySurvivesRenameAndRollbackKeepsOtherFilesAndValidIndex() throws Exception {
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
        config.setRepoDir(root.resolve("repos").toString()); properties.setApp(config);
        GitRepoManagerImpl gitManager = new GitRepoManagerImpl(properties);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setAppName("应用");
        app.setGitConfig(JSONObject.of("localBranch", "master"));
        Path first = Files.createDirectory(root.resolve("first"));
        WorkspaceArchive.write(first, archive("旧名称", "old", "keep"));
        Files.writeString(first.resolve("application.json"), "{}");
        String old = gitManager.createVersionCommit(app, first, "first").getString("commitId");
        Path second = Files.createDirectory(root.resolve("second"));
        WorkspaceArchive.write(second, archive("新名称", "new", "keep"));
        String renamed = gitManager.createVersionCommit(app, second, "rename").getString("commitId");
        Path third = Files.createDirectory(root.resolve("third"));
        WorkspaceArchive.write(third, archive("新名称", "new", "changed other"));
        String latest = gitManager.createVersionCommit(app, third, "other").getString("commitId");
        GitVersionServiceImpl service = new GitVersionServiceImpl();
        ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(apps.getObjectById("app")).thenReturn(app);
        ReflectionTestUtils.setField(service, "applicationInfoDao", apps);
        ReflectionTestUtils.setField(service, "gitRepoManager", gitManager);
        GitObjectVersion query = new GitObjectVersion(); query.setApplicationId("app"); query.setObjectId("a"); query.setObjectType("D");
        Assertions.assertEquals(List.of(renamed, old), service.getObjectHistory(query, 50).stream().map(GitObjectVersion::getCommitId).toList());
        query.setCommitId(old);
        Assertions.assertEquals("old", service.getObjectContentAtVersion(query).getContent());
        Assertions.assertTrue(service.diffObjectVersions(query, old, renamed).contains("新名称"));
        Path extracted = Files.createDirectory(root.resolve("extracted"));
        gitManager.exportCommit(app, old, extracted);
        Assertions.assertEquals("old", Files.readString(extracted.resolve("设计/旧名称.md")));
        Path repo = Path.of(gitManager.buildLocalRepoPath(app));
        try (Git git = Git.open(repo.toFile())) { Assertions.assertEquals(latest, git.getRepository().resolve("HEAD").name()); }
        service.rollbackObjectToVersion(query);
        WorkspaceArchive.Prepared restored = WorkspaceArchive.read(repo);
        Assertions.assertEquals("old", restored.contents().get("设计/新名称.md"));
        Assertions.assertEquals("changed other", restored.contents().get("其他.md"));
        Assertions.assertFalse(Files.exists(repo.resolve("设计/旧名称.md")));
        try (Git git = Git.open(repo.toFile())) { Assertions.assertTrue(git.status().call().isClean()); }
        WorkspaceVersionArtifacts drafts = Mockito.mock(WorkspaceVersionArtifacts.class);
        Mockito.when(drafts.export("app", false)).thenReturn(archive("再次改名", "draft", "uncommitted other"));
        ReflectionTestUtils.setField(service, "versionArtifacts", drafts);
        service.commitObjectVersion(query);
        WorkspaceArchive.Prepared saved = WorkspaceArchive.read(repo);
        Assertions.assertEquals("draft", saved.contents().get("设计/再次改名.md"));
        Assertions.assertEquals("changed other", saved.contents().get("其他.md"));
        Assertions.assertFalse(Files.exists(repo.resolve("设计/新名称.md")));
    }
    private WorkspaceArchive.Prepared react(String module) {
        JSONObject draft = JSONObject.of("pageId", "react", "pageName", "React", "applicationId", "app",
            "pageDefinition", JSONObject.of("config", JSONObject.of("type", "react-page", "version", 2,
                "source", "export default () => null", "entry", "main.page.tsx", "modules", JSONObject.of(module, "export const value = 1"))));
        return WorkspaceArchive.prepare("app", JSONObject.of("version", 1, "applicationId", "app", "nodes", JSONArray.of(
            JSONObject.of("id", "react-node", "remoteId", "react", "type", "file", "fileType", "react-page", "name", "React"))),
            List.of(net.locode.platform.application.utils.WorkspaceArtifactCodec.encode("react-page", draft)), Map.of(), false);
    }

    @Test
    void singleObjectReplacementIncludesReactAuxiliarySourcesWithoutKeepingRemovedModules() throws Exception {
        GitObjectVersion query = new GitObjectVersion(); query.setApplicationId("app"); query.setObjectId("react"); query.setObjectType("P");
        WorkspaceArchive.Prepared merged = GitVersionServiceImpl.merge(react("./Old.tsx"), react("./parts/New.tsx"), query, true);
        WorkspaceArchive.write(root, merged);
        WorkspaceArchive.Prepared restored = WorkspaceArchive.read(root);
        Assertions.assertTrue(restored.contents().containsKey("React.modules/parts/New.tsx"));
        Assertions.assertFalse(restored.contents().containsKey("React.modules/Old.tsx"));
        Assertions.assertEquals("export const value = 1", restored.index().getJSONArray("artifacts").getJSONObject(0)
            .getJSONObject("metadata").getJSONObject("pageDefinition").getJSONObject("config").getJSONObject("modules").getString("./parts/New.tsx"));
    }
}
