package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.errors.GitAPIException;
import org.eclipse.jgit.diff.DiffEntry;
import org.eclipse.jgit.dircache.DirCache;
import org.eclipse.jgit.dircache.DirCacheBuilder;
import org.eclipse.jgit.dircache.DirCacheEntry;
import org.eclipse.jgit.lib.*;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.revwalk.RevObject;
import org.eclipse.jgit.revwalk.RevTag;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.*;
import org.eclipse.jgit.treewalk.CanonicalTreeParser;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/** 项目独立bare仓库。所有操作持相同物理仓库锁，读取不改变HEAD、索引或工作树。 */
@Service("gitRepoManager")
public class GitRepoManagerImpl implements GitRepoManager {
    private static final Map<Path, ReentrantLock> LOCKS = new ConcurrentHashMap<>();
    private static final long MAX_FILE_BYTES = 32L * 1024 * 1024;
    private static final long MAX_TREE_BYTES = 256L * 1024 * 1024;
    private static final int MAX_ENTRIES = 10001;
    private static final int MAX_SYNC_REFS = 1000;
    private final ApplicationProperties properties;
    @Autowired private GitConfigCrypto gitConfigCrypto;

    @Autowired
    public GitRepoManagerImpl(ApplicationProperties properties) { this.properties = properties; }

