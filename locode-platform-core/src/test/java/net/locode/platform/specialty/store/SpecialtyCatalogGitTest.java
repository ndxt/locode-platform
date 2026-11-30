package net.locode.platform.specialty.store;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.PublicationDigest;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.lib.AnyObjectId;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectLoader;
import org.eclipse.jgit.lib.ObjectReader;
import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.AdditionalAnswers;
import org.mockito.Mockito;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

class SpecialtyCatalogGitTest {
    @TempDir Path root;
    private Git bare(String name) throws Exception {
        return Git.init().setBare(true).setInitialBranch("main").setDirectory(root.resolve(name).toFile()).call();
    }

    private static final long PREPARED_AT = 1795651200000L;

    private static String publish(SpecialtyCatalogGit git, String parent, String release, JSONArray changes) throws Exception {
        String commit = git.prepare(parent, release, changes, PREPARED_AT);
        git.publish(parent, commit);
        return commit;
    }

    private static JSONObject row(String id, String version, String label) {
        JSONObject card = JSONObject.of("sourceId","source","version","1.0.0","title","Public authority");
        JSONObject entry = JSONObject.of("entryId",id,"version",version,"bodyMarkdown","中文\n---\n正文", "title",id,
                "sourceRefs",JSONArray.of(JSONObject.of("ref","source@1.0.0","contentHash",PublicationDigest.digest(card))),
                "tags",JSONObject.of("industry",new JSONArray(),"business",JSONArray.of("workflow")),
                "applicability",JSONObject.of("validity", JSONObject.of("mode","reference")));
        JSONObject tag = JSONObject.of("dimension","business","tagId","workflow","label",label,"aliases",new JSONArray());
        return JSONObject.of("entry",entry,"ref",id+"@"+version,"contentHash",PublicationDigest.digest(entry),"sources",
                JSONArray.of(card),"tagDefinitions",JSONArray.of(tag));
    }

    private static JSONObject withdrawal(JSONObject published) {
        return JSONObject.of("ref",published.get("ref"),"contentHash",published.get("contentHash"),
                "withdrawn",true,"reason","private-withdrawal-reason","actor","private-actor");
    }

    private static JSONObject caseWithIndustry(String version, String workflowLabel) {
        JSONObject change = row("case", version, workflowLabel);
        JSONObject entry = change.getJSONObject("entry");
        entry.getJSONObject("tags").getJSONArray("industry").add("water");
        change.put("contentHash", PublicationDigest.digest(entry));
        change.getJSONArray("tagDefinitions").add(JSONObject.of("dimension", "industry", "tagId", "water",
                "label", "供水", "aliases", new JSONArray()));
        return change;
    }

    private static JSONObject manifest(Repository repository, String revision) throws Exception {
        ObjectId file = repository.resolve(revision + ":" + SpecialtyCatalogGit.MANIFEST_PATH);
        return JSON.parseObject(repository.open(file).getBytes());
    }

    @Test void registeringPrivateEvidenceStoresOneImmutableRecord() throws Exception {
        SpecialtyPrivateArchive archive = new SpecialtyPrivateArchive(root);
        JSONObject evidence = JSONObject.of("locator","restricted-file","permission","approved","allowExternalAgent",true);
        String id = "src-" + PublicationDigest.digest(evidence);
        evidence.put("sourceId",id);
        archive.putEvidence(evidence);
        archive.putEvidence(evidence);
        Assertions.assertEquals(evidence,archive.evidence(id));
        try (var paths = Files.walk(root)) {
            Assertions.assertEquals(1,paths.filter(Files::isRegularFile).count());
        }
    }

