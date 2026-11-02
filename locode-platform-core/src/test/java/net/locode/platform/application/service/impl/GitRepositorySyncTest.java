package net.locode.platform.application.service.impl;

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
import org.eclipse.jgit.api.errors.InvalidRemoteException;
import org.eclipse.jgit.dircache.DirCache;
import org.eclipse.jgit.dircache.DirCacheBuilder;
import org.eclipse.jgit.dircache.DirCacheEntry;
import org.eclipse.jgit.lib.*;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.*;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** Actual bare refs, ancestry and push leases; HTTP transport alone is redirected to temporary bare remotes. */
class GitRepositorySyncTest {
    @TempDir Path temporary;
    private static final String ONE = "https://git.example.test/one.git", TWO = "https://git.example.test/two.git";
    private ApplicationInfo app;
    private LocalTransport manager;
    private Path remoteOne, remoteTwo;

    @BeforeEach
    void setup() throws Exception {
        remoteOne = bare("remote-one.git"); remoteTwo = bare("remote-two.git");
        app = new ApplicationInfo(); app.setApplicationId("SourceA"); app.setTopUnit("TenantA"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV");
        JSONObject config = GitConfigValidator.defaults(app.getProjectIdentity()); GitConfigCrypto crypto = new GitConfigCrypto();
        config.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION); config.put("tokenCiphertext", crypto.encrypt("synthetic-test-only-token")); app.setGitConfig(config);
        ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig storage = new ApplicationProperties.AppConfig();
        storage.setRepoDir(temporary.resolve("repos").toString()); properties.setApp(storage);
        manager = new LocalTransport(properties); ReflectionTestUtils.setField(manager, "gitConfigCrypto", crypto);
    }

    @Test
    void localHistoryAndLockPathSurviveRemoteEnableChangeAndUnavailableTransport() throws Exception {
        String localPath = manager.buildLocalRepoPath(app), localKey = manager.repositoryKey(app);
        String first = save("local before remote", null);
        String release = manager.createSnapshotCommit(app, files("local release", "RELEASE"), "release", null, "R".repeat(22), "release").getString("commitId");
        JSONObject tag = manager.createAnnotatedTag(app, "V-local", release, "R".repeat(22), "local release");
        enable(ONE); Assertions.assertNotEquals(localKey, manager.repositoryKey(app));
        Assertions.assertEquals(localPath, manager.buildLocalRepoPath(app));
        manager.unavailable = true;
        Assertions.assertEquals(first, manager.getRepositoryStatus(app, "development").getString("head"));
        Assertions.assertEquals(1, manager.getCommits(app, "development", 100).size());
        Assertions.assertEquals(tag.getString("tagObjectId"), manager.readTag(app, "V-local").getString("tagObjectId"));
        Assertions.assertEquals(0, manager.reads);
        String second = save("local after remote", first);
        app.getGitConfig().put("repositoryUrl", TWO); app.getGitConfig().put("enabled", false);
        Assertions.assertEquals(localPath, manager.buildLocalRepoPath(app)); Assertions.assertEquals(second, manager.getRepositoryStatus(app, "development").getString("head"));
        Assertions.assertEquals(2, manager.getCommits(app, "development", 100).size()); Assertions.assertEquals(0, manager.reads);
        Assertions.assertEquals(temporary.resolve("repos/SourceA").toString(), localPath);
        try (Git local = local()) {
            Assertions.assertEquals(app.getProjectIdentity(), local.getRepository().getConfig().getString("locode", "project", "identity"));
            Assertions.assertEquals("SourceA", local.getRepository().getConfig().getString("locode", "project", "applicationId"));
            Assertions.assertEquals("TenantA", local.getRepository().getConfig().getString("locode", "project", "topUnit"));
        }
    }

    @Test
    void onlyFixedBranchesAndUppercaseVersionPrefixCanBeWritten() throws Exception {
        Assertions.assertThrows(ObjectException.class, () -> manager.getRepositoryStatus(app, "feature"));
        Assertions.assertFalse(Files.exists(Path.of(manager.buildLocalRepoPath(app))));
        String first = save("development", null);
        Assertions.assertThrows(ObjectException.class, () -> manager.createSnapshotCommit(app, files("wrong branch", "DRAFT"), "feature", null, "X".repeat(22), "wrong branch"));
        Assertions.assertThrows(ObjectException.class, () -> manager.createAnnotatedTag(app, "v1", first, "X".repeat(22), "wrong prefix"));
        try (Git local = local()) {
            Assertions.assertEquals(first, local.getRepository().exactRef("refs/heads/development").getObjectId().name());
            Assertions.assertNull(local.getRepository().exactRef("refs/heads/release"));
            Assertions.assertTrue(local.getRepository().getRefDatabase().getRefsByPrefix("refs/tags/").isEmpty());
        }
    }