    @Override
    public GitConnectionTestResult testConnection(JSONObject config, String identity, String revision) {
        JSONObject stored = GitConfigValidator.readStored(config, identity);
        GitConnectionTestResult result = new GitConnectionTestResult();
        result.setConfigRevision(revision); result.setRepositoryUrl(stored.getString("repositoryUrl"));
        result.setCheckedAt(new Date());
        if (!stored.getBooleanValue("enabled") || StringUtils.isBlank(stored.getString("repositoryUrl"))) {
            result.setReadStatus("NOT_CONFIGURED"); result.setDiagnosticCode("NOT_CONFIGURED");
            result.setDiagnosticMessage(I18nSupport.getMessage("git_config.diagnostic.not_configured"));
            return result;
        }
        try {
            Collection<Ref> refs = readRemoteRefs(stored.getString("repositoryUrl"), credentials(stored));
            result.setReadStatus("VERIFIED"); result.setEmptyRepository(refs.isEmpty());
            result.setBranchCount((int) refs.stream().filter(ref -> ref.getName().startsWith("refs/heads/")).count());
            result.setDevelopmentBranchExists(find(refs, "refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH) != null);
            result.setReleaseBranchExists(find(refs, "refs/heads/" + GitConfigValidator.RELEASE_BRANCH) != null);
            result.setDiagnosticCode("READ_VERIFIED");
            result.setDiagnosticMessage(I18nSupport.getMessage("git_config.diagnostic.read_verified"));
        } catch (ObjectException error) {
            result.setReadStatus("FAILED"); result.setDiagnosticCode("CREDENTIAL_UNAVAILABLE");
            result.setDiagnosticMessage(I18nSupport.getMessage("git_config.diagnostic.credential_unavailable"));
        } catch (Exception error) {
            result.setReadStatus("FAILED"); result.setDiagnosticCode("READ_FAILED");
            result.setDiagnosticMessage(I18nSupport.getMessage("git_config.diagnostic.read_failed"));
        }
        return result;
    }

    protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credentials) throws GitAPIException {
        return Git.lsRemoteRepository().setRemote(url).setHeads(true).setTags(true)
                .setCredentialsProvider(credentials).setTimeout(15).call();
    }

    /** HTTP/HTTPS transport seam. Source-only refspecs fetch objects without changing branch refs or HEAD. */
    protected FetchResult fetchRemote(Repository repository, String url, CredentialsProvider credential, List<RefSpec> refs) throws GitAPIException {
        try (Git git = new Git(repository)) {
            return git.fetch().setRemote(url).setRefSpecs(refs).setTagOpt(TagOpt.NO_TAGS).setCredentialsProvider(credential).setTimeout(15).call();
        }
    }

    /** Transport seam for one frozen ref. A lease supplements, never replaces, non-force protection. */
    protected Iterable<PushResult> pushRemote(Repository repository, String url, CredentialsProvider credential,
                                               RefSpec ref, RefLeaseSpec lease) throws GitAPIException {
        try (Git git = new Git(repository)) {
            return git.push().setRemote(url).setCredentialsProvider(credential).setTimeout(15)
                    .setRefSpecs(ref).setRefLeaseSpecs(lease).setForce(false).call();
        }
    }

    private CredentialsProvider credentials(JSONObject config) {
        if (gitConfigCrypto == null || !GitConfigCrypto.ENCRYPTION_VERSION.equals(config.getString("encryptionVersion")))
            throw GitConfigValidator.error("credential_unavailable");
        return new UsernamePasswordCredentialsProvider("oauth2", gitConfigCrypto.decrypt(config.getString("tokenCiphertext")));
    }

    @Override
    public String repositoryKey(ApplicationInfo app) {
        String url = config(app).getString("repositoryUrl");
        if (StringUtils.isNotBlank(url)) {
            URI uri = URI.create(url).normalize();
            String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
            int port = uri.getPort();
            boolean standard = port == -1 || ("http".equals(scheme) && port == 80) || ("https".equals(scheme) && port == 443);
            String host = uri.getHost().toLowerCase(Locale.ROOT);
            if (host.indexOf(':') >= 0 && !host.startsWith("[")) host = "[" + host + "]";
            url = scheme + "://" + host + (standard ? "" : ":" + port) + uri.getRawPath();
        }
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(url.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception error) { throw new IllegalStateException(error); }
    }

    @Override
    public String buildLocalRepoPath(ApplicationInfo app) {
        config(app);
        Path root = repoRoot();
        String code = app.getApplicationId();
        if (StringUtils.isBlank(code) || !code.equals(code.trim()) || code.equals(".") || code.equals("..")
                || code.indexOf('/') >= 0 || code.indexOf('\\') >= 0 || code.indexOf(':') >= 0 || GitConfigValidator.containsControl(code)
                || code.matches(".*[<>\"|?*].*") || code.endsWith(".") || code.matches("(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\\..*)?")) throw error("path_invalid");
        Path repo = root.resolve(code).normalize();
        if (!Objects.equals(repo.getParent(), root)) throw error("path_invalid");
        rejectLinks(root, repo);
        return repo.toString();
    }

    /**
     * 配置的仓库根目录（绝对化、规范化，不解析符号链接）。
     * 存储位置本身允许位于符号链接之下（由配置方负责，如 macOS 的 /var），
     * 只有根目录内部的数据树不允许通过符号链接逃逸。
     */
    private Path repoRoot() {
        if (properties.getApp() == null || StringUtils.isBlank(properties.getApp().getRepoDir())) throw error("storage_missing");
        return Path.of(properties.getApp().getRepoDir()).toAbsolutePath().normalize();
    }

    @Override
    public JSONObject getRepositoryStatus(ApplicationInfo app, String branch) throws Exception {
        validateBranch(branch);
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            if (repo != null && head(repo, branch) == null) refresh(app, repo, List.of(branch), false);
            return JSONObject.of("initialized", repo != null, "branch", branch, "head", repo == null ? null : readHead(app, repo, branch),
                    "localHead", repo == null ? null : head(repo, branch), "repositoryKey", repositoryKey(app));
        });
    }

    @Override
    public <T> T withRepositoryLock(ApplicationInfo app, Callable<T> work) throws Exception {
        if (work == null) throw error("operation_invalid");
        Path path = Path.of(buildLocalRepoPath(app));
        ReentrantLock lock = LOCKS.computeIfAbsent(path, ignored -> new ReentrantLock(true));
        lock.lockInterruptibly();
        try {
            rejectLinks(repoRoot(), path);
            if (Files.exists(path)) {
                if (!Files.isDirectory(path) || !Files.isRegularFile(path.resolve("HEAD"))) throw error("storage_invalid");
                try (Git git = Git.open(path.toFile())) { assertLocalIdentity(app, git.getRepository()); }
            }
            return work.call();
        }
        finally { lock.unlock(); }
    }

    @Override
    public JSONObject getRemoteStatus(ApplicationInfo app) throws Exception {
        JSONObject configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) return JSONObject.of("enabled", false,
                "developmentHead", null, "releaseHead", null);
        try {
            Collection<Ref> refs = readRemoteRefs(configuration.getString("repositoryUrl"), credentials(configuration));
            return JSONObject.of("enabled", true,
                    "developmentHead", find(refs, "refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH),
                    "releaseHead", find(refs, "refs/heads/" + GitConfigValidator.RELEASE_BRANCH));
        } catch (ObjectException known) { throw known; }
        catch (Exception failure) { throw error("remote_unavailable"); }
    }

    @Override
    public JSONObject getRemoteTagStatus(ApplicationInfo app, String name) throws Exception {
        validateTag(name);
        JSONObject configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) throw GitConfigValidator.error("url_required");
        try {
            Collection<Ref> refs = readRemoteRefs(configuration.getString("repositoryUrl"), credentials(configuration));
            String refName = "refs/tags/" + name, tagId = find(refs, refName), commit = find(refs, refName + "^{}");
            for (Ref ref : refs) if (refName.equals(ref.getName()) && ref.getPeeledObjectId() != null) commit = ref.getPeeledObjectId().name();
            return JSONObject.of("tagName", name, "tagObjectId", tagId, "commitId", commit);
        } catch (ObjectException known) { throw known; }
        catch (Exception failure) { throw error("remote_unavailable"); }
    }

    @Override
    public JSONObject createAnnotatedTag(ApplicationInfo app, String name, String commitId, String operationId, String note) throws Exception {
        validateTag(name); validateSha(commitId, false);
        if (!name.startsWith(GitConfigValidator.TAG_PREFIX)) throw error("tag_invalid");
        if (operationId == null || !operationId.matches("[A-Za-z0-9_-]{22}")) throw error("operation_invalid");
        if (note == null || note.length() > 2000 || note.indexOf('\u0000') >= 0) throw error("message_invalid");
        String message = note + "\n\nLocode-Operation: " + operationId + "\n";
        JSONObject configuration = config(app);
        return locked(app, false, repo -> {
            if (repo == null) throw error("commit_missing");
            try (RevWalk walk = new RevWalk(repo); ObjectInserter inserter = repo.newObjectInserter()) {
                RevCommit commit = walk.parseCommit(ObjectId.fromString(commitId));
                Ref existing = repo.exactRef("refs/tags/" + name);
                if (existing != null) {
                    RevTag tag = walk.parseTag(existing.getObjectId());
                    if (!tag.getObject().equals(commit) || !message.equals(tag.getFullMessage()) || !name.equals(tag.getTagName())) throw error("tag_conflict");
                    return tagResult(tag, true);
                }
                TagBuilder tag = new TagBuilder(); tag.setTag(name); tag.setObjectId(commit);
                tag.setTagger(new PersonIdent(configuration.getString("authorName"), configuration.getString("authorEmail"))); tag.setMessage(message);
                ObjectId id = inserter.insert(tag); inserter.flush();
                RefUpdate update = repo.updateRef("refs/tags/" + name);
                update.setExpectedOldObjectId(ObjectId.zeroId()); update.setNewObjectId(id);
                RefUpdate.Result result = update.update();
                if (result != RefUpdate.Result.NEW) throw error("tag_conflict");
                return tagResult(walk.parseTag(id), false);
            }
        });
    }

    @Override
    public JSONObject readTag(ApplicationInfo app, String name) throws Exception {
        validateTag(name);
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            if (repo == null) return null;
            Ref reference = repo.exactRef("refs/tags/" + name);
            if (reference == null && config(app).getBooleanValue("enabled") && name.startsWith(GitConfigValidator.TAG_PREFIX)) {
                reference = repo.exactRef(cacheRef(app, "refs/tags/" + name));
                if (reference == null) {
                    String source = "refs/tags/" + name; JSONObject configuration = config(app); CredentialsProvider credential = credentials(configuration);
                    String objectId = find(readRemoteRefs(configuration.getString("repositoryUrl"), credential), source);
                    if (objectId != null) {
                        fetchSyncObjects(app, repo, credential, Map.of(source, objectId));
                        if (syncObject(app, repo, source, objectId).reason() != null) throw error("archive_invalid");
                        RefUpdate update = repo.updateRef(cacheRef(app, source)); update.setExpectedOldObjectId(ObjectId.zeroId()); update.setNewObjectId(ObjectId.fromString(objectId));
                        if (update.update() != RefUpdate.Result.NEW) throw error("remote_head_changed");
                        reference = repo.exactRef(cacheRef(app, source));
                    }
                }
            }
            if (reference == null) return null;
            try (RevWalk walk = new RevWalk(repo)) {
                RevTag tag = walk.parseTag(reference.getObjectId());
                if (!name.equals(tag.getTagName()) || !(walk.parseAny(tag.getObject()) instanceof RevCommit)) throw error("tag_conflict");
                return tagResult(tag, true);
            }
        });
    }

    @Override
    public JSONObject pushTag(ApplicationInfo app, String name, String tagId, String commitId) throws Exception {
        validateTag(name); validateSha(tagId, false); validateSha(commitId, false);
        if (!name.startsWith(GitConfigValidator.TAG_PREFIX)) throw error("tag_invalid");
        JSONObject configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) throw GitConfigValidator.error("url_required");
        CredentialsProvider credential = credentials(configuration);
        return withRepositoryLock(app, () -> {
            JSONObject local = readTag(app, name);
            if (local == null || !tagId.equals(local.getString("tagObjectId")) || !commitId.equals(local.getString("commitId"))) throw error("tag_conflict");
            String url = configuration.getString("repositoryUrl"), refName = "refs/tags/" + name;
            try {
                String remote = find(readRemoteRefs(url, credential), refName);
                if (remote != null && !tagId.equals(remote)) throw error("tag_conflict");
                if (remote == null) locked(app, false, repo -> {
                    try (Git git = new Git(repo)) {
                        for (PushResult result : git.push().setRemote(url).setCredentialsProvider(credential).setTimeout(15)
                                .setRefSpecs(new RefSpec(refName + ":" + refName)).setForce(false).call()) {
                            RemoteRefUpdate update = result.getRemoteUpdate(refName);
                            if (update == null || (update.getStatus() != RemoteRefUpdate.Status.OK && update.getStatus() != RemoteRefUpdate.Status.UP_TO_DATE)) throw error("push_rejected");
                        }
                    }
                    return null;
                });
                Collection<Ref> refs = readRemoteRefs(url, credential);
                if (!tagId.equals(find(refs, refName))) throw error("remote_not_verified");
                for (Ref ref : refs) if (refName.equals(ref.getName()) && ref.getPeeledObjectId() != null
                        && !commitId.equals(ref.getPeeledObjectId().name())) throw error("remote_not_verified");
                return JSONObject.of("remoteVerified", true, "remoteTagObjectId", tagId, "remoteCommitId", commitId);
            } catch (ObjectException known) { throw known; }
            catch (Exception failure) { throw error("remote_unavailable"); }
        });
    }

    private static JSONObject tagResult(RevTag tag, boolean reused) {
        String message = tag.getFullMessage(), marker = "\n\nLocode-Operation: ";
        int index = message.lastIndexOf(marker);
        String operation = index >= 0 && message.endsWith("\n") ? message.substring(index + marker.length(), message.length() - 1) : null;
        if (operation == null || !operation.matches("[A-Za-z0-9_-]{22}")) throw error("tag_conflict");
        return JSONObject.of("tagName", tag.getTagName(), "tagObjectId", tag.name(), "commitId", tag.getObject().name(),
                "operationId", operation, "created", !reused);
    }

    private static void validateTag(String name) {
        if (StringUtils.isBlank(name) || name.startsWith("refs/") || name.length() > 240 || !Repository.isValidRefName("refs/tags/" + name)) throw error("tag_invalid");
    }

    @Override
    public JSONObject createSnapshotCommit(ApplicationInfo app, Map<String, byte[]> files, String branch,
            String expectedHead, String operationId, String message) throws Exception {
        validateBranch(branch); validateSha(expectedHead, true);
        if (operationId == null || !operationId.matches("[A-Za-z0-9_-]{22}")) throw error("operation_invalid");
        if (StringUtils.isBlank(message) || message.length() > 2000 || message.indexOf('\u0000') >= 0) throw error("message_invalid");
        Map<String, byte[]> nativeFiles = validatedFiles(files);
        if (!nativeFiles.keySet().equals(controlledTree(app, nativeFiles).keySet())) throw error("tree_invalid");
        JSONObject configuration = config(app);
        return locked(app, true, repo -> {
            String localHead = head(repo, branch);
            if (localHead == null) refresh(app, repo, List.of(branch), false);
            String current = readHead(app, repo, branch);
            Map<String, byte[]> frozen = new LinkedHashMap<>(nativeFiles);
            if (current != null) {
                Map<String, byte[]> previous = rawTree(repo, current), owned = controlledTree(app, previous);
                for (Map.Entry<String, byte[]> file : previous.entrySet()) if (!owned.containsKey(file.getKey())) {
                    if (frozen.containsKey(file.getKey())) throw error("tree_invalid");
                    frozen.put(file.getKey(), file.getValue());
                }
                frozen = validatedFiles(frozen);
            }
            try (ObjectInserter inserter = repo.newObjectInserter(); RevWalk walk = new RevWalk(repo)) {
                DirCache cache = DirCache.newInCore();
                DirCacheBuilder builder = cache.builder();
                List<DirCacheEntry> entries = new ArrayList<>();
                for (Map.Entry<String, byte[]> file : frozen.entrySet()) {
                    DirCacheEntry entry = new DirCacheEntry(file.getKey());
                    entry.setFileMode(FileMode.REGULAR_FILE);
                    entry.setObjectId(inserter.insert(Constants.OBJ_BLOB, file.getValue()));
                    entries.add(entry);
                }
                entries.sort((first, second) -> Arrays.compareUnsigned(first.getRawPath(), second.getRawPath()));
                for (DirCacheEntry entry : entries) builder.add(entry);
                builder.finish();
                ObjectId tree = cache.writeTree(inserter);
                String footer = "\n\nLocode-Operation: " + operationId + "\n";
                if (!Objects.equals(current, expectedHead)) {
                    if (current != null) {
                        RevCommit existing = walk.parseCommit(ObjectId.fromString(current));
                        if (existing.getTree().equals(tree) && existing.getFullMessage().equals(message + footer))
                            return commitResult(existing, branch, true);
                    }
                    throw error("head_changed");
                }
                PersonIdent author = new PersonIdent(configuration.getString("authorName"), configuration.getString("authorEmail"));
                CommitBuilder commit = new CommitBuilder();
                commit.setTreeId(tree);
                if (current != null) commit.setParentId(ObjectId.fromString(current));
                commit.setAuthor(author); commit.setCommitter(author); commit.setMessage(message + footer);
                ObjectId commitId = inserter.insert(commit); inserter.flush();
                RefUpdate update = repo.updateRef("refs/heads/" + branch);
                update.setExpectedOldObjectId(localHead == null ? ObjectId.zeroId() : ObjectId.fromString(localHead));
                update.setNewObjectId(commitId); update.setRefLogMessage("Locode operation " + operationId, false);
                RefUpdate.Result updated = update.update();
                if (updated != RefUpdate.Result.NEW && updated != RefUpdate.Result.FAST_FORWARD && updated != RefUpdate.Result.NO_CHANGE)
                    throw error("head_changed");
                return commitResult(walk.parseCommit(commitId), branch, false);
            }
        });
    }

    @Override
    public JSONArray getCommits(ApplicationInfo app, String branch, int count) throws Exception {
        validateBranch(branch);
        if (count < 1 || count > 100) throw error("history_limit");
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            JSONArray result = new JSONArray();
            if (repo != null && head(repo, branch) == null) refresh(app, repo, List.of(branch), false);
            if (repo == null || readHead(app, repo, branch) == null) return result;
            try (RevWalk walk = new RevWalk(repo)) {
                RevCommit commit = walk.parseCommit(ObjectId.fromString(readHead(app, repo, branch)));
                boolean currentHead = true;
                while (commit != null) {
                    if (!currentHead && !hasManifest(repo, commit)) break;
                    Map<String, byte[]> managed = controlledTree(app, rawTree(repo, commit.name()));
                    JSONObject item = commitResult(commit, branch, false);
                    item.put("packageScope", JSON.parseObject(managed.get(ProjectArchiveIO.MANIFEST_PATH)).getString("packageScope"));
                    result.add(item);
                    if (result.size() == count) break;
                    commit = commit.getParentCount() == 0 ? null : walk.parseCommit(commit.getParent(0));
                    currentHead = false;
                }
            }
            return result;
        });
    }

    @Override
    public JSONObject getObjectHistory(ApplicationInfo app, String branch, String kind, String sourceId,
                                       int count) throws Exception {
        validateBranch(branch);
        if (count < 1 || count > 100) throw error("history_limit");
        Map<String, String> fields = Map.of("page", "pageId", "api", "optApiId", "flow", "flowCode", "document", "docId");
        if (kind == null || !fields.containsKey(kind) || sourceId == null || sourceId.isBlank() || sourceId.length() > 160
                || GitConfigValidator.containsControl(sourceId)) throw error("object_identity_invalid");
        JSONObject sourceKey = JSONObject.of(fields.get(kind), sourceId);
        JSONObject objectKey = ProjectArchiveSupport.objectKey(kind, sourceKey);
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            JSONArray result = new JSONArray();
            if (repo != null && head(repo, branch) == null) refresh(app, repo, List.of(branch), false);
            String headId = repo == null ? null : readHead(app, repo, branch);
            JSONObject view = JSONObject.of("kind", kind, "sourceId", sourceId, "branch", branch,
                    "head", headId, "commits", result);
            if (headId == null) return view;
            try (RevWalk walk = new RevWalk(repo)) {
                RevCommit commit = walk.parseCommit(ObjectId.fromString(headId));
                ManagedObjectVersion current = objectVersion(controlledTree(app, rawTree(repo, commit.name())), objectKey);
                // Product writes form a forward, first-parent history. Compare the same typed
                // object across manifests so file moves work and unrelated project edits vanish.
                while (commit != null) {
                    RevCommit parent = commit.getParentCount() == 0 ? null : walk.parseCommit(commit.getParent(0));
                    if (parent != null && !hasManifest(repo, parent)) parent = null;
                    ManagedObjectVersion previous = parent == null ? null
                            : objectVersion(controlledTree(app, rawTree(repo, parent.name())), objectKey);
                    if (current != null && !current.equals(previous)) {
                        JSONObject item = commitResult(commit, branch, false);
                        item.put("path", current.path()); item.put("state", current.state());
                        item.put("version", current.version()); item.put("sha256", current.sha256());
                        result.add(item);
                        if (result.size() == count) break;
                    }
                    commit = parent; current = previous;
                }
            }
            return view;
        });
    }

    private record ManagedObjectVersion(String path, String state, String version, String sha256) { }

    /** The first non-managed ancestor ends history; a present manifest always requires validation. */
    private static boolean hasManifest(Repository repo, RevCommit commit) throws IOException {
        try (TreeWalk file = TreeWalk.forPath(repo, ProjectArchiveIO.MANIFEST_PATH, commit.getTree())) {
            return file != null;
        }
    }

    private static ManagedObjectVersion objectVersion(Map<String, byte[]> files, JSONObject objectKey) {
        JSONObject manifest = JSON.parseObject(files.get(ProjectArchiveIO.MANIFEST_PATH));
        if (!"DRAFT".equals(manifest.getString("snapshotType"))) throw error("archive_invalid");
        for (Object objectValue : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) objectValue;
            if (!objectKey.equals(object.getJSONObject("objectKey"))) continue;
            JSONObject selected = null;
            long publishedVersion = Long.MIN_VALUE;
            for (Object definitionValue : object.getJSONArray("definitions")) {
                JSONObject definition = (JSONObject) definitionValue;
                if ("document".equals(objectKey.getString("kind"))) {
                    if (!"CURRENT".equals(definition.getString("state")) || selected != null) throw error("archive_invalid");
                    selected = definition;
                    continue;
                }
                if ("DRAFT".equals(definition.getString("state"))) { selected = definition; break; }
                if ("PUBLISHED".equals(definition.getString("state"))) {
                    // Page/API publication versions are opaque publication digests and each
                    // has one native formal definition. Only workflow versions are numeric.
                    long version = 0;
                    if ("flow".equals(objectKey.getString("kind"))) {
                        try { version = Integer.parseInt(definition.getString("version")); }
                        catch (NumberFormatException invalid) { throw error("archive_invalid"); }
                        if (version < 1) throw error("archive_invalid");
                    } else if (selected != null) throw error("archive_invalid");
                    if (selected == null || version > publishedVersion) { selected = definition; publishedVersion = version; }
                }
            }
            if (selected == null) throw error("archive_invalid");
            for (Object locationValue : selected.getJSONArray("locations")) {
                JSONObject location = (JSONObject) locationValue;
                if (!"BODY".equals(location.getString("role"))) continue;
                String path = location.getString("path");
                if (location.get("pointer") != null || !files.containsKey(path)) throw error("archive_invalid");
                if ("document".equals(objectKey.getString("kind"))) {
                    JSONObject body = JSON.parseObject(files.get(path));
                    String docType = body.getString("docType");
                    if (docType == null || docType.isBlank() || ApplicationDocument.isSingletonDocType(docType)
                            || !Objects.equals(body.getString("docId"), object.getJSONObject("sourceKey").getString("docId"))
                            || !Objects.equals(body.getString("applicationId"), manifest.getString("sourceApplicationId"))
                            || Boolean.TRUE.equals(body.get("deleted")) || "T".equals(body.get("deleted"))) throw error("object_unavailable");
                }
                return new ManagedObjectVersion(path, selected.getString("state"), selected.getString("version"),
                        ProjectArchiveSupport.sha256(files.get(path)));
            }
            throw error("archive_invalid");
        }
        return null;
    }

    @Override
    public Map<String, byte[]> readDevelopmentCommit(ApplicationInfo app, String commitId) throws Exception {
        validateSha(commitId, false);
        String branch = GitConfigValidator.DEVELOPMENT_BRANCH;
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            if (repo == null) throw error("commit_missing");
            if (head(repo, branch) == null) refresh(app, repo, List.of(branch), false);
            String headId = readHead(app, repo, branch);
            if (headId == null) throw error("commit_missing");
            try (RevWalk walk = new RevWalk(repo)) {
                RevCommit commit = walk.parseCommit(ObjectId.fromString(headId));
                while (hasManifest(repo, commit)) {
                    if (commit.name().equals(commitId)) return controlledTree(app, rawTree(repo, commitId));
                    if (commit.getParentCount() == 0) break;
                    commit = walk.parseCommit(commit.getParent(0));
                }
            }
            throw error("commit_missing");
        });
    }

    @Override
    public Map<String, byte[]> readCommit(ApplicationInfo app, String commitId) throws Exception {
        validateSha(commitId, false);
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            if (repo == null) throw error("commit_missing");
            ensureCommit(app, repo, commitId);
            return Collections.unmodifiableMap(controlledTree(app, rawTree(repo, commitId)));
        });
    }

    @Override
    public JSONArray getDiff(ApplicationInfo app, String oldId, String newId) throws Exception {
        validateSha(oldId, false); validateSha(newId, false);
        return locked(app, config(app).getBooleanValue("enabled"), repo -> {
            if (repo == null) throw error("commit_missing");
            ensureCommit(app, repo, oldId); ensureCommit(app, repo, newId);
            Set<String> managed = new HashSet<>(controlledTree(app, rawTree(repo, oldId)).keySet()); managed.addAll(controlledTree(app, rawTree(repo, newId)).keySet());
            try (RevWalk walk = new RevWalk(repo); ObjectReader reader = repo.newObjectReader(); Git git = new Git(repo)) {
                CanonicalTreeParser oldTree = new CanonicalTreeParser(), newTree = new CanonicalTreeParser();
                oldTree.reset(reader, walk.parseCommit(ObjectId.fromString(oldId)).getTree());
                newTree.reset(reader, walk.parseCommit(ObjectId.fromString(newId)).getTree());
                JSONArray result = new JSONArray();
                for (DiffEntry entry : git.diff().setOldTree(oldTree).setNewTree(newTree).call()) if (managed.contains(entry.getOldPath()) || managed.contains(entry.getNewPath()))
                    result.add(JSONObject.of("changeType", entry.getChangeType().name(), "oldPath", entry.getOldPath(), "newPath", entry.getNewPath()));
                return result;
            }
        });
    }

    /** Fetches objects for comparison only; no local branch/tag/HEAD or platform data is changed. */
    @Override
    public JSONObject previewSync(ApplicationInfo app) throws Exception {
        JSONObject configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) throw GitConfigValidator.error("url_required");
        CredentialsProvider credential = credentials(configuration);
        return locked(app, true, repo -> {
            Map<String, String> remote = advertisedSyncRefs(app, credential);
            Set<String> names = new TreeSet<>(remote.keySet());
            names.add("refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH);
            names.add("refs/heads/" + GitConfigValidator.RELEASE_BRANCH);
            for (Ref ref : repo.getRefDatabase().getRefsByPrefix("refs/tags/" + GitConfigValidator.TAG_PREFIX))
                names.add(ref.getName());
            if (names.size() > MAX_SYNC_REFS) throw error("tree_too_large");
            fetchSyncObjects(app, repo, credential, remote);
            JSONArray rows = new JSONArray();
            for (String ref : names) {
                String localId = refId(repo, ref), remoteId = remote.get(ref);
                JSONObject row = JSONObject.of("ref", ref, "kind", ref.startsWith("refs/heads/") ? "BRANCH" : "TAG",
                        "action", "NONE", "localObjectId", localId, "remoteObjectId", remoteId, "desiredObjectId", localId);
                SyncObject localObject = localId == null ? null : syncObject(app, repo, ref, localId);
                SyncObject remoteObject = remoteId == null ? null : syncObject(app, repo, ref, remoteId);
                String reason = localObject != null && localObject.reason() != null ? localObject.reason()
                        : remoteObject != null ? remoteObject.reason() : null;
                if (reason != null) conflict(row, reason);
                else if (Objects.equals(localId, remoteId)) {
                    if (localObject != null) row.put("commitId", localObject.commitId());
                } else if (localId == null) {
                    row.put("action", "FETCH"); row.put("desiredObjectId", remoteId); row.put("commitId", remoteObject.commitId());
                } else if (remoteId == null) {
                    row.put("action", "PUSH"); row.put("commitId", localObject.commitId());
                } else if ("TAG".equals(row.getString("kind"))) conflict(row, "TAG_CONFLICT");
                else try (RevWalk walk = new RevWalk(repo)) {
                    RevCommit local = walk.parseCommit(ObjectId.fromString(localId)), distant = walk.parseCommit(ObjectId.fromString(remoteId));
                    if (walk.isMergedInto(local, distant)) {
                        row.put("action", "FETCH"); row.put("desiredObjectId", remoteId); row.put("commitId", remoteObject.commitId());
                    } else if (walk.isMergedInto(distant, local)) {
                        row.put("action", "PUSH"); row.put("commitId", localObject.commitId());
                    } else conflict(row, "DIVERGED");
                } catch (IOException invalidHistory) { conflict(row, "INVALID_ARCHIVE"); }
                rows.add(row);
            }
            return JSONObject.of("rows", rows, "remoteEnabled", true);
        });
    }

    @Override
    public JSONObject synchronizeRef(ApplicationInfo app, JSONObject frozenRow) throws Exception {
        JSONObject row = validateSyncRow(app, frozenRow), configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) throw GitConfigValidator.error("url_required");
        if (row.getBooleanValue("skipped")) return row;
        if ("CONFLICT".equals(row.getString("action"))) throw error("head_changed");
        CredentialsProvider credential = credentials(configuration);
        return locked(app, true, repo -> {
            String ref = row.getString("ref"), desired = row.getString("desiredObjectId"), action = row.getString("action");
            String local = refId(repo, ref);
            Map<String, String> remote = advertisedSyncRefs(app, credential);
            String distant = remote.get(ref);
            boolean completed = Objects.equals(local, desired) && Objects.equals(distant, desired);
            if (!completed && (!Objects.equals(local, row.getString("localObjectId")) || !Objects.equals(distant, row.getString("remoteObjectId"))))
                throw error("remote_head_changed");
            // The same frozen receipt is returned when a preceding response/journal write was lost.
            if (!completed) fetchSyncObjects(app, repo, credential, distant == null ? Map.of() : Map.of(ref, distant));
            if (desired != null) {
                SyncObject target = syncObject(app, repo, ref, desired);
                if (target.reason() != null || !Objects.equals(target.commitId(), row.getString("commitId"))) throw error("archive_invalid");
            }
            if (!completed && "FETCH".equals(action)) {
                if (local != null && "TAG".equals(row.getString("kind"))) throw error("tag_conflict");
                if (local != null) try (RevWalk walk = new RevWalk(repo)) {
                    if (!walk.isMergedInto(walk.parseCommit(ObjectId.fromString(local)), walk.parseCommit(ObjectId.fromString(desired)))) throw error("head_changed");
                }
                RefUpdate update = repo.updateRef(ref);
                update.setExpectedOldObjectId(local == null ? ObjectId.zeroId() : ObjectId.fromString(local));
                update.setNewObjectId(ObjectId.fromString(desired));
                RefUpdate.Result updated = update.update();
                if (!Set.of(RefUpdate.Result.NEW, RefUpdate.Result.FAST_FORWARD, RefUpdate.Result.NO_CHANGE).contains(updated)) throw error("head_changed");
            } else if (!completed && "PUSH".equals(action)) {
                if (distant != null && "TAG".equals(row.getString("kind"))) throw error("tag_conflict");
                if (distant != null) try (RevWalk walk = new RevWalk(repo)) {
                    if (!walk.isMergedInto(walk.parseCommit(ObjectId.fromString(distant)), walk.parseCommit(ObjectId.fromString(desired)))) throw error("remote_head_changed");
                }
                boolean seen = false;
                for (PushResult pushed : pushRemote(repo, configuration.getString("repositoryUrl"), credential,
                        new RefSpec(desired + ":" + ref), new RefLeaseSpec(ref, distant == null ? ObjectId.zeroId().name() : distant))) {
                    RemoteRefUpdate update = pushed.getRemoteUpdate(ref);
                    if (update == null || !Set.of(RemoteRefUpdate.Status.OK, RemoteRefUpdate.Status.UP_TO_DATE).contains(update.getStatus())) throw error("push_rejected");
                    seen = true;
                }
                if (!seen) throw error("push_rejected");
            } else if (!completed) throw error("head_changed");
            if (!Objects.equals(desired, refId(repo, ref)) || !Objects.equals(desired, advertisedSyncRefs(app, credential).get(ref)))
                throw error("remote_not_verified");
            return syncReceipt(row);
        });
    }

    /** Final evidence read: a previously completed step may have drifted while another ref was processed. */
    @Override
    public JSONObject verifySynchronizedRef(ApplicationInfo app, JSONObject frozenRow) throws Exception {
        JSONObject row = validateSyncRow(app, frozenRow), configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) throw GitConfigValidator.error("url_required");
        if (row.getBooleanValue("skipped")) return row;
        if ("CONFLICT".equals(row.getString("action"))) throw error("head_changed");
        CredentialsProvider credential = credentials(configuration);
        return locked(app, false, repo -> {
            if (repo == null) throw error("head_changed");
            String ref = row.getString("ref"), desired = row.getString("desiredObjectId");
            if (!Objects.equals(desired, refId(repo, ref)) || !Objects.equals(desired, advertisedSyncRefs(app, credential).get(ref))) throw error("remote_head_changed");
            if (desired != null) {
                SyncObject target = syncObject(app, repo, ref, desired);
                if (target.reason() != null || !Objects.equals(target.commitId(), row.getString("commitId"))) throw error("archive_invalid");
            }
            return syncReceipt(row);
        });
    }

    private static JSONObject syncReceipt(JSONObject row) {
        JSONObject receipt = JSON.parseObject(row.toJSONString(com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
        receipt.put("localObjectId", row.get("desiredObjectId")); receipt.put("remoteObjectId", row.get("desiredObjectId")); receipt.put("synchronized", true);
        return receipt;
    }

    private Map<String, String> advertisedSyncRefs(ApplicationInfo app, CredentialsProvider credential) throws Exception {
        try {
            Map<String, String> result = new TreeMap<>();
            for (Ref ref : readRemoteRefs(config(app).getString("repositoryUrl"), credential))
                if (syncRefAllowed(ref.getName()) && ref.getObjectId() != null) result.put(ref.getName(), ref.getObjectId().name());
            if (result.size() > MAX_SYNC_REFS) throw error("tree_too_large");
            return result;
        } catch (ObjectException known) { throw known; }
        catch (Exception unavailable) { throw error("remote_unavailable"); }
    }

    private void fetchSyncObjects(ApplicationInfo app, Repository repo, CredentialsProvider credential, Map<String, String> refs) throws Exception {
        if (refs.isEmpty()) return;
        List<RefSpec> missing = new ArrayList<>();
        for (Map.Entry<String, String> ref : refs.entrySet()) if (!repo.getObjectDatabase().has(ObjectId.fromString(ref.getValue()))) missing.add(new RefSpec(ref.getKey()));
        if (missing.isEmpty()) return;
        FetchResult fetched;
        try { fetched = fetchRemote(repo, config(app).getString("repositoryUrl"), credential, missing); }
        catch (Exception unavailable) { throw error("remote_unavailable"); }
        for (RefSpec spec : missing) {
            Ref actual = fetched.getAdvertisedRef(spec.getSource());
            if (actual == null || actual.getObjectId() == null || !refs.get(spec.getSource()).equals(actual.getObjectId().name())) throw error("remote_head_changed");
        }
    }

    private record SyncObject(String commitId, String reason) { }

    private SyncObject syncObject(ApplicationInfo app, Repository repo, String ref, String objectId) {
        try (RevWalk walk = new RevWalk(repo)) {
            RevObject object = walk.parseAny(ObjectId.fromString(objectId)); RevCommit commit;
            boolean tag = ref.startsWith("refs/tags/");
            if (tag) {
                if (!(object instanceof RevTag version) || !ref.substring("refs/tags/".length()).equals(version.getTagName())
                        || !(walk.parseAny(version.getObject()) instanceof RevCommit target)) return new SyncObject(null, "INVALID_TAG");
                commit = target;
            } else if (object instanceof RevCommit target) commit = target;
            else return new SyncObject(null, "INVALID_ARCHIVE");
            Map<String, byte[]> raw = rawTree(repo, commit.name()); byte[] manifestBytes = raw.get(ProjectArchiveIO.MANIFEST_PATH);
            JSONObject manifest = manifestBytes == null ? null : JSON.parseObject(manifestBytes);
            if (manifest == null) return new SyncObject(null, "INVALID_ARCHIVE");
            if (!Objects.equals(app.getProjectIdentity(), manifest.getString("sourceProjectIdentity"))
                    || !Objects.equals(app.getApplicationId(), manifest.getString("sourceApplicationId"))
                    || !Objects.equals(app.getTopUnit(), manifest.getString("sourceTopUnit"))) return new SyncObject(null, "FOREIGN_PROJECT");
            ProjectArchivePackage archive = ProjectArchiveIO.readTree(controlledTree(app, raw));
            String expected = ref.equals("refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH) ? "DRAFT" : "RELEASE";
            if (!expected.equals(archive.manifest().getString("snapshotType")) || "RELEASE".equals(expected)
                    && !"FULL".equals(archive.manifest().getString("packageScope"))) return new SyncObject(null, "INVALID_ARCHIVE");
            return new SyncObject(commit.name(), null);
        } catch (Exception invalid) { return new SyncObject(null, "INVALID_ARCHIVE"); }
    }

    private static void conflict(JSONObject row, String reason) { row.put("action", "CONFLICT"); row.put("desiredObjectId", null); row.put("reason", reason); }
    private static String refId(Repository repo, String ref) throws IOException { Ref value = repo.exactRef(ref); return value == null || value.getObjectId() == null ? null : value.getObjectId().name(); }
    private static boolean syncRefAllowed(String ref) {
        return ref.equals("refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH) || ref.equals("refs/heads/" + GitConfigValidator.RELEASE_BRANCH)
                || ref.startsWith("refs/tags/" + GitConfigValidator.TAG_PREFIX) && !ref.endsWith("^{}") && Repository.isValidRefName(ref);
    }
    private JSONObject validateSyncRow(ApplicationInfo app, JSONObject frozen) {
        Set<String> fields = Set.of("ref", "kind", "action", "localObjectId", "remoteObjectId", "desiredObjectId", "commitId", "reason", "skipped");
        if (frozen == null || !fields.containsAll(frozen.keySet()) || !frozen.keySet().containsAll(Set.of("ref", "kind", "action", "localObjectId", "remoteObjectId", "desiredObjectId"))
                || !(frozen.get("ref") instanceof String ref) || !syncRefAllowed(ref)
                || !Objects.equals(frozen.getString("kind"), ref.startsWith("refs/heads/") ? "BRANCH" : "TAG")
                || !Set.of("PUSH", "FETCH", "NONE", "CONFLICT").contains(frozen.getString("action"))
                || frozen.containsKey("skipped") && !(frozen.get("skipped") instanceof Boolean)) throw error("operation_invalid");
        for (String field : List.of("localObjectId", "remoteObjectId", "desiredObjectId", "commitId")) validateSha(frozen.getString(field), true);
        String action = frozen.getString("action"), desired = frozen.getString("desiredObjectId");
        if ("PUSH".equals(action) && (desired == null || !desired.equals(frozen.getString("localObjectId")))
                || "FETCH".equals(action) && (desired == null || !desired.equals(frozen.getString("remoteObjectId")))
                || "NONE".equals(action) && (!Objects.equals(frozen.getString("localObjectId"), frozen.getString("remoteObjectId"))
                    || !Objects.equals(desired, frozen.getString("localObjectId")))) throw error("operation_invalid");
        return JSON.parseObject(frozen.toJSONString(com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
    }

    @Override
    public JSONObject pushBranch(ApplicationInfo app, String branch, String commitId, String expectedRemoteHead) throws Exception {
        validateBranch(branch); validateSha(commitId, false); validateSha(expectedRemoteHead, true);
        JSONObject configuration = config(app);
        if (!configuration.getBooleanValue("enabled")) throw GitConfigValidator.error("url_required");
        CredentialsProvider credential = credentials(configuration);
        return locked(app, false, repo -> {
            if (repo == null || !commitId.equals(head(repo, branch))) throw error("head_changed");
            String refName = "refs/heads/" + branch;
            String url = configuration.getString("repositoryUrl");
            try {
                String remoteHead = find(readRemoteRefs(url, credential), refName);
                if (!Objects.equals(remoteHead, expectedRemoteHead) && !commitId.equals(remoteHead)) throw error("remote_head_changed");
                if (!commitId.equals(remoteHead)) {
                    try (Git git = new Git(repo)) {
                        for (PushResult result : git.push().setRemote(url).setCredentialsProvider(credential).setTimeout(15)
                                .setRefSpecs(new RefSpec(refName + ":" + refName)).setForce(false).call()) {
                            RemoteRefUpdate update = result.getRemoteUpdate(refName);
                            if (update == null || (update.getStatus() != RemoteRefUpdate.Status.OK && update.getStatus() != RemoteRefUpdate.Status.UP_TO_DATE))
                                throw error("push_rejected");
                        }
                    }
                }
                if (!commitId.equals(find(readRemoteRefs(url, credential), refName))) throw error("remote_not_verified");
                return JSONObject.of("branch", branch, "commitId", commitId, "remoteVerified", true);
            } catch (ObjectException known) { throw known; }
            catch (Exception failure) { throw error("remote_unavailable"); }
        });
    }

    private <T> T locked(ApplicationInfo app, boolean create, RepositoryAction<T> action) throws Exception {
        Path path = Path.of(buildLocalRepoPath(app));
        ReentrantLock lock = LOCKS.computeIfAbsent(path, ignored -> new ReentrantLock(true));
        lock.lockInterruptibly();
        try {
            rejectLinks(repoRoot(), path);
            if (!Files.exists(path)) {
                if (!create) return action.run(null);
                Files.createDirectories(path);
                try (Git initialized = Git.init().setBare(true).setInitialBranch(GitConfigValidator.DEVELOPMENT_BRANCH).setDirectory(path.toFile()).call()) {
                    StoredConfig stored = initialized.getRepository().getConfig();
                    stored.setString("locode", "project", "identity", app.getProjectIdentity());
                    stored.setString("locode", "project", "applicationId", app.getApplicationId());
                    stored.setString("locode", "project", "topUnit", app.getTopUnit()); stored.save();
                }
            }
            if (!Files.isDirectory(path) || !Files.isRegularFile(path.resolve("HEAD"))) throw error("storage_invalid");
            try (Git git = Git.open(path.toFile())) {
                assertLocalIdentity(app, git.getRepository());
                return action.run(git.getRepository());
            }
        } finally { lock.unlock(); }
    }

    private static void assertLocalIdentity(ApplicationInfo app, Repository repository) {
        StoredConfig stored = repository.getConfig();
        if (!repository.isBare() || !Objects.equals(app.getProjectIdentity(), stored.getString("locode", "project", "identity"))
                || !Objects.equals(app.getApplicationId(), stored.getString("locode", "project", "applicationId"))
                || !Objects.equals(app.getTopUnit(), stored.getString("locode", "project", "topUnit"))) throw error("storage_invalid");
    }

    private void ensureCommit(ApplicationInfo app, Repository repo, String commitId) throws Exception {
        if (!repo.getObjectDatabase().has(ObjectId.fromString(commitId))) {
            refresh(app, repo, List.of(GitConfigValidator.DEVELOPMENT_BRANCH, GitConfigValidator.RELEASE_BRANCH), true);
        }
        if (!repo.getObjectDatabase().has(ObjectId.fromString(commitId))) throw error("commit_missing");
    }

    private void refresh(ApplicationInfo app, Repository repo, List<String> branches, boolean tags) throws Exception {
        JSONObject config = config(app); if (!config.getBooleanValue("enabled")) return;
        for (String branch : branches) if (!Set.of(GitConfigValidator.DEVELOPMENT_BRANCH, GitConfigValidator.RELEASE_BRANCH).contains(branch)) throw error("branch_invalid");
        try {
            CredentialsProvider credential = credentials(config);
            Collection<Ref> advertised = readRemoteRefs(config.getString("repositoryUrl"), credential);
            List<String> sources = new ArrayList<>();
            for (String branch : branches) {
                if (find(advertised, "refs/heads/" + branch) != null) sources.add("refs/heads/" + branch);
                else if (repo.exactRef(cacheRef(app, "refs/heads/" + branch)) != null) throw error("remote_head_changed");
            }
            if (tags) for (Ref ref : advertised) if (ref.getName().startsWith("refs/tags/" + GitConfigValidator.TAG_PREFIX) && !ref.getName().endsWith("^{}")) sources.add(ref.getName());
            if (sources.isEmpty()) return;
            FetchResult fetched = fetchRemote(repo, config.getString("repositoryUrl"), credential, sources.stream().map(RefSpec::new).toList());
            Map<String, ObjectId> verified = new LinkedHashMap<>();
            for (String source : sources) {
                Ref actual = fetched.getAdvertisedRef(source); if (actual == null || actual.getObjectId() == null) throw error("remote_unavailable");
                String commitId; try (RevWalk walk = new RevWalk(repo)) { commitId = walk.parseCommit(actual.getObjectId()).name(); }
                ProjectArchivePackage archive = ProjectArchiveIO.readTree(controlledTree(app, rawTree(repo, commitId)));
                String type = source.equals("refs/heads/" + GitConfigValidator.DEVELOPMENT_BRANCH) ? "DRAFT" : "RELEASE";
                if (!type.equals(archive.manifest().getString("snapshotType"))) throw error("archive_invalid");
                verified.put(cacheRef(app, source), actual.getObjectId());
            }
            // Only verified native heads become visible cache refs. Local branch refs and HEAD
            // never participate in this refresh; non-fast-forward remote moves are rejected.
            for (Map.Entry<String, ObjectId> ref : verified.entrySet()) {
                Ref old = repo.exactRef(ref.getKey()); RefUpdate update = repo.updateRef(ref.getKey());
                update.setExpectedOldObjectId(old == null ? ObjectId.zeroId() : old.getObjectId()); update.setNewObjectId(ref.getValue());
                RefUpdate.Result result = update.update();
                if (!Set.of(RefUpdate.Result.NEW, RefUpdate.Result.FAST_FORWARD, RefUpdate.Result.NO_CHANGE).contains(result)) throw error("remote_head_changed");
            }
        } catch (ObjectException known) { throw known; }
        catch (Exception failure) { throw error("remote_unavailable"); }
    }

    private static Map<String, byte[]> rawTree(Repository repo, String commitId) throws IOException {
        Map<String, byte[]> result = new LinkedHashMap<>(); long total = 0;
        try (RevWalk walk = new RevWalk(repo); TreeWalk tree = new TreeWalk(repo)) {
            RevCommit commit = walk.parseCommit(ObjectId.fromString(commitId)); tree.addTree(commit.getTree()); tree.setRecursive(true);
            while (tree.next()) {
                if (!FileMode.REGULAR_FILE.equals(tree.getFileMode(0))) throw error("tree_invalid"); validatePath(tree.getPathString());
                ObjectLoader loader = repo.open(tree.getObjectId(0), Constants.OBJ_BLOB);
                if (loader.getSize() > MAX_FILE_BYTES || (total += loader.getSize()) > MAX_TREE_BYTES || result.size() >= MAX_ENTRIES) throw error("tree_too_large");
                result.put(tree.getPathString(), loader.getBytes((int) MAX_FILE_BYTES));
            }
        } return result;
    }

    private static Map<String, byte[]> controlledTree(ApplicationInfo app, Map<String, byte[]> raw) {
        try {
            byte[] bytes = raw.get(ProjectArchiveIO.MANIFEST_PATH); if (bytes == null) throw error("archive_invalid");
            JSONObject manifest = JSON.parseObject(bytes); if (manifest == null || !(manifest.get("files") instanceof JSONArray files)) throw error("archive_invalid");
            Map<String, byte[]> managed = new LinkedHashMap<>(); managed.put(ProjectArchiveIO.MANIFEST_PATH, bytes);
            for (Object value : files) { if (!(value instanceof JSONObject file) || !(file.get("path") instanceof String path) || !raw.containsKey(path) || managed.putIfAbsent(path, raw.get(path)) != null) throw error("archive_invalid"); }
            for (String path : raw.keySet()) {
                if (ProjectArchiveLayout.isStaticFile(path) && !managed.containsKey(path)) throw error("archive_invalid");
            }
            ProjectArchivePackage archive = ProjectArchiveIO.readTree(managed); JSONObject identity = archive.manifest();
            if (!Set.of("FULL", "PARTIAL").contains(identity.getString("packageScope")) || !Objects.equals(app.getApplicationId(), identity.getString("sourceApplicationId"))
                    || !Objects.equals(app.getTopUnit(), identity.getString("sourceTopUnit")) || !Objects.equals(app.getProjectIdentity(), identity.getString("sourceProjectIdentity"))) throw error("archive_invalid");
            ProjectArchiveIO.decodeDefinitions(archive);
            return managed;
        } catch (ObjectException known) { throw known; }
        catch (RuntimeException malformed) { throw error("archive_invalid"); }
    }

    private static JSONObject config(ApplicationInfo app) {
        if (app == null || StringUtils.isBlank(app.getApplicationId())) throw error("application_invalid");
        return GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity());
    }
    private static JSONObject commitResult(RevCommit commit, String branch, boolean reused) {
        return JSONObject.of("commitId", commit.name(), "branch", branch, "message", commit.getFullMessage(),
                "authorName", commit.getAuthorIdent().getName(), "authorEmail", commit.getAuthorIdent().getEmailAddress(),
                "commitTime", new Date(commit.getCommitTime() * 1000L), "reused", reused);
    }
    private static String head(Repository repo, String branch) throws IOException {
        Ref ref = repo.exactRef("refs/heads/" + branch);
        return ref == null || ref.getObjectId() == null ? null : ref.getObjectId().name();
    }
    private String readHead(ApplicationInfo app, Repository repo, String branch) throws IOException {
        String local = head(repo, branch); if (local != null) return local;
        if (!config(app).getBooleanValue("enabled")) return null;
        Ref remote = repo.exactRef(cacheRef(app, "refs/heads/" + branch)); return remote == null || remote.getObjectId() == null ? null : remote.getObjectId().name();
    }
    private String cacheRef(ApplicationInfo app, String ref) { return "refs/locode-cache/" + repositoryKey(app) + "/" + ref.substring("refs/".length()); }
    private static String find(Collection<Ref> refs, String name) {
        for (Ref ref : refs) if (ref.getName().equals(name) && ref.getObjectId() != null) return ref.getObjectId().name();
        return null;
    }
    private static void validateBranch(String branch) {
        if (!GitConfigValidator.DEVELOPMENT_BRANCH.equals(branch) && !GitConfigValidator.RELEASE_BRANCH.equals(branch))
            throw error("branch_invalid");
    }
    private static void validateSha(String sha, boolean nullable) {
        if (sha == null && nullable) return;
        if (sha == null || !sha.matches("[0-9a-f]{40}")) throw error("sha_invalid");
    }
    private static Map<String, byte[]> validatedFiles(Map<String, byte[]> files) {
        if (files == null || files.isEmpty() || files.size() > MAX_ENTRIES) throw error("tree_invalid");
        Map<String, byte[]> result = new LinkedHashMap<>();
        long total = 0;
        for (Map.Entry<String, byte[]> entry : files.entrySet()) {
            validatePath(entry.getKey());
            if (entry.getValue() == null || entry.getValue().length > MAX_FILE_BYTES || (total += entry.getValue().length) > MAX_TREE_BYTES)
                throw error("tree_too_large");
            result.put(entry.getKey(), entry.getValue().clone());
        }
        List<String> paths = new ArrayList<>(result.keySet());
        Set<String> folded = new HashSet<>();
        for (String path : paths) if (!folded.add(path.toLowerCase(Locale.ROOT))) throw error("path_invalid");
        for (String path : paths) {
            int index = path.indexOf('/');
            while (index >= 0) {
                if (folded.contains(path.substring(0, index).toLowerCase(Locale.ROOT))) throw error("path_invalid");
                index = path.indexOf('/', index + 1);
            }
        }
        return result;
    }
    private static void validatePath(String path) {
        if (StringUtils.isBlank(path) || path.length() > 2048 || path.indexOf('\\') >= 0 || path.indexOf(':') >= 0 || path.startsWith("/") || GitConfigValidator.containsControl(path))
            throw error("path_invalid");
        for (String part : path.split("/", -1))
            if (part.isEmpty() || part.equals(".") || part.equals("..") || part.equalsIgnoreCase(".git")) throw error("path_invalid");
    }
    /**
     * 拒绝锚点（配置的仓库根目录）之下数据树中的符号链接，防止链接逃逸到根目录之外。
     * 锚点自身及其祖先不参与校验：存储位置本身可以经过符号链接到达
     * （如 macOS 的 java.io.tmpdir 位于 /var 链接之下），那属于配置方的职责。
     *
     * @param anchor 配置的仓库根目录
     * @param path 待校验的路径（应位于 anchor 之下）
     */
    private static void rejectLinks(Path anchor, Path path) {
        for (Path current = path; current != null && current.startsWith(anchor) && !current.equals(anchor); current = current.getParent())
            if (Files.isSymbolicLink(current)) throw error("path_invalid");
    }
    private static ObjectException error(String suffix) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_git." + suffix));
    }
    @FunctionalInterface private interface RepositoryAction<T> { T run(Repository repository) throws Exception; }
}