    @Test void verifiesArchivedManifestAtItsRecordedCommitAndPath() throws Exception {
        Path work = root.resolve("archive");
        try (Git checkout = Git.init().setInitialBranch("main").setDirectory(work.toFile()).call()) {
            String path = "manifests/r-once.json";
            byte[] content = "{\"releaseId\":\"r-once\"}".getBytes(StandardCharsets.UTF_8);
            Files.createDirectory(work.resolve("manifests"));
            Files.write(work.resolve(path), content);
            checkout.add().addFilepattern(path).call();
            String issued = checkout.commit().setAuthor("Fixture", "fixture@example.org").setMessage("Issue").call().name();
            checkout.rm().addFilepattern(path).call();
            String cleaned = checkout.commit().setAuthor("Fixture", "fixture@example.org").setMessage("Clean current tree").call().name();
            try (Git archive = Git.cloneRepository().setBare(true).setDirectory(root.resolve("archive.git").toFile())
                    .setURI(work.toUri().toString()).call()) {
                SpecialtyCatalogGit git = new SpecialtyCatalogGit(archive.getRepository(), "main", null, null);
                Assertions.assertEquals(SpecialtyCatalogFiles.hash(content), git.manifestHash(issued, path));
                Assertions.assertThrows(ObjectException.class, () -> git.manifestHash(cleaned, path));
            }
        }
    }

    @Test void readsRequestedTagBlobsTogetherAndReusesThemAcrossReleases() throws Exception {
        try (Git local = bare("tag-batch")) {
            Repository repo = local.getRepository();
            SpecialtyCatalogGit publisher = new SpecialtyCatalogGit(repo, "main", null, null);
            String one = publish(publisher, null, "r-one", JSONArray.of(caseWithIndustry("1.0.0", "办理")));
            String two = publish(publisher, one, "r-two", JSONArray.of(row("other", "1.0.0", "办理")));

            Set<ObjectId> tagBlobs = Set.of(repo.resolve(one + ":" + SpecialtyCatalogFiles.tagPath("industry", "water")),
                    repo.resolve(one + ":" + SpecialtyCatalogFiles.tagPath("business", "workflow")));
            AtomicInteger blobReads = new AtomicInteger();
            Repository observed = Mockito.mock(Repository.class, AdditionalAnswers.delegatesTo(repo));
            Mockito.doAnswer(call -> new ObjectReader.Filter() {
                private final ObjectReader source = repo.newObjectReader();
                @Override protected ObjectReader delegate() { return source; }
                @Override public ObjectLoader open(AnyObjectId id) throws IOException {
                    if (tagBlobs.contains(id)) blobReads.incrementAndGet();
                    return source.open(id);
                }
                @Override public ObjectLoader open(AnyObjectId id, int type) throws IOException {
                    if (tagBlobs.contains(id)) blobReads.incrementAndGet();
                    return source.open(id, type);
                }
            }).when(observed).newObjectReader();
            SpecialtyCatalogGit reader = new SpecialtyCatalogGit(observed, "main", null, null);

            String industry = PublicationDigest.digest(List.of("industry", "water"));
            String business = PublicationDigest.digest(List.of("business", "workflow"));
            Set<String> keys = Set.of(industry, business);
            Map<String, JSONObject> cold = reader.tagsByKeys(one, keys);
            Assertions.assertEquals("供水", cold.get(industry).getString("label"));
            Assertions.assertEquals("办理", cold.get(business).getString("label"));
            Mockito.verify(observed).newObjectReader();
            Assertions.assertEquals(2, blobReads.get());

            cold.get(business).put("label", "changed by caller");
            cold.get(business).getJSONArray("aliases").add("changed by caller");
            Map<String, JSONObject> warm = reader.tagsByKeys(two, keys);
            Assertions.assertEquals("办理", warm.get(business).getString("label"));
            Assertions.assertTrue(warm.get(business).getJSONArray("aliases").isEmpty());
            Assertions.assertEquals(2, blobReads.get(), "An entry-only release must reuse both cached tag blobs");
        }
    }

