package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.errors.GitAPIException;
import org.eclipse.jgit.dircache.DirCache;
import org.eclipse.jgit.dircache.DirCacheBuilder;
import org.eclipse.jgit.dircache.DirCacheEntry;
import org.eclipse.jgit.lib.*;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.eclipse.jgit.transport.FetchResult;
import org.eclipse.jgit.transport.RefSpec;
import org.eclipse.jgit.transport.TagOpt;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** Real bare objects/refs with a local transport seam under the production HTTP Token contract. */
class GitColdRepositoryTest {
    @TempDir Path temporary;
    private ApplicationInfo app;
    private LocalTransportManager manager;
    private Path remote;
    private static final String DOCUMENT = "资料/计划.md.json";

    @BeforeEach
    void initialize() throws Exception {
        remote = temporary.resolve("remote.git");
        try (Git ignored = Git.init().setBare(true).setDirectory(remote.toFile()).call()) { }
        app = new ApplicationInfo(); app.setApplicationId("SourceA"); app.setTopUnit("TenantA"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV");
        JSONObject config = GitConfigValidator.defaults(app.getProjectIdentity());
        GitConfigCrypto crypto = new GitConfigCrypto();
        config.put("enabled", true); config.put("repositoryUrl", "https://git.example.test/group/project.git");
        config.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION); config.put("tokenCiphertext", crypto.encrypt("test-only-token"));
        app.setGitConfig(config);
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig storage = new ApplicationProperties.AppConfig();
        storage.setRepoDir(temporary.resolve("cache").toString()); properties.setApp(storage);
        manager = new LocalTransportManager(properties);
        ReflectionTestUtils.setField(manager, "gitConfigCrypto", crypto);
    }

    @Test
    void coldReadFetchesNativeHistoryToPrivateRefsWithoutChangingHeadOrLocalBranches() throws Exception {
        String first = seed(development(), null, nativeFiles("first")), second = seed(development(), first, nativeFiles("second"));
        JSONObject objectHistory = manager.getObjectHistory(app, development(), "page", "page-main", 100);
        Assertions.assertEquals(second, objectHistory.getString("head"));
        Assertions.assertEquals(1, objectHistory.getJSONArray("commits").size());
        Assertions.assertEquals(first, objectHistory.getJSONArray("commits").getJSONObject(0).getString("commitId"));
        Assertions.assertEquals(2, manager.getCommits(app, development(), 100).size());
        Assertions.assertEquals("first", JSON.parseObject(manager.readCommit(app, first).get(DOCUMENT)).getString("docContent"));
        Assertions.assertEquals(2, manager.getDiff(app, first, second).size());
        JSONObject status = manager.getRepositoryStatus(app, development());
        Assertions.assertEquals(second, status.getString("head")); Assertions.assertNull(status.getString("localHead"));
        try (Git git = cache()) {
            Repository repository = git.getRepository(); Assertions.assertTrue(repository.isBare());
            Assertions.assertEquals("refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH, repository.getFullBranch());
            Assertions.assertNull(repository.exactRef("refs/heads/" + development()));
            Assertions.assertEquals(second, repository.exactRef(cacheRef("refs/heads/" + development())).getObjectId().name());
            Assertions.assertFalse(Files.exists(Path.of(manager.buildLocalRepoPath(app)).resolve("index")));
        }
        Assertions.assertTrue(manager.fetches > 0); Assertions.assertEquals(second, remoteHead(development()));
    }

    @Test
    void coldDevelopmentHistoryCachesFullVersionsWithRawConfigurationAndUnresolvedReferences() throws Exception {
        Map<String, byte[]> files = GitVersionPackageTest.developmentVersionFiles("development body", true, true);
        String commit = seed(development(), null, files);
        Assertions.assertEquals(commit, manager.getRepositoryStatus(app, development()).getString("head"));
        Assertions.assertEquals(1, manager.getCommits(app, development(), 100).size());
        Assertions.assertEquals(commit, manager.getObjectHistory(app, development(), "document", "doc-plan", 100)
                .getJSONArray("commits").getJSONObject(0).getString("commitId"));
        Map<String, byte[]> stored = manager.readCommit(app, commit);
        for (String path : files.keySet()) Assertions.assertArrayEquals(files.get(path), stored.get(path));
        Assertions.assertEquals(ProjectArchiveIO.readTree(files).manifest(), ProjectArchiveIO.readTree(stored).manifest());
        try (Git git = cache()) {
            Assertions.assertNull(git.getRepository().exactRef("refs/heads/" + development()));
            Assertions.assertEquals(commit, git.getRepository().exactRef(cacheRef("refs/heads/" + development())).getObjectId().name());
        }
        Assertions.assertEquals(commit, remoteHead(development()));
    }

    @Test
    void coldHistoryTreatsAnUnmanagedAncestorAsTheBeginningOfTheManagedHistory() throws Exception {
        String earlier = seed(development(), null, nativeFiles("earlier"));
        String boundary = seed(development(), earlier, Map.of("README.md", bytes("ordinary repository")));
        String first = seed(development(), boundary, nativeFiles("first"));
        String latest = seed(development(), first, nativeFiles("latest"));
        var commits = manager.getCommits(app, development(), 100);
        Assertions.assertEquals(2, commits.size());
        Assertions.assertEquals(latest, commits.getJSONObject(0).getString("commitId"));
        Assertions.assertEquals(first, commits.getJSONObject(1).getString("commitId"));
        JSONObject history = manager.getObjectHistory(app, development(), "page", "page-main", 100);
        Assertions.assertEquals(1, history.getJSONArray("commits").size());
        Assertions.assertEquals(first, history.getJSONArray("commits").getJSONObject(0).getString("commitId"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, boundary));
        try (Git git = cache()) {
            Assertions.assertNull(git.getRepository().exactRef("refs/heads/" + development()));
            Assertions.assertEquals(latest, git.getRepository().exactRef(cacheRef("refs/heads/" + development())).getObjectId().name());
        }
        Assertions.assertEquals(latest, remoteHead(development()));
    }

    @Test
    void coldHistoryDoesNotTreatACorruptPresentManifestAsAnUnmanagedBoundary() throws Exception {
        Map<String, byte[]> corruptFiles = new LinkedHashMap<>(nativeFiles("corrupt"));
        corruptFiles.put(ProjectArchiveIO.MANIFEST_PATH, bytes("{}"));
        String corrupt = seed(development(), null, corruptFiles);
        String latest = seed(development(), corrupt, nativeFiles("valid head"));
        Assertions.assertEquals(latest, manager.getRepositoryStatus(app, development()).getString("head"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getCommits(app, development(), 100));
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, development(), "page", "page-main", 100));
        Assertions.assertEquals(latest, remoteHead(development()));
    }

