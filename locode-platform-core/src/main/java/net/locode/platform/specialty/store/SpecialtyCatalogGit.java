package net.locode.platform.specialty.store;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;

import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.framework.common.ResponseData;

import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.lib.CommitBuilder;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.FileMode;
import org.eclipse.jgit.lib.NullProgressMonitor;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectReader;
import org.eclipse.jgit.lib.PersonIdent;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.lib.RefUpdate;
import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.eclipse.jgit.transport.RefLeaseSpec;
import org.eclipse.jgit.transport.RefSpec;
import org.eclipse.jgit.transport.RemoteRefUpdate;
import org.eclipse.jgit.transport.Transport;
import org.eclipse.jgit.transport.URIish;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.eclipse.jgit.treewalk.filter.PathFilterGroup;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

/** Git contents addressable from an explicitly confirmed commit. The caller owns the bare Repository. */
public class SpecialtyCatalogGit {
    public static final String MANIFEST_PATH = "release.json";
    private static final int TIMEOUT = 30;
    private final Repository repo;
    private final String branch;
    private final String remote;
    private final CredentialsProvider credentials;
    private record VersionedTag(ObjectId vocabularyTree, String key) {}
    private final Cache<VersionedTag, byte[]> tagCache = Caffeine.newBuilder()
            .maximumSize(4096).build();

    public SpecialtyCatalogGit(Repository repo, String branchName, String remote, CredentialsProvider credentials) {
        if (!repo.isBare() || !Repository.isValidRefName("refs/heads/" + branchName)) throw error("configuration");
        this.repo = repo;
        this.branch = "refs/heads/" + branchName;
        this.remote = remote;
        this.credentials = credentials;
    }

    public static ObjectException error(String reason) {
        int code = reason.equals("content") ? ObjectException.DATA_VALIDATE_ERROR : ResponseData.ERROR_INTERNAL_SERVER_ERROR;
        return new ObjectException(code, I18nSupport.getMessage("error.specialty.storage." + reason));
    }

    public static void validateRemote(String remote) {
        URI url;
        try { url = URI.create(remote); }
        catch (RuntimeException invalid) { throw error("configuration"); }
        if (!("http".equalsIgnoreCase(url.getScheme()) || "https".equalsIgnoreCase(url.getScheme()))
                || !"gitlab.centit.com".equalsIgnoreCase(url.getHost()) || url.getUserInfo() != null
                || url.getQuery() != null || url.getFragment() != null || url.getPort() > 65535 || url.getPort() == 0
                || !url.getRawPath().matches("(/gitlab)?/ctm/centit/specialty(\\.git)?/?")) {
            throw error("configuration");
        }
    }

    private static ObjectId oid(String id) {
        if (id == null || !ObjectId.isId(id)) throw error("history");
        return ObjectId.fromString(id);
    }

    ObjectId tree(String commit) throws IOException {
        try (RevWalk walk = new RevWalk(repo)) { return walk.parseCommit(oid(commit)).getTree().copy(); }
    }

    public String manifestHash(String commit, String path) throws IOException {
        try (ObjectReader reader = repo.newObjectReader()) {
            byte[] bytes = SpecialtyGitTree.blob(reader, tree(commit), path);
            if (bytes == null) throw error("history");
            return SpecialtyCatalogFiles.hash(bytes);
        }
    }

    private String historyUrl(String id) {
        String path = SpecialtyCatalogFiles.entryPath(id);
        if (remote == null || !remote.startsWith("http")) return null;
        String url = remote.replaceFirst("(?:\\.git)?/?$", "");
        String ref = java.net.URLEncoder.encode(branch.substring("refs/heads/".length()), java.nio.charset.StandardCharsets.UTF_8)
                .replace("+", "%20");
        return url + "/-/commits/" + ref + "/" + path + "?follow=true";
    }

    public JSONObject source(String commit, String ref) throws IOException {
        var key = SpecialtyCatalogFiles.key(ref);
        if (commit == null) return null;
        try (ObjectReader reader = repo.newObjectReader()) {
            return source(reader, tree(commit), key);
        }
    }

    private JSONObject source(ObjectReader reader, ObjectId tree, SpecialtyCatalogFiles.Key key) throws IOException {
        var card = SpecialtyCatalogFiles.parse(SpecialtyGitTree.blob(reader, tree, key.sourcePath()));
        if (card != null && (!key.id().equals(card.getString("sourceId")) || !key.version().equals(card.getString("version"))))
            throw error("history");
        return card;
    }