    @Test
    void sameApplicationCodeWithAnotherProjectIdentityCannotUseAnExistingRepository() throws Exception {
        String first = save("owned repository", null); String path = manager.buildLocalRepoPath(app);
        ApplicationInfo rebuilt = new ApplicationInfo(); rebuilt.setApplicationId(app.getApplicationId()); rebuilt.setTopUnit(app.getTopUnit());
        rebuilt.setProjectIdentity("Z".repeat(22)); rebuilt.setGitConfig(GitConfigValidator.defaults(rebuilt.getProjectIdentity()));
        Assertions.assertEquals(path, manager.buildLocalRepoPath(rebuilt));
        Assertions.assertThrows(ObjectException.class, () -> manager.getRepositoryStatus(rebuilt, "development"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readCommit(rebuilt, first));
        java.util.concurrent.atomic.AtomicBoolean ran = new java.util.concurrent.atomic.AtomicBoolean();
        Assertions.assertThrows(ObjectException.class, () -> manager.withRepositoryLock(rebuilt, () -> { ran.set(true); return null; }));
        Assertions.assertFalse(ran.get()); Assertions.assertEquals(first, manager.getRepositoryStatus(app, "development").getString("head"));
    }

    @Test
    void unmarkedExistingRepositoryIsNeverAdoptedAndUnsafeApplicationCodesAreRejected() throws Exception {
        Path path = Path.of(manager.buildLocalRepoPath(app)); try (Git ignored = Git.init().setBare(true).setDirectory(path.toFile()).call()) { }
        Assertions.assertThrows(ObjectException.class, () -> manager.getRepositoryStatus(app, "development"));
        try (Git local = local()) { Assertions.assertNull(local.getRepository().getConfig().getString("locode", "project", "identity")); }
        for (String code : List.of(".", "..", "a/b", "a\\b", "a:b", "line\ncode", "NUL", "trailing.", " leading")) {
            ApplicationInfo unsafe = new ApplicationInfo(); unsafe.setApplicationId(code); unsafe.setTopUnit(app.getTopUnit()); unsafe.setProjectIdentity(app.getProjectIdentity()); unsafe.setGitConfig(app.getGitConfig());
            Assertions.assertThrows(ObjectException.class, () -> manager.buildLocalRepoPath(unsafe), code);
        }
    }

    @Test
    void remoteCacheHeadsAreNamespacedByRemoteIdentityAndHiddenWhenDisabled() throws Exception {
        String first = seed(remoteOne, "development", null, files("one", "DRAFT")); enable(ONE);
        Assertions.assertEquals(first, manager.getRepositoryStatus(app, "development").getString("head"));
        String path = manager.buildLocalRepoPath(app), firstKey = manager.repositoryKey(app);
        app.getGitConfig().put("repositoryUrl", TWO);
        Assertions.assertNull(manager.getRepositoryStatus(app, "development").get("head"));
        String second = seed(remoteTwo, "development", null, files("two", "DRAFT"));
        Assertions.assertEquals(second, manager.getRepositoryStatus(app, "development").getString("head"));
        Assertions.assertEquals(path, manager.buildLocalRepoPath(app));
        try (Git local = local()) {
            Assertions.assertNull(local.getRepository().exactRef("refs/heads/development"));
            Assertions.assertEquals(first, local.getRepository().exactRef("refs/locode-cache/" + firstKey + "/heads/development").getObjectId().name());
            Assertions.assertEquals(second, local.getRepository().exactRef("refs/locode-cache/" + manager.repositoryKey(app) + "/heads/development").getObjectId().name());
        }
        app.getGitConfig().put("enabled", false);
        Assertions.assertNull(manager.getRepositoryStatus(app, "development").get("head"));
        Assertions.assertEquals("DRAFT", ProjectArchiveIO.readTree(manager.readCommit(app, first)).manifest().getString("snapshotType"));
    }

    @Test
    void previewDoesNotChangeLocalRefsAndFetchPushAreForwardAndIdempotent() throws Exception {
        String first = seed(remoteOne, "development", null, files("first", "DRAFT")); enable(ONE);
        JSONObject fetch = row(manager.previewSync(app), "refs/heads/development"); Assertions.assertEquals("FETCH", fetch.getString("action"));
        try (Git local = local()) {
            Assertions.assertNull(local.getRepository().exactRef("refs/heads/development"));
            Assertions.assertEquals("refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH, local.getRepository().getFullBranch());
            Assertions.assertNull(local.getRepository().exactRef("refs/heads/" + GitConfigValidator.RELEASE_BRANCH));
            Assertions.assertTrue(local.getRepository().getRefDatabase().getRefsByPrefix("refs/locode-cache/").isEmpty());
        }
        Assertions.assertFalse(Files.exists(Path.of(manager.buildLocalRepoPath(app)).resolve("index")));
        JSONObject fetched = manager.synchronizeRef(app, fetch);
        Assertions.assertEquals(first, fetched.getString("localObjectId")); Assertions.assertEquals(fetched, manager.synchronizeRef(app, fetch));
        String second = seed(remoteOne, "development", first, files("second", "DRAFT"));
        JSONObject forward = row(manager.previewSync(app), "refs/heads/development"); Assertions.assertEquals("FETCH", forward.getString("action"));
        manager.synchronizeRef(app, forward); Assertions.assertEquals(second, actualLocal("refs/heads/development"));
        String third = save("third", second);
        JSONObject push = row(manager.previewSync(app), "refs/heads/development"); Assertions.assertEquals("PUSH", push.getString("action"));
        JSONObject pushed = manager.synchronizeRef(app, push); Assertions.assertEquals(third, actualRemote("refs/heads/development"));
        Assertions.assertEquals(pushed, manager.synchronizeRef(app, push)); Assertions.assertEquals(1, manager.pushes);
        Assertions.assertEquals(pushed, manager.verifySynchronizedRef(app, push));
        try (Git local = local(); RevWalk walk = new RevWalk(local.getRepository())) {
            Assertions.assertEquals(second, walk.parseCommit(ObjectId.fromString(third)).getParent(0).name());
        }
        String laterRemote = seed(remoteOne, "development", third, files("later remote", "DRAFT"));
        Assertions.assertThrows(ObjectException.class, () -> manager.verifySynchronizedRef(app, push));
        Assertions.assertEquals(third, actualLocal("refs/heads/development")); Assertions.assertEquals(laterRemote, actualRemote("refs/heads/development"));
        Assertions.assertEquals(1, manager.pushes);
    }

    @Test
    void conflictsRemainPerRefAndAnAllowedMissingTagCanStillBeFetched() throws Exception {
        String localDraft = save("local divergent", null);
        String localRelease = manager.createSnapshotCommit(app, files("local release", "RELEASE"), "release", null, "L".repeat(22), "release").getString("commitId");
        manager.createAnnotatedTag(app, "V-conflict", localRelease, "L".repeat(22), "local tag");
        String localTag = manager.createAnnotatedTag(app, "V-only-local", localRelease, "P".repeat(22), "local tag").getString("tagObjectId");
        seed(remoteOne, "development", null, files("remote divergent", "DRAFT"));
        String release = seed(remoteOne, "release", null, files("remote release", "RELEASE"));
        String remoteTag = tag(remoteOne, "V-good", release), conflictingTag = tag(remoteOne, "V-conflict", release);
        ProjectArchivePackage source = ProjectArchiveIO.readTree(files("foreign", "RELEASE")); JSONObject manifest = source.manifest(); manifest.put("sourceProjectIdentity", "Z".repeat(22));
        String foreign = seed(remoteOne, null, null, ProjectArchiveIO.treeFiles(ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, source.files()))));
        tag(remoteOne, "V-foreign", foreign); tag(remoteOne, "unrelated", foreign); enable(ONE);
        JSONObject preview = manager.previewSync(app);
        Assertions.assertEquals("DIVERGED", row(preview, "refs/heads/development").getString("reason"));
        Assertions.assertEquals("TAG_CONFLICT", row(preview, "refs/tags/V-conflict").getString("reason"));
        JSONObject rejected = row(preview, "refs/tags/V-foreign"); Assertions.assertEquals("CONFLICT", rejected.getString("action")); Assertions.assertEquals("FOREIGN_PROJECT", rejected.getString("reason"));
        Assertions.assertTrue(preview.getJSONArray("rows").stream().noneMatch(value -> "refs/tags/unrelated".equals(((JSONObject) value).getString("ref"))));
        Assertions.assertThrows(ObjectException.class, () -> manager.synchronizeRef(app, rejected));
        rejected.put("skipped", true); manager.synchronizeRef(app, rejected);
        manager.synchronizeRef(app, row(preview, "refs/tags/V-good"));
        JSONObject tagPushed = manager.synchronizeRef(app, row(preview, "refs/tags/V-only-local"));
        Assertions.assertEquals(tagPushed, manager.verifySynchronizedRef(app, row(preview, "refs/tags/V-only-local")));
        Assertions.assertEquals(localTag, actualRemote("refs/tags/V-only-local"));
        Assertions.assertEquals(remoteTag, actualLocal("refs/tags/V-good")); Assertions.assertEquals(localDraft, actualLocal("refs/heads/development"));
        Assertions.assertEquals(conflictingTag, actualRemote("refs/tags/V-conflict")); Assertions.assertNotEquals(conflictingTag, actualLocal("refs/tags/V-conflict"));
    }