    @Test
    void coldWriteUsesVerifiedRemoteParentAndSeparatelyCasCreatesLocalBranchPreservingOrdinaryFiles() throws Exception {
        Map<String, byte[]> original = new LinkedHashMap<>(nativeFiles("old")); original.put("README.md", bytes("maintained separately\n"));
        String previous = seed(development(), null, original);
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, nativeFiles("next"), development(), null, "A".repeat(22), "save"));
        Assertions.assertNull(manager.getRepositoryStatus(app, development()).getString("localHead"));
        JSONObject saved = manager.createSnapshotCommit(app, nativeFiles("next"), development(), previous, "B".repeat(22), "save");
        String next = saved.getString("commitId");
        try (Git git = cache(); RevWalk walk = new RevWalk(git.getRepository())) {
            Assertions.assertEquals(previous, walk.parseCommit(ObjectId.fromString(next)).getParent(0).name());
            Assertions.assertArrayEquals(bytes("maintained separately\n"), tree(git.getRepository(), next).get("README.md"));
            Assertions.assertEquals(next, git.getRepository().exactRef("refs/heads/" + development()).getObjectId().name());
        }
        Assertions.assertFalse(manager.readCommit(app, previous).containsKey("README.md"));
        Assertions.assertFalse(manager.readCommit(app, next).containsKey("README.md"));
        Assertions.assertEquals(previous, remoteHead(development()));
        Assertions.assertTrue(manager.createSnapshotCommit(app, nativeFiles("next"), development(), previous, "B".repeat(22), "save").getBooleanValue("reused"));
    }

    @Test
    void managedOutputDoesNotIncludeOrdinaryFilesAndNewNativePathCannotTakeThemOver() throws Exception {
        Map<String, byte[]> original = new LinkedHashMap<>(nativeFiles("old")); original.put("manual.md.json", bytes("user managed plain file"));
        String previous = seed(development(), null, original);
        Assertions.assertEquals(nativeFiles("old").keySet(), manager.readCommit(app, previous).keySet());
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app,
                GitVersionPackageTest.nativeFiles("replacement", "manual.md.json", "DRAFT"), development(), previous, "C".repeat(22), "save"));
        Assertions.assertNull(manager.getRepositoryStatus(app, development()).getString("localHead"));
        Assertions.assertEquals(previous, remoteHead(development()));
    }

    @Test
    void foreignIdentityCannotBecomeVisibleAndFetchedObjectsCannotBypassValidation() throws Exception {
        ProjectArchivePackage archive = ProjectArchiveIO.readTree(nativeFiles("foreign")); JSONObject manifest = archive.manifest();
        manifest.put("sourceProjectIdentity", "Z".repeat(22));
        String foreign = seed(development(), null, ProjectArchiveIO.treeFiles(ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, archive.files()))));
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, development(), "page", "page-main", 100));
        Assertions.assertThrows(ObjectException.class, () -> manager.getCommits(app, development(), 100));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, foreign));
        assertNoProjectRefs();
    }

    @Test
    void nonLocodeRemoteTreeCannotBeTakenOverOrReturnedAsProjectHistory() throws Exception {
        String unrelated = seed(development(), null, Map.of("manifest.json", bytes("{}"), "README.md", bytes("ordinary repository")));
        Assertions.assertThrows(ObjectException.class, () -> manager.getRepositoryStatus(app, development()));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(app, unrelated));
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, nativeFiles("replacement"), development(), unrelated, "D".repeat(22), "save"));
        assertNoProjectRefs(); Assertions.assertEquals(unrelated, remoteHead(development()));
    }

    @Test
    void remoteRewindAndDeletedPreviouslyVerifiedBranchAreBlockedWithoutForceOrLocalRefChange() throws Exception {
        String first = seed(development(), null, nativeFiles("first")), second = seed(development(), first, nativeFiles("second"));
        Assertions.assertEquals(second, manager.getRepositoryStatus(app, development()).getString("head"));
        // Simulate an external remote rewrite. Production refresh has no force update path.
        try (Git git = Git.open(remote.toFile())) { RefUpdate update = git.getRepository().updateRef("refs/heads/" + development()); update.setNewObjectId(ObjectId.fromString(first)); update.setForceUpdate(true); update.update(); }
        Assertions.assertThrows(ObjectException.class, () -> manager.getRepositoryStatus(app, development()));
        try (Git git = cache()) { Assertions.assertEquals(second, git.getRepository().exactRef(cacheRef("refs/heads/" + development())).getObjectId().name()); }
        try (Git git = Git.open(remote.toFile())) { RefUpdate update = git.getRepository().updateRef("refs/heads/" + development()); update.setForceUpdate(true); update.delete(); }
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, nativeFiles("next"), development(), second, "E".repeat(22), "save"));
        try (Git git = cache()) { Assertions.assertNull(git.getRepository().exactRef("refs/heads/" + development())); }
    }

    @Test
    void fixedReleaseCommitCanBeReadFromConfiguredAnnotatedTagWithoutCreatingLocalTag() throws Exception {
        String release = seed(null, null, GitVersionPackageTest.nativeFiles("release", DOCUMENT, "RELEASE"));
        String name = GitConfigValidator.TAG_PREFIX + "1", tag;
        try (Git git = Git.open(remote.toFile()); ObjectInserter inserter = git.getRepository().newObjectInserter(); RevWalk walk = new RevWalk(git.getRepository())) {
            TagBuilder builder = new TagBuilder(); builder.setTag(name); builder.setObjectId(walk.parseCommit(ObjectId.fromString(release)));
            builder.setTagger(new PersonIdent("Fixture", "fixture@example.test")); builder.setMessage("Published release\n");
            ObjectId id = inserter.insert(builder); inserter.flush(); RefUpdate update = git.getRepository().updateRef("refs/tags/" + name); update.setNewObjectId(id); update.update(); tag = id.name();
        }
        Assertions.assertEquals("RELEASE", ProjectArchiveIO.readTree(manager.readCommit(app, release)).manifest().getString("snapshotType"));
        try (Git git = cache()) {
            Assertions.assertNull(git.getRepository().exactRef("refs/tags/" + name));
            Assertions.assertEquals(tag, git.getRepository().exactRef(cacheRef("refs/tags/" + name)).getObjectId().name());
            Assertions.assertNull(git.getRepository().exactRef("refs/heads/" + development()));
        }
    }

    @Test
    void configuredReleaseBranchRejectsDraftTreeAndUnconfiguredBranchIsNotFetched() throws Exception {
        seed(GitConfigValidator.RELEASE_BRANCH, null, nativeFiles("draft"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getRepositoryStatus(app, GitConfigValidator.RELEASE_BRANCH));
        int reads = manager.reads;
        Assertions.assertThrows(ObjectException.class, () -> manager.getCommits(app, "unconfigured", 100));
        Assertions.assertEquals(reads, manager.reads); assertNoProjectRefs();
    }

    @Test
    void missingCredentialFailsBeforeTransportAndNewUnmanagedFilesCannotEnterNativeWrite() throws Exception {
        JSONObject config = app.getGitConfig(); config.remove("encryptionVersion"); config.remove("tokenCiphertext"); app.setGitConfig(config);
        Assertions.assertThrows(ObjectException.class, () -> manager.getObjectHistory(app, development(), "page", "page-main", 100));
        Assertions.assertThrows(ObjectException.class, () -> manager.getCommits(app, development(), 100));
        Assertions.assertEquals(0, manager.reads); Assertions.assertEquals(0, manager.fetches);
        Map<String, byte[]> extra = new LinkedHashMap<>(nativeFiles("draft")); extra.put("README.md", bytes("new unowned file"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, extra, development(), null, "F".repeat(22), "save"));
        assertNoProjectRefs();
    }

    private Map<String, byte[]> nativeFiles(String content) throws Exception { return GitVersionPackageTest.nativeFiles(content, DOCUMENT, "DRAFT"); }
    private String development() { return GitConfigValidator.DEVELOPMENT_BRANCH; }
    private byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }
    private Git cache() throws Exception { return Git.open(Path.of(manager.buildLocalRepoPath(app)).toFile()); }
    private String cacheRef(String ref) { return "refs/locode-cache/" + manager.repositoryKey(app) + "/" + ref.substring("refs/".length()); }
    private String remoteHead(String branch) throws Exception { try (Git git = Git.open(remote.toFile())) { Ref ref = git.getRepository().exactRef("refs/heads/" + branch); return ref == null ? null : ref.getObjectId().name(); } }
    private void assertNoProjectRefs() throws Exception {
        try (Git git = cache()) {
            Assertions.assertNull(git.getRepository().exactRef("refs/heads/" + development()));
            Assertions.assertNull(git.getRepository().exactRef(cacheRef("refs/heads/" + development())));
            Assertions.assertNull(git.getRepository().exactRef(cacheRef("refs/heads/" + GitConfigValidator.RELEASE_BRANCH)));
        }
    }

    private String seed(String branch, String parent, Map<String, byte[]> files) throws Exception {
        try (Git git = Git.open(remote.toFile()); ObjectInserter inserter = git.getRepository().newObjectInserter()) {
            DirCache cache = DirCache.newInCore(); DirCacheBuilder builder = cache.builder(); List<DirCacheEntry> entries = new ArrayList<>();
            for (Map.Entry<String, byte[]> file : files.entrySet()) { DirCacheEntry entry = new DirCacheEntry(file.getKey()); entry.setFileMode(FileMode.REGULAR_FILE); entry.setObjectId(inserter.insert(Constants.OBJ_BLOB, file.getValue())); entries.add(entry); }
            entries.sort((first, second) -> Arrays.compareUnsigned(first.getRawPath(), second.getRawPath())); for (DirCacheEntry entry : entries) builder.add(entry); builder.finish();
            CommitBuilder commit = new CommitBuilder(); commit.setTreeId(cache.writeTree(inserter)); if (parent != null) commit.setParentId(ObjectId.fromString(parent));
            PersonIdent author = new PersonIdent("Fixture", "fixture@example.test"); commit.setAuthor(author); commit.setCommitter(author); commit.setMessage("Native fixture\n");
            ObjectId id = inserter.insert(commit); inserter.flush();
            if (branch != null) { RefUpdate update = git.getRepository().updateRef("refs/heads/" + branch); update.setNewObjectId(id); update.update(); }
            return id.name();
        }
    }

    private Map<String, byte[]> tree(Repository repository, String commit) throws Exception {
        Map<String, byte[]> result = new LinkedHashMap<>();
        try (RevWalk walk = new RevWalk(repository); TreeWalk tree = new TreeWalk(repository)) {
            tree.addTree(walk.parseCommit(ObjectId.fromString(commit)).getTree()); tree.setRecursive(true);
            while (tree.next()) result.put(tree.getPathString(), repository.open(tree.getObjectId(0)).getBytes());
        } return result;
    }

    private final class LocalTransportManager extends GitRepoManagerImpl {
        private int reads, fetches;
        private LocalTransportManager(ApplicationProperties properties) { super(properties); }
        @Override protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credential) throws GitAPIException {
            Assertions.assertEquals("https://git.example.test/group/project.git", url); Assertions.assertNotNull(credential); reads++;
            return Git.lsRemoteRepository().setRemote(remote.toString()).setHeads(true).setTags(true).call();
        }
        @Override protected FetchResult fetchRemote(Repository repository, String url, CredentialsProvider credential, List<RefSpec> specs) throws GitAPIException {
            Assertions.assertEquals("https://git.example.test/group/project.git", url); Assertions.assertNotNull(credential); fetches++;
            for (RefSpec spec : specs) { Assertions.assertNull(spec.getDestination()); Assertions.assertFalse(spec.isForceUpdate()); }
            try (Git git = new Git(repository)) { return git.fetch().setRemote(remote.toString()).setRefSpecs(specs).setTagOpt(TagOpt.NO_TAGS).call(); }
        }
    }
}