    /** Read the single public copy visible at the specified confirmed commit. */
    public JSONObject currentRecord(String commit, String id) throws IOException {
        String path = SpecialtyCatalogFiles.entryPath(id);
        if (commit == null) return null;
        ObjectId tree = tree(commit);
        try (ObjectReader reader = repo.newObjectReader()) {
            byte[] bytes = SpecialtyGitTree.blob(reader, tree, path);
            if (bytes == null) return null;
            JSONObject row = SpecialtyCatalogFiles.parseRecord(bytes, id);
            JSONObject entry = row.getJSONObject("entry");
            JSONArray cards = new JSONArray();
            Map<String, String> sourceHashes = new HashMap<>();
            for (JSONObject link : entry.getJSONArray("sourceRefs").toList(JSONObject.class)) {
                String ref = link.getString("ref");
                String digest = sourceHashes.get(ref);
                if (digest == null) {
                    JSONObject card = SpecialtyCatalogFiles.require(source(reader, tree, SpecialtyCatalogFiles.key(ref)));
                    digest = PublicationDigest.digest(card);
                    sourceHashes.put(ref, digest);
                    cards.add(card);
                }
                if (!digest.equals(link.getString("contentHash"))) throw error("history");
            }
            JSONArray definitions = new JSONArray();
            JSONObject tags = entry.getJSONObject("tags");
            for (String dim : List.of("industry", "business")) {
                for (String tagId : tags.getJSONArray(dim).toList(String.class)) {
                    String tagPath = SpecialtyCatalogFiles.tagPath(dim, tagId);
                    JSONObject tag = SpecialtyCatalogFiles.require(SpecialtyCatalogFiles.parse(SpecialtyGitTree.blob(reader, tree, tagPath)));
                    if (!dim.equals(tag.get("dimension")) || !tagId.equals(tag.get("tagId"))) throw error("history");
                    definitions.add(tag);
                }
            }
            row.put("sources", cards);
            row.put("tagDefinitions", definitions);
            return row;
        }
    }

    /** Compare the proposed base with the confirmed head before editing. */
    public JSONObject maintenanceRecord(String commit, String ref) throws IOException {
        JSONObject row = currentRecord(commit, SpecialtyCatalogFiles.key(ref).id());
        return row != null && ref.equals(row.getString("ref")) ? row : null;
    }

    public JSONObject read(String commit, String id) throws IOException {
        JSONObject row = currentRecord(commit, id);
        if (row == null) throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.specialty.entry_missing"));
        row.remove("releaseId");
        row.remove("itemNo");
        String history = historyUrl(id);
        if (history != null) row.put("historyUrl", history);
        return row;
    }

    public void forEachEntryId(String commit, Consumer<String> visitor) throws IOException {
        if (commit == null) return;
        try (ObjectReader reader = repo.newObjectReader(); TreeWalk dir = TreeWalk.forPath(reader, "entries", tree(commit))) {
            if (dir == null) return;
            try (TreeWalk items = new TreeWalk(reader)) {
                items.addTree(dir.getObjectId(0));
                items.setRecursive(true);
                while (items.next()) {
                    String file = items.getNameString();
                    if (!FileMode.REGULAR_FILE.equals(items.getFileMode(0)) || !file.endsWith(".md")) throw error("history");
                    String id = file.substring(0, file.length() - 3);
                    if (!SpecialtyCatalogFiles.entryPath(id).equals("entries/" + items.getPathString())) throw error("history");
                    visitor.accept(id);
                }
            }
        }
    }

    public JSONObject tag(String commit, String dimension, String tagId) throws IOException {
        String path = SpecialtyCatalogFiles.tagPath(dimension, tagId);
        if (commit == null) return null;
        try (ObjectReader reader = repo.newObjectReader()) {
            return SpecialtyCatalogFiles.parse(SpecialtyGitTree.blob(reader, tree(commit), path));
        }
    }

