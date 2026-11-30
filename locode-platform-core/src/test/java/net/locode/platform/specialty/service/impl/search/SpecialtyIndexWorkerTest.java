package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.eclipse.jgit.api.Git;
import org.elasticsearch.client.ResponseException;
import org.elasticsearch.client.RestClient;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dao.SpecialtyIndexDao;
import net.locode.platform.specialty.service.impl.SpecialtySearchCatalogImpl;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;

import org.apache.http.HttpHost;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/** Run against empty specialty tables and a disposable Elasticsearch node, both on loopback. */
@EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_INDEX_DB", matches = ".+")
class SpecialtyIndexWorkerTest {
    @TempDir Path root;

    @Test void rebuildsCurrentHeadsAndReplaysRenameWithdrawalAndFailedAcknowledgment() throws Exception {
        String url = System.getenv("LOCODE_TEST_SPECIALTY_INDEX_DB");
        Assertions.assertTrue(url.matches("jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/locode_specialty_index_test(?:\\?.*)?"));
        var ds = new DriverManagerDataSource(url, System.getenv("JDBC_USER"), System.getenv("JDBC_PASSWORD"));
        var dao = new SpecialtyCatalogDao(ds, new DataSourceTransactionManager(ds));
        Assertions.assertTrue(dao.one("SELECT DATABASE()").matches("locode_specialty_index_test(?:_[a-z0-9]+)?"));
        String index = SpecialtySearchEngine.ALIAS + "-v001", key = "index:" + index;
        Assertions.assertEquals("0", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_CONTROL"));
        Assertions.assertEquals("0", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
        long seq = 1;
        long heads = 1;
        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_ES_PORT"));
        try (RestClient client = RestClient.builder(new HttpHost("127.0.0.1", port)).build();
             Git repo = Git.init().setBare(true).setInitialBranch("main").setDirectory(root.resolve("shadow.git").toFile()).call()) {
            AtomicBoolean loseAcknowledgment = new AtomicBoolean();
            var es = new SpecialtySearchEngine(client) {
                @Override public void bulk(String physical, long sequence, Map<String, JSONObject> docs) throws IOException {
                    super.bulk(physical, sequence, docs);
                    if (loseAcknowledgment.getAndSet(false)) throw new IOException("simulated lost bulk acknowledgment");
                }
            };
            Assertions.assertEquals("specialty-shadow", es.request("GET", "/", null).getString("cluster_name"));
            Assertions.assertEquals(404, Assertions.assertThrows(ResponseException.class,
                    () -> es.request("GET", "/_alias/" + SpecialtySearchEngine.ALIAS, null)).getResponse().getStatusLine().getStatusCode());
            var git = new SpecialtyCatalogGit(repo.getRepository(), "main", null, null);
            var search = new SpecialtySearchManagerImpl(new SpecialtySearchCatalogImpl(dao, git), es);
            var worker = new SpecialtyIndexWorker(dao, git, es, search, new SpecialtyIndexDao(dao));
            var deploy = new SpecialtyIndexDeployment(worker, es, dao);
            String prefix = "es-shadow-incremental-";
            var catalog = JSONObject.of("schemaVersion", 1, "workerEpoch", 0, "confirmedSeq", 0, "semanticSeq", 0);
            dao.sql().update("INSERT INTO F_SPECIALTY_CONTROL VALUES ('catalog',?)", catalog.toString());
            var seed = SpecialtySearchTest.record("seed", "1.0.0", "基线条目", JSONObject.of("mode", "reference"));
            seed.getJSONObject("entry").put("tags", JSONObject.of("industry", JSONArray.of("government"), "business", new JSONArray()));
            seed.put("contentHash", PublicationDigest.digest(seed.get("entry")));
            append(dao, git, seq, prefix + "seed", List.of(seed));
            worker.createGeneration(index, 1, 0);
            try {
                long start = System.nanoTime();
                Assertions.assertTrue(worker.advance(index));
                Assertions.assertFalse(worker.advance(index));
                Assertions.assertThrows(RuntimeException.class, () -> deploy.activate(index, seq - 1));
                deploy.activate(index, seq);
                Assertions.assertEquals(heads, search.search(JSONObject.of("limit", 1)).getLongValue("total"));
                String old = "isolation-initial", renamed = "isolation-new";
                var reference = JSONObject.of("mode", "reference");
                var first = SpecialtySearchTest.record("index-test-first", "1.0.0", "取水办理", reference);
                var second = SpecialtySearchTest.record("index-test-second", "1.0.0", "取水资料", reference);
                prepareTag(first, old);
                prepareTag(second, old);
                append(dao, git, seq + 1, prefix + "a", List.of(first, second));
                // A storage-only commit can clean the current tree without changing the release's witness.
                try (Git checkout = Git.cloneRepository().setURI(repo.getRepository().getDirectory().toURI().toString())
                        .setDirectory(root.resolve("cleanup").toFile()).call()) {
                    checkout.rm().addFilepattern(SpecialtyCatalogGit.MANIFEST_PATH).call();
                    String cleaned = checkout.commit().setAuthor("Fixture", "fixture@example.org")
                            .setMessage("Clean up the served baseline").call().name();
                    checkout.push().setRemote("origin").call();
                    dao.sql().update("UPDATE F_SPECIALTY_RELEASE SET CATALOG_BASE_OID=? WHERE RELEASE_SEQ=?", cleaned, seq + 1);
                    Assertions.assertNull(repo.getRepository().resolve(cleaned + ":" + SpecialtyCatalogGit.MANIFEST_PATH));
                }
                Assertions.assertTrue(worker.advance(index));
                JSONObject page = search.search(JSONObject.of("business", old, "limit", 1));
                Assertions.assertEquals(2, page.getIntValue("total"));
                var revision = SpecialtySearchTest.record("index-test-first", "1.0.1", "取水许可", reference);
                prepareTag(revision, renamed);
                append(dao, git, seq + 2, prefix + "b", List.of(revision));
                Assertions.assertThrows(RuntimeException.class, () -> search.search(JSONObject.of("business", old, "cursor", page.getString("nextCursor"))));
                loseAcknowledgment.set(true);
                Assertions.assertThrows(IOException.class, () -> worker.advance(index));
                var incomplete = dao.control(key, false);
                Assertions.assertEquals(seq + 1, incomplete.getLongValue("appliedSeq"));
                Assertions.assertEquals(seq + 2, incomplete.getLongValue("applyingSeq"));
                Assertions.assertThrows(RuntimeException.class, () -> search.search(JSONObject.of("business", renamed)));
                Assertions.assertTrue(worker.advance(index));
                Assertions.assertEquals(2, search.search(JSONObject.of("business", renamed)).getIntValue("total"));
                var remove = JSONObject.of("ref", revision.get("ref"), "contentHash", revision.get("contentHash"), "withdrawn", true);
                append(dao, git, seq + 3, prefix + "c", List.of(remove));
                Assertions.assertTrue(worker.advance(index));
                Assertions.assertEquals(1, search.search(JSONObject.of("business", renamed)).getIntValue("total"));
                Assertions.assertEquals(0, search.search(JSONObject.of("business", old)).getIntValue("total"));
                String replacement = SpecialtySearchEngine.ALIAS + "-v002";
                Assertions.assertNull(dao.one("SELECT CONTROL_KEY FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY=?", "index:" + replacement));
                // Recover an ES create acknowledged before SQL registration.
                es.create(replacement, 1, 0);
                Assertions.assertThrows(IOException.class, () -> worker.adoptEmpty(replacement, "different-uuid"));
                worker.adoptEmpty(replacement, es.generationId(replacement));
                try {
                    Assertions.assertTrue(worker.advance(replacement));
                    var oldCursor = search.search(JSONObject.of("limit", 1)).getString("nextCursor");
                    deploy.activate(replacement, seq + 3);
                    Assertions.assertThrows(RuntimeException.class, () -> search.search(JSONObject.of("limit", 1, "cursor", oldCursor)));
                    Assertions.assertEquals(heads + 1, search.search(JSONObject.of("limit", 1)).getLongValue("total"));
                    deploy.activate(index, seq + 3);
                    var registered = dao.control(key, false);
                    var invalid = registered.clone();
                    invalid.put("schemaVersion", 1);
                    dao.saveControl(key, invalid);
                    Assertions.assertThrows(RuntimeException.class, () -> worker.advance(index));
                    Assertions.assertThrows(RuntimeException.class, () -> search.search(new JSONObject()));
                    Assertions.assertThrows(RuntimeException.class, () -> deploy.activate(replacement, seq + 3));
                    Assertions.assertNull(dao.control("catalog", false).get("indexSwitch"));
                    Assertions.assertEquals(Set.of(index), es.request("GET", "/_alias/" + SpecialtySearchEngine.ALIAS, null).keySet());
                    dao.saveControl(key, registered);
                    deploy.activate(replacement, seq + 3);
                    Assertions.assertEquals("building", dao.control(key, false).getString("state"));
                    deploy.retire(index, es.generationId(index));
                    Assertions.assertEquals("retired", dao.control(key, false).getString("state"));
                    Assertions.assertEquals(heads + 1, search.search(new JSONObject()).getLongValue("total"));
                } finally {
                    dao.sql().update("DELETE FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY=?", "index:" + replacement);
                    es.request("DELETE", "/" + replacement, null);
                }
                System.out.printf("Specialty SQL+Git+ES shadow: baseline=%d visibleHeads=%d applied=%d seconds=%.1f%n",
                        seq, heads, dao.control(key, false).getLongValue("appliedSeq"), (System.nanoTime() - start) / 1e9);
            } finally {
                worker.stop();
                dao.transaction(() -> {
                    dao.sql().update("DELETE FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID LIKE ?", prefix + "%");
                    dao.sql().update("DELETE FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY IN ('catalog',?)", key);
                    return null;
                });
                es.request("DELETE", "/" + index, null);
            }
        }
    }

    private static void prepareTag(JSONObject record, String label) {
        JSONObject entry = record.getJSONObject("entry");
        entry.put("tags", JSONObject.of("industry", new JSONArray(), "business", JSONArray.of("index-test")));
        record.put("tagDefinitions", JSONArray.of(JSONObject.of("dimension", "business", "tagId", "index-test", "label", label, "aliases", new JSONArray())));
        record.put("contentHash", PublicationDigest.digest(entry));
    }

    private static void append(SpecialtyCatalogDao dao, SpecialtyCatalogGit git, long seq, String release, List<JSONObject> rows) throws Exception {
        String parent = dao.commit(seq - 1);
        String commit = git.prepare(parent, release, new JSONArray(rows), System.currentTimeMillis());
        git.publish(parent, commit);
        var changes = new JSONArray();
        for (int i = 0; i < rows.size(); i++) {
            JSONObject row = rows.get(i);
            changes.add(JSONObject.of("itemNo", i + 1, "operationId", release, "ref", row.get("ref"),
                    "contentHash", row.get("contentHash"), "action", row.containsKey("withdrawn") ? "withdraw" : "publish"));
        }
        String manifest = git.manifestHash(commit, SpecialtyCatalogGit.MANIFEST_PATH);
        dao.transaction(() -> {
            dao.sql().update("INSERT INTO F_SPECIALTY_RELEASE (RELEASE_ID,RELEASE_SEQ,STATE_CODE,REPO_KEY,GIT_ALGORITHM,PARENT_OID,COMMIT_OID," +
                    "MANIFEST_PATH,MANIFEST_HASH,ITEM_COUNT,CHANGESET_JSON,CHANGESET_HASH,CREATED_AT,CONFIRMED_AT) " +
                    "VALUES (?,?,'confirmed','specialty','sha1',?,?,?,UNHEX(?),?,?,UNHEX(?),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))",
                    release, seq, parent, commit, SpecialtyCatalogGit.MANIFEST_PATH, manifest, rows.size(), changes.toJSONString(), PublicationDigest.digest(changes));
            var state = dao.control("catalog", true);
            state.put("confirmedSeq", seq);
            state.put("confirmedReleaseId", release);
            state.put("semanticSeq", seq);
            dao.saveControl("catalog", state);
            return null;
        });
    }
}