    @Test void aTagRenameOrNewDefinitionIsVisibleOnlyInItsVocabularyVersion() throws Exception {
        try (Git local = bare("tag-versions")) {
            SpecialtyCatalogGit git = new SpecialtyCatalogGit(local.getRepository(), "main", null, null);
            String old = publish(git, null, "r-old", JSONArray.of(row("case", "1.0.0", "旧称")));
            String workflow = PublicationDigest.digest(List.of("business", "workflow"));
            String water = PublicationDigest.digest(List.of("industry", "water"));
            Set<String> keys = Set.of(workflow, water);
            Assertions.assertEquals(Set.of(workflow), git.tagsByKeys(old, keys).keySet());

            JSONObject changed = caseWithIndustry("1.0.1", "新称");
            changed.getJSONArray("tagDefinitions").getJSONObject(0).getJSONArray("aliases").add("办理");
            String current = publish(git, old, "r-new", JSONArray.of(changed));

            Map<String, JSONObject> latest = git.tagsByKeys(current, keys);
            Assertions.assertEquals(keys, latest.keySet());
            Assertions.assertEquals("新称", latest.get(workflow).getString("label"));
            Assertions.assertEquals(List.of("办理"), latest.get(workflow).getJSONArray("aliases"));
            Map<String, JSONObject> previous = git.tagsByKeys(old, keys);
            Assertions.assertEquals(Set.of(workflow), previous.keySet());
            Assertions.assertEquals("旧称", previous.get(workflow).getString("label"));
            Assertions.assertTrue(previous.get(workflow).getJSONArray("aliases").isEmpty());
        }
    }

    @Test void retriesUseThePinnedCommitAndWithdrawalRemovesCurrentMarkdown() throws Exception {
        try (Git local = bare("new"); Git peer = bare("remote"); Git reinstalled = bare("cold")) {
            String remote = peer.getRepository().getDirectory().toURI().toString();
            SpecialtyCatalogGit git = new SpecialtyCatalogGit(local.getRepository(), "main",remote,null);
            JSONObject first = row("case","1.0.0","旧称"), second = row("case","1.10.0","新称");
            String one = publish(git, null, "r-one",JSONArray.of(first));
            String two = publish(git, one, "r-two",JSONArray.of(second, row("other","1.0.0","新称")));
            SpecialtyCatalogGit afterLostReply = new SpecialtyCatalogGit(reinstalled.getRepository(),"main",remote,null);
            Assertions.assertEquals(two, publish(afterLostReply, one, "r-two",JSONArray.of(second,row("other","1.0.0","新称"))));
            Assertions.assertThrows(ObjectException.class, () -> publish(afterLostReply, one, "r-two", JSONArray.of(second)));
            Assertions.assertThrows(ObjectException.class, () -> publish(git, one, "r-wrong-parent",JSONArray.of(row("new","1.0.0","名称"))));
            Assertions.assertEquals(two, peer.getRepository().resolve("refs/heads/main").name());
            Assertions.assertEquals("新称", git.tag(two,"business","workflow").getString("label"));
            JSONObject other = row("other","1.0.0","新称");
            String three = publish(git, two, "r-three",JSONArray.of(withdrawal(second),withdrawal(other)));
            // Recover after another fast-forward. Retrying must leave the newer head in place.
            afterLostReply.publish(one, two);
            Assertions.assertEquals(three, reinstalled.getRepository().resolve("refs/heads/main").name());
            Assertions.assertEquals(three, peer.getRepository().resolve("refs/heads/main").name());
            Assertions.assertTrue(peer.tagList().call().isEmpty());
            Assertions.assertTrue(reinstalled.tagList().call().isEmpty());
            Assertions.assertEquals(2,manifest(peer.getRepository(),two).getJSONArray("entries").size());
            Assertions.assertEquals(1, git.vocabulary(three).size());
            Assertions.assertEquals("新称", git.tag(three,"business","workflow").getString("label"));
            Assertions.assertEquals("新称", git.read(two,"case").getJSONArray("tagDefinitions").getJSONObject(0).getString("label"));
            JSONObject historical = git.read(one, "case");
            Assertions.assertEquals(first.get("contentHash"), historical.get("contentHash"));
            Assertions.assertEquals(first.get("entry"), historical.get("entry"));
            Assertions.assertEquals(Set.of("ref", "contentHash"), historical.getJSONObject("entry")
                    .getJSONArray("sourceRefs").getJSONObject(0).keySet());
            Assertions.assertEquals("中文\n---\n正文", historical.getJSONObject("entry").getString("bodyMarkdown"));
            Assertions.assertThrows(ObjectException.class, () -> git.read(three,"case"));
            Assertions.assertNull(git.maintenanceRecord(two,"case@1.0.0"));
            Assertions.assertNull(git.currentRecord(three,"case"));
            Assertions.assertEquals("source",git.source(three,"source@1.0.0").getString("sourceId"));
            List<String> ids = new ArrayList<>();
            git.forEachEntryId(two,ids::add);
            Assertions.assertEquals(List.of("case","other"),ids.stream().sorted().toList());
            ids.clear();
            git.forEachEntryId(three,ids::add);
            Assertions.assertTrue(ids.isEmpty());
            Assertions.assertNull(TreeWalk.forPath(peer.getRepository(), "entries",git.tree(three)));
            Assertions.assertNotNull(TreeWalk.forPath(peer.getRepository(),SpecialtyCatalogFiles.entryPath("case"),git.tree(two)));
            Assertions.assertNull(TreeWalk.forPath(peer.getRepository(),"catalog/entries",git.tree(two)));
            Assertions.assertEquals("r-two",git.currentRecord(two,"case").getString("releaseId"));
            Assertions.assertEquals("case@1.10.0",git.read(two,"case").getString("ref"));
            Assertions.assertFalse(git.read(two,"case").getJSONObject("entry").containsKey("_publication"));
            var online = new SpecialtyCatalogGit(local.getRepository(),"main","http://gitlab.centit.com/gitlab/ctm/centit/specialty.git",null);
            Assertions.assertEquals("http://gitlab.centit.com/gitlab/ctm/centit/specialty/-/commits/main/" +
                    SpecialtyCatalogFiles.entryPath("case")+"?follow=true",online.read(two,"case").getString("historyUrl"));
            try (RevWalk walk = new RevWalk(peer.getRepository()); TreeWalk files = new TreeWalk(peer.getRepository())) {
                files.addTree(walk.parseCommit(ObjectId.fromString(three)).getTree());
                files.setRecursive(true);
                while (files.next()) {
                    Assertions.assertFalse(new String(peer.getRepository().open(files.getObjectId(0)).getBytes(),
                            StandardCharsets.UTF_8).contains("private-"));
                }
            }
        }
    }