    /** Resolve display labels against the vocabulary of the requested commit, including older search snapshots. */
    public Map<String, JSONObject> tagsByKeys(String commit, Set<String> keys) throws IOException {
        if (keys.isEmpty() || commit == null) return Map.of();
        try (ObjectReader reader = repo.newObjectReader();
             RevWalk commits = new RevWalk(reader);
             TreeWalk dir = TreeWalk.forPath(reader, SpecialtyCatalogFiles.TAG_DIRECTORY, commits.parseCommit(oid(commit)).getTree())) {
            if (dir == null) return Map.of();
            if (!FileMode.TREE.equals(dir.getFileMode(0))) throw error("history");
            ObjectId vocabulary = dir.getObjectId(0);
            Map<String, JSONObject> result = new HashMap<>();
            Map<String, VersionedTag> missing = new HashMap<>();
            for (String key : keys) {
                VersionedTag tag = new VersionedTag(vocabulary, key);
                byte[] cached = tagCache.getIfPresent(tag);
                if (cached == null) missing.put(SpecialtyCatalogFiles.tagRelativePath(key), tag);
                else result.put(key, SpecialtyCatalogFiles.parse(cached));
            }
            if (!missing.isEmpty()) readMissingTags(reader, vocabulary, missing, result);
            return result;
        }
    }

    private void readMissingTags(ObjectReader reader, ObjectId vocabulary, Map<String, VersionedTag> missing,
                                 Map<String, JSONObject> result) throws IOException {
        try (TreeWalk files = new TreeWalk(reader)) {
            files.addTree(vocabulary);
            files.setFilter(PathFilterGroup.createFromStrings(missing.keySet()));
            files.setRecursive(true);
            while (files.next()) {
                VersionedTag tag = missing.get(files.getPathString());
                if (tag == null || !FileMode.REGULAR_FILE.equals(files.getFileMode(0))) throw error("history");
                byte[] bytes = reader.open(files.getObjectId(0), Constants.OBJ_BLOB).getBytes();
                JSONObject definition = SpecialtyCatalogFiles.require(SpecialtyCatalogFiles.parse(bytes));
                result.put(tag.key(), definition);
                tagCache.put(tag, bytes);
            }
        }
    }

    public JSONArray vocabulary(String commit) throws IOException {
        JSONArray values = new JSONArray();
        if (commit == null) return values;
        try (ObjectReader reader = repo.newObjectReader(); TreeWalk dir = TreeWalk.forPath(reader, SpecialtyCatalogFiles.TAG_DIRECTORY, tree(commit))) {
            if (dir == null) return values;
            try (TreeWalk tags = new TreeWalk(reader)) {
                tags.addTree(dir.getObjectId(0));
                tags.setRecursive(true);
                while (tags.next()) {
                    var tag = SpecialtyCatalogFiles.parse(reader.open(tags.getObjectId(0), Constants.OBJ_BLOB).getBytes());
                    if (tag != null) values.add(tag);
                }
            }
        }
        return values;
    }

    /** Build the exact same commit from frozen data after a restart, without moving any ref. */
    public String prepare(String expectedParent, String releaseId, JSONArray changes, long preparedAtMillis) throws IOException {
        if (!SpecialtyCatalogFiles.validId(releaseId) || changes == null || changes.isEmpty())
            throw error("content");
        ObjectId parent = expectedParent == null ? null : oid(expectedParent);
        // A replacement local repository may not yet contain the confirmed parent.
        if (parent != null && !repo.getObjectDatabase().has(parent)) branchHead();
        ObjectId base = parent == null ? null : tree(expectedParent);
        ObjectId treeId;
        try (SpecialtyGitTree files = new SpecialtyGitTree(repo, base)) {
            if (parent == null) files.put("README.md", SpecialtyCatalogFiles.repositoryReadme());
            JSONArray entries = new JSONArray();
            Set<String> ids = new HashSet<>();
            Map<String, String> definitions = new HashMap<>();
            for (int index = 0; index < changes.size(); index++) {
                JSONObject change = changes.getJSONObject(index);
                if (!ids.add(SpecialtyCatalogFiles.key(change.getString("ref")).id())) throw error("content");
                int position = index + 1;
                boolean withdrawn = change.getBooleanValue("withdrawn");
                if (withdrawn) SpecialtyCatalogFiles.withdraw(files, change);
                else SpecialtyCatalogFiles.publish(files, change, releaseId, position, definitions);
                entries.add(JSONObject.of("itemNo", position, "action", withdrawn ? "withdraw" : "publish",
                        "ref", change.get("ref"), "contentHash", change.get("contentHash")));
            }
            files.put(MANIFEST_PATH, SpecialtyCatalogFiles.json(JSONObject.of("schemaVersion", 2, "releaseId", releaseId, "entries", entries)));
            treeId = files.finish();
        }
        JSONObject first = changes.getJSONObject(0);
        String verb = first.getBooleanValue("withdrawn") ? "Withdraw" : "Publish";
        String subject = changes.size() == 1 ? verb + " " + first.getString("ref") : "Update " + changes.size() + " specialty entries";
        return commit(parent, treeId, subject + "\n\nRelease: " + releaseId, preparedAtMillis).name();
    }

