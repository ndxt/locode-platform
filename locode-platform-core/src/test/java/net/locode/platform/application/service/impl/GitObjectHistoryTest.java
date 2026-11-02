package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

class GitObjectHistoryTest {
    private static final String PAGE_PATH = "请假类别/类别.page.json";
    private static final String DOCUMENT_PATH = "资料/计划.md.json";
    @TempDir Path temporary;
    private GitRepoManagerImpl manager;
    private ApplicationInfo app;
    private ProjectArchivePackage archive;
    private String branch;
    private String head;
    private int operation;

    @BeforeEach
    void setup() throws Exception {
        archive = ProjectArchiveIO.readDirectory(Path.of(getClass().getResource("/project-version-v2/full-package").toURI()));
        app = new ApplicationInfo(); app.setApplicationId(archive.manifest().getString("sourceApplicationId"));
        app.setTopUnit(archive.manifest().getString("sourceTopUnit"));
        app.setProjectIdentity(archive.manifest().getString("sourceProjectIdentity"));
        app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity()));
        branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
        config.setRepoDir(temporary.resolve("repos").toString()); properties.setApp(config);
        manager = new GitRepoManagerImpl(properties);
    }

    @Test
    void followsTypedObjectAcrossRenameAndOmitsUnrelatedProjectCommits() throws Exception {
        String first = commit("initial");
        change(DOCUMENT_PATH, "docContent", "unrelated one"); commit("document one");
        change(PAGE_PATH, "pageName", "new name"); String changed = commit("page change");
        change(DOCUMENT_PATH, "docContent", "unrelated two"); commit("document two");
        String movedPath = "请假类别/新名称.page.json";
        move(PAGE_PATH, movedPath); String moved = commit("page move");
        change(DOCUMENT_PATH, "docContent", "unrelated three"); String tip = commit("document three");
        Path repo = Path.of(manager.buildLocalRepoPath(app));
        try (Git git = Git.open(repo.toFile())) {
            String beforeHead = git.getRepository().getFullBranch();
            JSONObject history = manager.getObjectHistory(app, branch, "page", "page-main", 100);
            JSONArray commits = history.getJSONArray("commits");
            Assertions.assertEquals(tip, history.getString("head"));
            Assertions.assertEquals(3, commits.size());
            Assertions.assertEquals(moved, commits.getJSONObject(0).getString("commitId"));
            Assertions.assertEquals(movedPath, commits.getJSONObject(0).getString("path"));
            Assertions.assertEquals(changed, commits.getJSONObject(1).getString("commitId"));
            Assertions.assertEquals(PAGE_PATH, commits.getJSONObject(1).getString("path"));
            Assertions.assertEquals(first, commits.getJSONObject(2).getString("commitId"));
            Assertions.assertEquals("DRAFT", commits.getJSONObject(0).getString("state"));
            Assertions.assertEquals("0", commits.getJSONObject(0).getString("version"));
            Assertions.assertEquals(ProjectArchiveSupport.sha256(manager.readCommit(app, moved).get(movedPath)),
                    commits.getJSONObject(0).getString("sha256"));
            Assertions.assertEquals(beforeHead, git.getRepository().getFullBranch());
            Assertions.assertEquals(tip, manager.getRepositoryStatus(app, branch).getString("head"));
            Assertions.assertFalse(Files.exists(repo.resolve("index")));
        }
    }

    @Test
    void historyLimitCountsObjectChangesRatherThanRecentProjectCommits() throws Exception {
        String first = commit("initial");
        for (int index = 0; index < 4; index++) { change(DOCUMENT_PATH, "docContent", "unrelated " + index); commit("document " + index); }
        JSONArray history = manager.getObjectHistory(app, branch, "page", "page-main", 1).getJSONArray("commits");
        Assertions.assertEquals(1, history.size());
        Assertions.assertEquals(first, history.getJSONObject(0).getString("commitId"));
    }

    @Test
    void documentHistoryUsesStableDocIdAcrossBodyChangesAndRename() throws Exception {
        String first = commit("initial");
        change(PAGE_PATH, "pageName", "unrelated page change"); commit("page change");
        change(DOCUMENT_PATH, "docContent", "# 更新后的计划\n\n正文包含 doc-plan。\n"); String changed = commit("document content");
        String movedPath = "资料/新计划.md.json";
        move(DOCUMENT_PATH, movedPath); String moved = commit("document move");
        change(PAGE_PATH, "pageName", "another unrelated page change"); String tip = commit("page change again");
        JSONObject history = manager.getObjectHistory(app, branch, "document", "doc-plan", 30);
        JSONArray commits = history.getJSONArray("commits");
        Assertions.assertEquals(tip, history.getString("head")); Assertions.assertEquals(3, commits.size());
        Assertions.assertEquals(moved, commits.getJSONObject(0).getString("commitId"));
        Assertions.assertEquals(movedPath, commits.getJSONObject(0).getString("path"));
        Assertions.assertEquals("CURRENT", commits.getJSONObject(0).getString("state"));
        Assertions.assertNull(commits.getJSONObject(0).get("version"));
        Assertions.assertEquals(changed, commits.getJSONObject(1).getString("commitId"));
        Assertions.assertEquals(first, commits.getJSONObject(2).getString("commitId"));
        Assertions.assertTrue(manager.getObjectHistory(app, branch, "document", "计划", 30).getJSONArray("commits").isEmpty());
        Assertions.assertTrue(manager.getObjectHistory(app, branch, "document", "page-main", 30).getJSONArray("commits").isEmpty());
        Assertions.assertEquals(tip, manager.getRepositoryStatus(app, branch).getString("head"));
    }

    @Test
    void internalAndDeletedDocumentsDoNotProvideSingleFileVersions() throws Exception {
        commit("initial");
        for (String type : new String[]{"workspace"}) {
            changeDocumentType(type, JSONObject.of("fileTree", JSONObject.of("nodes", new JSONArray()))); commit("internal document " + type);
            Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "document", "doc-plan", 30));
        }
        changeDocumentType("plan", "# Plan\n");
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        JSONObject body = JSON.parseObject(files.get(DOCUMENT_PATH)); body.put("deleted", true);
        files.put(DOCUMENT_PATH, body.toJSONString(JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8));
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(archive.manifest(), files)); commit("deleted document");
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "document", "doc-plan", 30));
    }

    @Test
    void prefersDraftAndReadsPublishedOnlyObjectWithoutInventingDraft() throws Exception {
        JSONObject manifest = archive.manifest();
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            if ("page-formal-only".equals(object.getJSONObject("sourceKey").getString("pageId")))
                object.getJSONArray("definitions").getJSONObject(0).put("version", "a".repeat(64));
        }
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, archive.files()));
        String first = commit("initial");
        change(".locode/design/published/page/page-main.json", "pageName", "published changed"); commit("published only change");
        JSONArray draft = manager.getObjectHistory(app, branch, "page", "page-main", 30).getJSONArray("commits");
        Assertions.assertEquals(1, draft.size()); Assertions.assertEquals(first, draft.getJSONObject(0).getString("commitId"));
        JSONArray formal = manager.getObjectHistory(app, branch, "page", "page-formal-only", 30).getJSONArray("commits");
        Assertions.assertEquals(1, formal.size()); Assertions.assertEquals("PUBLISHED", formal.getJSONObject(0).getString("state"));
        Assertions.assertEquals("a".repeat(64), formal.getJSONObject(0).getString("version"));
        Assertions.assertEquals(".locode/design/published/page/page-formal-only.json", formal.getJSONObject(0).getString("path"));
    }

    @Test
    void supportedKindsRequireExactNativeIdentityAndDoNotUseSourceIdAliases() throws Exception {
        String first = commit("initial");
        for (String[] identity : new String[][]{{"page", "page-main"}, {"api", "api-query"}, {"flow", "flow-main"}, {"document", "doc-plan"}}) {
            JSONObject history = manager.getObjectHistory(app, branch, identity[0], identity[1], 30);
            Assertions.assertEquals(first, history.getJSONArray("commits").getJSONObject(0).getString("commitId"));
        }
        Assertions.assertTrue(manager.getObjectHistory(app, branch, "api", "page-main", 30).getJSONArray("commits").isEmpty());
        Assertions.assertTrue(manager.getObjectHistory(app, branch, "page", "missing", 30).getJSONArray("commits").isEmpty());
    }

    @Test
    void choosesNewestPublishedWorkflowAndRejectsNonNumericPublicationVersion() throws Exception {
        JSONObject manifest = archive.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        String draftPath = "申请审批/一步.flow.json", secondPath = ".locode/design/published/flow/flow-main-2.json";
        files.remove(draftPath);
        manifest.getJSONArray("files").removeIf(value -> draftPath.equals(((JSONObject) value).getString("path")));
        JSONObject second = JSON.parseObject(files.get(".locode/design/published/flow/flow-main-1.json"));
        second.put("flowVersion", 2);
        files.put(secondPath, second.toJSONString(JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8));
        manifest.getJSONArray("files").add(JSONObject.of("path", secondPath, "bytes", 0, "mediaType", "JSON", "sha256", ""));
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            if (!"flow-main".equals(object.getJSONObject("sourceKey").getString("flowCode"))) continue;
            JSONArray definitions = object.getJSONArray("definitions");
            definitions.removeIf(item -> "DRAFT".equals(((JSONObject) item).getString("state")));
            definitions.add(JSONObject.of("state", "PUBLISHED", "version", "2", "locations",
                    JSONArray.of(JSONObject.of("path", secondPath, "role", "BODY"))));
        }
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)); commit("published workflow only");
        JSONObject latest = manager.getObjectHistory(app, branch, "flow", "flow-main", 30).getJSONArray("commits").getJSONObject(0);
        Assertions.assertEquals("2", latest.getString("version")); Assertions.assertEquals(secondPath, latest.getString("path"));
        manifest = archive.manifest();
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            if ("flow-main".equals(object.getJSONObject("sourceKey").getString("flowCode")))
                object.getJSONArray("definitions").getJSONObject(1).put("version", "not-a-flow-version");
        }
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, archive.files())); commit("malformed workflow version");
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "flow", "flow-main", 30));
    }

    @Test
    void unconfiguredEmptyRepositoryReturnsEmptyWithoutCreatingGitFiles() throws Exception {
        JSONObject history = manager.getObjectHistory(app, branch, "page", "page-main", 30);
        Assertions.assertNull(history.get("head")); Assertions.assertTrue(history.getJSONArray("commits").isEmpty());
        Assertions.assertFalse(Files.exists(Path.of(manager.buildLocalRepoPath(app))));
    }

    @Test
    void invalidKindIdentifierAndLimitRejectBeforeRepositorySideEffects() {
        for (String kind : new String[]{null, "table", "PAGE", "../page"})
            Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, kind, "page-main", 30));
        for (String sourceId : new String[]{null, "", " ", "bad\nkey", "x".repeat(161)})
            Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "page", sourceId, 30));
        for (int limit : new int[]{0, 101})
            Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "page", "page-main", limit));
        Assertions.assertFalse(Files.exists(Path.of(manager.buildLocalRepoPath(app))));
    }

    @Test
    void objectHistoryShowsTheFirstManagedVersionAboveAnUnmanagedAncestor() throws Exception {
        String earlier = commit("earlier managed history");
        Path repository = Path.of(manager.buildLocalRepoPath(app));
        String boundary = GitVersionPackageTest.seedRepositoryCommit(app, repository, branch, earlier,
                Map.of("README.md", "ordinary repository".getBytes(StandardCharsets.UTF_8)));
        head = GitVersionPackageTest.seedRepositoryCommit(app, repository, branch, boundary, ProjectArchiveIO.treeFiles(archive));
        String first = head;
        change(PAGE_PATH, "pageName", "changed after boundary"); String latest = commit("page change");
        JSONArray history = manager.getObjectHistory(app, branch, "page", "page-main", 100).getJSONArray("commits");
        Assertions.assertEquals(2, history.size());
        Assertions.assertEquals(latest, history.getJSONObject(0).getString("commitId"));
        Assertions.assertEquals(first, history.getJSONObject(1).getString("commitId"));
        Assertions.assertEquals(PAGE_PATH, history.getJSONObject(1).getString("path"));
        Assertions.assertEquals(latest, manager.getRepositoryStatus(app, branch).getString("head"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, boundary));
    }

    @Test
    void objectHistoryRejectsMissingManifestAtHeadAndCorruptManifestAtAnAncestor() throws Exception {
        Path repository = Path.of(manager.buildLocalRepoPath(app));
        String unmanaged = GitVersionPackageTest.seedRepositoryCommit(app, repository, branch, null,
                Map.of("README.md", "ordinary repository".getBytes(StandardCharsets.UTF_8)));
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "page", "page-main", 100));
        Map<String, byte[]> corruptFiles = new LinkedHashMap<>(ProjectArchiveIO.treeFiles(archive));
        corruptFiles.put(ProjectArchiveIO.MANIFEST_PATH, "{}".getBytes(StandardCharsets.UTF_8));
        String corrupt = GitVersionPackageTest.seedRepositoryCommit(app, repository, branch, unmanaged, corruptFiles);
        GitVersionPackageTest.seedRepositoryCommit(app, repository, branch, corrupt, ProjectArchiveIO.treeFiles(archive));
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, branch, "page", "page-main", 100));
    }

    private void changeDocumentType(String type, Object content) {
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        JSONObject body = JSON.parseObject(files.get(DOCUMENT_PATH)); body.put("docType", type); body.put("docContent", content);
        files.put(DOCUMENT_PATH, body.toJSONString(JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8));
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(archive.manifest(), files));
    }

    private void change(String path, String field, String value) {
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        JSONObject body = JSON.parseObject(files.get(path)); body.put(field, value);
        files.put(path, body.toJSONString(JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8));
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(archive.manifest(), files));
    }

    private void move(String oldPath, String newPath) {
        JSONObject manifest = archive.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        files.put(newPath, files.remove(oldPath));
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject file = (JSONObject) value; if (oldPath.equals(file.getString("path"))) file.put("path", newPath);
        }
        for (Object object : manifest.getJSONArray("objects")) for (Object definition : ((JSONObject) object).getJSONArray("definitions"))
            for (Object value : ((JSONObject) definition).getJSONArray("locations")) {
                JSONObject location = (JSONObject) value; if (oldPath.equals(location.getString("path"))) location.put("path", newPath);
            }
        archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
    }

    private String commit(String note) throws Exception {
        head = manager.createSnapshotCommit(app, ProjectArchiveIO.treeFiles(archive), branch, head,
                String.format("%022d", ++operation), note).getString("commitId");
        return head;
    }
}