    @Test void conflictingReferenceWithinBatchAbortsBeforeUpdatingAnyRef() throws Exception {
        try (Git bare = bare("isolated")) {
            SpecialtyCatalogGit git = new SpecialtyCatalogGit(bare.getRepository(),"main",null,null);
            JSONObject data = row("demo", "1.0.0","旧称"), later = row("other","1.0.0","旧称");
            later.getJSONArray("sources").getJSONObject(0).put("title", "Conflicting source version");
            Assertions.assertThrows(ObjectException.class, () -> publish(git, null, "bad",JSONArray.of(data,later)));
            JSONObject conflictingTag = row("other", "1.0.0", "另称");
            Assertions.assertThrows(ObjectException.class, () -> publish(git, null, "bad",JSONArray.of(data,conflictingTag)));
            Assertions.assertThrows(ObjectException.class, () -> publish(git, null, "bad",JSONArray.of(data,data)));
            Assertions.assertNull(bare.getRepository().resolve("refs/heads/main"));
            Assertions.assertTrue(bare.tagList().call().isEmpty());
            String one = publish(git, null, "r-one",JSONArray.of(data));
            Assertions.assertEquals(one,publish(git, null, "r-one",JSONArray.of(data)));
        }
    }

    @Test void aFreshWriterRebuildsThePinnedCommitBeforeTheFirstPush() throws Exception {
        try (Git original = bare("original"); Git remote = bare("upstream"); Git recovered = bare("recovered")) {
            String url = remote.getRepository().getDirectory().toURI().toString();
            SpecialtyCatalogGit first = new SpecialtyCatalogGit(original.getRepository(), "main", url, null);
            JSONArray changes = JSONArray.of(row("case", "1.0.0", "标签"));
            String pinned = first.prepare(null, "r-first", changes, PREPARED_AT);
            Assertions.assertNull(original.getRepository().resolve("refs/heads/main"));
            Assertions.assertNull(remote.getRepository().resolve("refs/heads/main"));
            SpecialtyCatalogGit next = new SpecialtyCatalogGit(recovered.getRepository(), "main", url, null);
            Assertions.assertEquals(pinned, next.prepare(null, "r-first", changes, PREPARED_AT));
            next.publish(null, pinned);
            Assertions.assertEquals(pinned, remote.getRepository().resolve("refs/heads/main").name());
            Assertions.assertTrue(remote.tagList().call().isEmpty());
        }
    }