    @Test
    void staleNoneAndPushLeaseRaceCannotOverwriteConcurrentLocalOrRemoteWork() throws Exception {
        String first = seed(remoteOne, "development", null, files("base", "DRAFT")); enable(ONE);
        manager.synchronizeRef(app, row(manager.previewSync(app), "refs/heads/development"));
        JSONObject none = row(manager.previewSync(app), "refs/heads/development"); Assertions.assertEquals("NONE", none.getString("action"));
        String desired = save("wanted", first);
        Assertions.assertThrows(ObjectException.class, () -> manager.synchronizeRef(app, none));
        JSONObject push = row(manager.previewSync(app), "refs/heads/development");
        manager.beforePush = () -> seed(remoteOne, "development", first, files("concurrent remote", "DRAFT"));
        Assertions.assertThrows(ObjectException.class, () -> manager.synchronizeRef(app, push));
        String raced = actualRemote("refs/heads/development"); Assertions.assertNotEquals(first, raced); Assertions.assertNotEquals(desired, raced);
        Assertions.assertEquals(desired, actualLocal("refs/heads/development"));
        Assertions.assertThrows(ObjectException.class, () -> manager.synchronizeRef(app, push)); Assertions.assertEquals(raced, actualRemote("refs/heads/development"));
    }

    @Test
    void coldTagReadsOnlyItsRemoteNamespaceAndNeverCreatesLocalTag() throws Exception {
        String release = seed(remoteOne, null, null, files("released", "RELEASE")); String tag = tag(remoteOne, "V-cold", release); enable(ONE);
        Assertions.assertEquals(tag, manager.readTag(app, "V-cold").getString("tagObjectId"));
        Assertions.assertNull(actualLocal("refs/tags/V-cold"));
        try (Git local = local()) { Assertions.assertEquals(tag, local.getRepository().exactRef("refs/locode-cache/" + manager.repositoryKey(app) + "/tags/V-cold").getObjectId().name()); }
        app.getGitConfig().put("repositoryUrl", TWO); Assertions.assertNull(manager.readTag(app, "V-cold"));
    }