    /** Advance only from the expected parent, or confirm that the pinned commit is already on the branch. */
    public synchronized void publish(String expectedParent, String commitOid) throws Exception {
        ObjectId parent = expectedParent == null ? null : oid(expectedParent);
        ObjectId target = oid(commitOid);
        ObjectId head = branchHead();
        try (RevWalk walk = new RevWalk(repo)) {
            RevCommit commit = walk.parseCommit(target);
            if (parent == null ? commit.getParentCount() != 0 :
                    commit.getParentCount() != 1 || !parent.equals(commit.getParent(0))) throw error("history");
        }
        if (Objects.equals(head, parent)) {
            if (remote == null) {
                update(branch, parent, target);
                return;
            }
            String expected = parent == null ? ObjectId.zeroId().name() : parent.name();
            var pushes = Git.wrap(repo).push().setRemote(remote).setTimeout(TIMEOUT).setCredentialsProvider(credentials)
                    .setRefLeaseSpecs(new RefLeaseSpec(branch, expected))
                    .setRefSpecs(new RefSpec(commitOid + ":" + branch)).call();
            for (var push : pushes) {
                for (var result : push.getRemoteUpdates()) {
                    if (result.getStatus() != RemoteRefUpdate.Status.OK && result.getStatus() != RemoteRefUpdate.Status.UP_TO_DATE)
                        throw error("remote");
                }
            }
            head = branchHead();
        }
        if (head == null || !includes(head, target)) throw error("history");
        if (remote != null) {
            ObjectId local = ref(branch);
            if (local == null || Objects.equals(local, parent) || includes(head, local)) update(branch, local, head);
            else if (!includes(local, head)) throw error("history");
        }
    }

    private ObjectId branchHead() throws IOException {
        if (remote == null) return ref(branch);
        try (Transport transport = Transport.open(repo, new URIish(remote))) {
            transport.setCredentialsProvider(credentials);
            transport.setTimeout(TIMEOUT);
            try (var conn = transport.openFetch(List.of(new RefSpec(branch)))) {
                Ref head = conn.getRef(branch);
                if (head == null) return null;
                if (!repo.getObjectDatabase().has(head.getObjectId()))
                    conn.fetch(NullProgressMonitor.INSTANCE, List.of(head), Set.of());
                return head.getObjectId();
            }
        } catch (URISyntaxException invalid) {
            throw error("configuration");
        }
    }

    private ObjectId ref(String name) throws IOException {
        Ref ref = repo.exactRef(name);
        return ref == null ? null : ref.getObjectId();
    }

    private boolean includes(ObjectId head, ObjectId commit) throws IOException {
        if (head.equals(commit)) return true;
        try (RevWalk walk = new RevWalk(repo)) { return walk.isMergedInto(walk.parseCommit(commit), walk.parseCommit(head)); }
    }

    private ObjectId commit(ObjectId parent, ObjectId tree, String message, long preparedAtMillis) throws IOException {
        PersonIdent identity = new PersonIdent("Specialty Publisher", "specialty@localhost",
                Instant.ofEpochMilli(preparedAtMillis), ZoneOffset.UTC);
        try (var writer = repo.newObjectInserter()) {
            CommitBuilder change = new CommitBuilder();
            change.setAuthor(identity);
            change.setCommitter(identity);
            if (parent != null) change.setParentId(parent);
            change.setTreeId(tree);
            change.setMessage(message);
            ObjectId id = writer.insert(change);
            writer.flush();
            return id;
        }
    }

    private void update(String name, ObjectId before, ObjectId after) throws IOException {
        if (after.equals(ref(name))) return;
        RefUpdate edit = repo.updateRef(name);
        edit.setExpectedOldObjectId(before == null ? ObjectId.zeroId() : before);
        edit.setNewObjectId(after);
        if (!Set.of(RefUpdate.Result.NEW, RefUpdate.Result.FAST_FORWARD, RefUpdate.Result.NO_CHANGE).contains(edit.update())) throw error("history");
    }
}