    @Test void onlyOneWriterCanAdvanceTheBranchFromItsExpectedParent() throws Exception {
        for (boolean upstream : List.of(true,false)) {
            try (Git one = bare("writer1"+upstream); Git two = bare("writer2"+upstream); Git witness = bare("authority"+upstream)) {
                String url = upstream ? witness.getRepository().getDirectory().toURI().toString() : null;
                SpecialtyCatalogGit first = new SpecialtyCatalogGit(upstream ? one.getRepository() : witness.getRepository(),"main",url,null);
                SpecialtyCatalogGit second = new SpecialtyCatalogGit(upstream ? two.getRepository() : witness.getRepository(),"main",url,null);
                String parent = publish(first, null, "r-start",JSONArray.of(row("base","1.0.0","标签")));
                var start = new java.util.concurrent.CountDownLatch(1);
                var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
                try {
                    var a = pool.submit(() -> { start.await(); return publish(first, parent, "r-a",JSONArray.of(row("a","1.0.0","标签"))); });
                    var b = pool.submit(() -> { start.await(); return publish(second, parent, "r-b",JSONArray.of(row("b","1.0.0","标签"))); });
                    start.countDown();
                    List<String> won = new ArrayList<>();
                    for (var result : List.of(a,b)) {
                        try { won.add(result.get(30,java.util.concurrent.TimeUnit.SECONDS)); }
                        catch (java.util.concurrent.ExecutionException lost) { Assertions.assertNotNull(lost.getCause()); }
                    }
                    Assertions.assertEquals(List.of(witness.getRepository().resolve("refs/heads/main").name()), won);
                    Assertions.assertTrue(witness.tagList().call().isEmpty());
                } finally { pool.shutdownNow(); }
            }
        }
    }

    @Test void addingOneEntryDoesNotRewriteUnrelatedBlobOrBucketAndManifestContainsOnlyBatch() throws Exception {
        try (Git bare = bare("incremental")) {
            Repository repo = bare.getRepository();
            SpecialtyCatalogGit git = new SpecialtyCatalogGit(repo,"main",null,null);
            JSONArray records = new JSONArray();
            for (int i = 0; i < 1001; i++) records.add(row("demo-"+i,"1.0.0","标签"));
            String one = publish(git, null, "old",records);
            String two = publish(git, one, "new",JSONArray.of(row("last","1.0.0","新名称")));
            String bucket = "entries/" + SpecialtyCatalogFiles.bucket("demo-0");
            try (TreeWalk oldTree = TreeWalk.forPath(repo,bucket,git.tree(one));
                 TreeWalk newTree = TreeWalk.forPath(repo,bucket,git.tree(two))) {
                Assertions.assertEquals(oldTree.getObjectId(0),newTree.getObjectId(0));
            }
            JSONObject previous = manifest(repo, one);
            Assertions.assertEquals("old", previous.getString("releaseId"));
            Assertions.assertEquals(1001, previous.getJSONArray("entries").size());
            JSONObject latest = manifest(repo, "refs/heads/main");
            Assertions.assertEquals("new", latest.getString("releaseId"));
            Assertions.assertEquals(1, latest.getJSONArray("entries").size());
            Assertions.assertNull(repo.resolve(two + ":manifests"));
            Assertions.assertEquals(git.currentRecord(one,"demo-0").get("contentHash"),git.currentRecord(two,"demo-0").get("contentHash"));
        }
    }
}
