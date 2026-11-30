package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONObject;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dao.SpecialtyIndexDao;
import net.locode.platform.specialty.service.impl.SpecialtyManagerImpl;
import net.locode.platform.specialty.service.impl.SpecialtyRelationalManagerImpl;
import net.locode.platform.specialty.service.impl.SpecialtySearchCatalogImpl;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import org.apache.http.HttpHost;
import org.eclipse.jgit.api.Git;
import org.elasticsearch.client.RestClient;
import org.junit.jupiter.api.Assertions;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

/** Uses the production DDL in a dedicated empty MySQL schema and an empty local Elasticsearch cluster. */
public final class SpecialtyManagerFixture implements AutoCloseable {
    private static final String DB = "locode_specialty_manager_test";
    private static final String INDEX = SpecialtySearchEngine.ALIAS + "-v004";
    private static final List<String> TABLES = List.of("OPERATION", "CANDIDATE", "ENTRY", "RELEASE", "CONTROL");
    private final HikariDataSource ds = new HikariDataSource();
    private final String archiveId = UUID.randomUUID().toString();
    private final RestClient client;
    private final SpecialtySearchEngine es;
    private final SpecialtyPrivateArchive archive;
    private final Git local;
    private final Git remote;
    private final SpecialtyCatalogDao dao;
    private String indexUuid;
    private SpecialtyIndexWorker worker;

    public SpecialtyManagerFixture(Path root) throws Exception {
        String url = System.getenv("LOCODE_TEST_SPECIALTY_MANAGER_DB");
        Assertions.assertTrue(url.matches("jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/" + DB + "(?:\\?.*)?"));
        ds.setJdbcUrl(url);
        ds.setUsername(System.getenv("LOCODE_TEST_SPECIALTY_MANAGER_USER"));
        ds.setPassword(System.getenv("LOCODE_TEST_SPECIALTY_MANAGER_PASSWORD"));
        dao = new SpecialtyCatalogDao(ds, new DataSourceTransactionManager(ds));
        Assertions.assertEquals(DB, dao.one("SELECT DATABASE()"));
        for (String table : TABLES) Assertions.assertEquals("0", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_" + table));

        int port = Integer.parseInt(System.getenv("LOCODE_TEST_SPECIALTY_MANAGER_ES_PORT"));
        client = RestClient.builder(new HttpHost("127.0.0.1", port)).build();
        es = new SpecialtySearchEngine(client);
        Assertions.assertEquals("specialty-manager-test", es.request("GET", "/", null).getString("cluster_name"));
        Assertions.assertTrue(es.request("GET", "/_alias", null).values().stream()
                .map(JSONObject.class::cast).noneMatch(index -> index.getJSONObject("aliases").containsKey(SpecialtySearchEngine.ALIAS)));
        Path privateDir = Files.createDirectory(root.resolve("private"));
        Files.writeString(privateDir.resolve("catalog-archive.json"), JSONObject.of("schemaVersion", 1, "archiveId", archiveId).toString());
        archive = new SpecialtyPrivateArchive(privateDir);
        local = Git.init().setBare(true).setDirectory(root.resolve("writer.git").toFile()).setInitialBranch("main").call();
        remote = Git.init().setBare(true).setDirectory(root.resolve("remote.git").toFile()).setInitialBranch("main").call();
    }

    public void initialize() throws IOException {
        dao.sql().update("INSERT INTO F_SPECIALTY_CONTROL VALUES('catalog',?)",
                JSONObject.of("schemaVersion", 1, "archiveId", archiveId, "confirmedSeq", 0, "semanticSeq", 0, "workerEpoch", 0).toJSONString());
        open();
        worker.createGeneration(INDEX, 1, 0);
        indexUuid = es.generationId(INDEX);
        Assertions.assertTrue(worker.advance(INDEX));
        new SpecialtyIndexDeployment(worker, es, dao).activate(INDEX, 0);
    }

    public SpecialtyCatalogDao dao() { return dao; }

    /** Reopens service instances over exactly the same durable catalog and Git object stores. */
    public SpecialtyManagerImpl open() {
        return open(new SpecialtyCatalogGit(local.getRepository(), "main", remote.getRepository().getDirectory().toURI().toString(), null));
    }

    public SpecialtyManagerImpl unavailableRemote() {
        String missing = local.getRepository().getDirectory().toPath().resolveSibling("unavailable-remote.git").toUri().toString();
        return open(new SpecialtyCatalogGit(local.getRepository(), "main", missing, null));
    }

    private SpecialtyManagerImpl open(SpecialtyCatalogGit git) {
        if (worker != null) worker.stop();
        var search = new SpecialtySearchManagerImpl(new SpecialtySearchCatalogImpl(dao, git), es);
        worker = new SpecialtyIndexWorker(dao, git, es, search, new SpecialtyIndexDao(dao));
        return new SpecialtyManagerImpl(new SpecialtyRelationalManagerImpl(dao, git, archive, search));
    }

    public void catchUp() {
        try {
            while (worker.advance(INDEX)) { /* replay all confirmed releases */ }
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    @Override public void close() throws IOException {
        try {
            if (worker != null) worker.stop();
            Assertions.assertEquals(archiveId, dao.control("catalog", false).getString("archiveId"));
            if (indexUuid != null) {
                Assertions.assertEquals(indexUuid, es.generationId(INDEX));
                es.request("DELETE", "/" + INDEX, null);
            }
            for (String table : TABLES) dao.sql().update("DELETE FROM F_SPECIALTY_" + table);
        } finally {
            local.close();
            remote.close();
            client.close();
            ds.close();
        }
    }
}