    @Test
    void previewRejectsExcessiveRefInventoryBeforeFetchingObjects() throws Exception {
        enable(ONE); List<Ref> oversized = new ArrayList<>();
        for (int i = 0; i < 1001; i++) oversized.add(new ObjectIdRef.Unpeeled(Ref.Storage.NEW, "refs/tags/V" + i, ObjectId.zeroId()));
        manager.advertisement = oversized;
        Assertions.assertThrows(ObjectException.class, () -> manager.previewSync(app)); Assertions.assertEquals(0, manager.fetches);
    }

    private void enable(String url) { app.getGitConfig().put("enabled", true); app.getGitConfig().put("repositoryUrl", url); }
    private String save(String text, String parent) throws Exception { return manager.createSnapshotCommit(app, files(text, "DRAFT"), "development", parent, UUID.randomUUID().toString().replace("-", "").substring(0, 22), text).getString("commitId"); }
    private Map<String, byte[]> files(String content, String type) throws Exception { return GitVersionPackageTest.nativeFiles(content, "资料/计划.md.json", type); }
    private Path bare(String name) throws Exception { Path path = temporary.resolve(name); try (Git ignored = Git.init().setBare(true).setDirectory(path.toFile()).call()) { } return path; }
    private Git local() throws Exception { return Git.open(Path.of(manager.buildLocalRepoPath(app)).toFile()); }
    private String actualLocal(String ref) throws Exception { try (Git local = local()) { Ref value = local.getRepository().exactRef(ref); return value == null ? null : value.getObjectId().name(); } }
    private String actualRemote(String ref) throws Exception { try (Git remote = Git.open(remoteOne.toFile())) { Ref value = remote.getRepository().exactRef(ref); return value == null ? null : value.getObjectId().name(); } }
    private static JSONObject row(JSONObject preview, String ref) { return preview.getJSONArray("rows").stream().map(value -> (JSONObject) value).filter(value -> ref.equals(value.getString("ref"))).findFirst().orElseThrow(); }
    private String tag(Path repository, String name, String commitId) throws Exception {
        try (Git git = Git.open(repository.toFile()); ObjectInserter inserter = git.getRepository().newObjectInserter(); RevWalk walk = new RevWalk(git.getRepository())) {
            TagBuilder tag = new TagBuilder(); tag.setTag(name); tag.setObjectId(walk.parseCommit(ObjectId.fromString(commitId)));
            tag.setTagger(new PersonIdent("Fixture", "fixture@example.test")); tag.setMessage("Release\n\nLocode-Operation: " + "T".repeat(22) + "\n");
            ObjectId id = inserter.insert(tag); inserter.flush(); RefUpdate update = git.getRepository().updateRef("refs/tags/" + name); update.setNewObjectId(id); update.update(); return id.name();
        }
    }
    private String seed(Path repository, String branch, String parent, Map<String, byte[]> files) throws Exception {
        try (Git git = Git.open(repository.toFile()); ObjectInserter inserter = git.getRepository().newObjectInserter()) {
            DirCache cache = DirCache.newInCore(); DirCacheBuilder builder = cache.builder(); List<DirCacheEntry> entries = new ArrayList<>();
            for (Map.Entry<String, byte[]> file : files.entrySet()) { DirCacheEntry entry = new DirCacheEntry(file.getKey()); entry.setFileMode(FileMode.REGULAR_FILE); entry.setObjectId(inserter.insert(Constants.OBJ_BLOB, file.getValue())); entries.add(entry); }
            entries.sort((first, second) -> Arrays.compareUnsigned(first.getRawPath(), second.getRawPath())); for (DirCacheEntry entry : entries) builder.add(entry); builder.finish();
            CommitBuilder commit = new CommitBuilder(); commit.setTreeId(cache.writeTree(inserter)); if (parent != null) commit.setParentId(ObjectId.fromString(parent));
            PersonIdent author = new PersonIdent("Fixture", "fixture@example.test"); commit.setAuthor(author); commit.setCommitter(author); commit.setMessage("fixture\n");
            ObjectId id = inserter.insert(commit); inserter.flush(); if (branch != null) { RefUpdate update = git.getRepository().updateRef("refs/heads/" + branch); update.setNewObjectId(id); update.update(); } return id.name();
        }
    }
    @FunctionalInterface private interface BeforePush { void run() throws Exception; }
    private final class LocalTransport extends GitRepoManagerImpl {
        int reads, fetches, pushes; boolean unavailable; BeforePush beforePush; Collection<Ref> advertisement;
        LocalTransport(ApplicationProperties properties) { super(properties); }
        private Path target(String url) { if (ONE.equals(url)) return remoteOne; if (TWO.equals(url)) return remoteTwo; throw new AssertionError("Unexpected remote"); }
        @Override protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credential) throws GitAPIException {
            reads++; Assertions.assertNotNull(credential); if (unavailable) throw new InvalidRemoteException("Synthetic unavailable remote");
            if (advertisement != null) return advertisement;
            return Git.lsRemoteRepository().setRemote(target(url).toString()).setHeads(true).setTags(true).call();
        }
        @Override protected FetchResult fetchRemote(Repository repository, String url, CredentialsProvider credential, List<RefSpec> refs) throws GitAPIException {
            fetches++; for (RefSpec ref : refs) { Assertions.assertNull(ref.getDestination()); Assertions.assertFalse(ref.isForceUpdate()); }
            try (Git git = new Git(repository)) { return git.fetch().setRemote(target(url).toString()).setRefSpecs(refs).setTagOpt(TagOpt.NO_TAGS).call(); }
        }
        @Override protected Iterable<PushResult> pushRemote(Repository repository, String url, CredentialsProvider credential, RefSpec ref, RefLeaseSpec lease) throws GitAPIException {
            pushes++; Assertions.assertFalse(ref.isForceUpdate()); Assertions.assertEquals(ref.getDestination(), lease.getRef());
            if (beforePush != null) { BeforePush action = beforePush; beforePush = null; try { action.run(); } catch (Exception failure) { throw new AssertionError(failure); } }
            try (Git git = new Git(repository)) { return git.push().setRemote(target(url).toString()).setRefSpecs(ref).setRefLeaseSpecs(lease).setForce(false).call(); }
        }
    }
}
