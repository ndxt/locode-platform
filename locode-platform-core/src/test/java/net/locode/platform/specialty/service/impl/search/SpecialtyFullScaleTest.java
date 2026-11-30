package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONObject;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.service.impl.SpecialtyManagerImpl;
import net.locode.platform.specialty.service.impl.SpecialtyRelationalManagerImpl;
import net.locode.platform.specialty.dao.SpecialtyIndexDao;
import net.locode.platform.specialty.service.impl.SpecialtySearchCatalogImpl;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import org.apache.http.HttpHost;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.storage.file.FileRepositoryBuilder;
import org.elasticsearch.client.RestClient;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Opt-in, writes synthetic fixtures only to an explicitly isolated SQL schema, local Git pair and ES cluster. */
@EnabledIfEnvironmentVariable(named="SPECIALTY_SCALE_ROOT", matches=".+")
class SpecialtyFullScaleTest {
    private static final String INDEX = "locode-specialty-v001";
    private static final String DB = "locode_specialty_100k_test";
    private static final int BATCH = 1000;
    private static final long START = System.nanoTime();

    @Test void publicCatalogAndAllPagesAgreeAcrossMysqlGitAndElasticsearch() throws Exception {
        Path root = Path.of(System.getenv("SPECIALTY_SCALE_ROOT")).toAbsolutePath();
        int target = Integer.parseInt(System.getenv().getOrDefault("SPECIALTY_SCALE_COUNT","100000"));
        int esPort = Integer.parseInt(System.getenv("SPECIALTY_SCALE_ES_PORT"));
        String url = System.getenv("SPECIALTY_SCALE_JDBC_URL");
        Assertions.assertTrue(target >= BATCH && target <= 10_000_000 && target % BATCH == 0);
        Assertions.assertTrue(url.matches("jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/" + DB + "(?:\\?.*)?"));
        try (var ds = new HikariDataSource(); RestClient client = RestClient.builder(new HttpHost("127.0.0.1",esPort)).build()) {
            ds.setJdbcUrl(url);
            ds.setUsername(System.getenv("SPECIALTY_SCALE_JDBC_USER"));
            ds.setPassword(System.getenv("SPECIALTY_SCALE_JDBC_PASSWORD"));
            ds.setMaximumPoolSize(3);
            var dao = new SpecialtyCatalogDao(ds,new DataSourceTransactionManager(ds));
            Assertions.assertEquals(DB,dao.one("SELECT DATABASE()"));
            var es = new SpecialtySearchEngine(client);
            Assertions.assertEquals("specialty-full-scale-isolated",es.request("GET","/",null).getString("cluster_name"));
            JSONObject scope = setup(root,dao,target);
            var archive = new SpecialtyPrivateArchive(root.resolve("private"));
            archive.verify(scope.getString("archiveId"));
            try (Git local = bare(root.resolve("writer.git")); Git upstream = bare(root.resolve("remote.git"))) {
                // This isolated receiver has an explicit maintenance window after the load.
                var receiveConfig = upstream.getRepository().getConfig();
                receiveConfig.setInt("gc", null, "auto", 0);
                receiveConfig.setInt("gc", null, "autoPackLimit", 0);
                receiveConfig.save();
                var git = new SpecialtyCatalogGit(local.getRepository(),"main",upstream.getRepository().getDirectory().toURI().toString(),null);
                var search = new SpecialtySearchManagerImpl(new SpecialtySearchCatalogImpl(dao,git),es);
                var indexDao = new SpecialtyIndexDao(dao);
                var worker = new SpecialtyIndexWorker(dao,git,es,search,indexDao);
                var manager = new SpecialtyManagerImpl(new SpecialtyRelationalManagerImpl(dao,git,archive,search));
                var fixture = new SpecialtyScaleFixture(dao,git,archive);
                try {
                    seed(root,dao,git,upstream,fixture,target);
                    String key = "index:" + INDEX;
                    if (dao.one("SELECT CONTROL_KEY FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY=?",key) == null)
                        worker.createGeneration(INDEX,1,0);
                    var targetControl = dao.control(key,false);
                    Assertions.assertEquals(es.generationId(INDEX),targetControl.getString("indexUuid"));
                    if ("building".equals(targetControl.get("state"))) {
                        if (!targetControl.getBooleanValue("baselineReady")) Assertions.assertTrue(worker.advance(INDEX));
                        Assertions.assertEquals(target / BATCH,dao.control(key,false).getLongValue("appliedSeq"));
                        Assertions.assertEquals(target,es.request("GET","/" + INDEX + "/_count",null).getIntValue("count"));
                        new SpecialtyIndexDeployment(worker,es,dao).activate(INDEX,target/BATCH);
                    }
                    log(root,"indexReady",target,Map.of());
                    verifyPages(root,dao,manager,target);
                    checkSingleReleaseAndWithdrawal(manager,worker,fixture,target);
                    log(root,"complete",target,Map.of("liveIncrementalPublications",1,"liveWithdrawals",1));
                } finally {
                    worker.stop();
                }
            }
        }
    }

    private static JSONObject setup(Path root, SpecialtyCatalogDao dao, int count) throws IOException {
        if (!Files.exists(root)) Files.createDirectory(root);
        var marker = root.resolve("scale-fixture.json");
        if (!Files.exists(marker)) {
            try (var listing = Files.list(root)) { Assertions.assertEquals(0,listing.count()); }
            for (String name : List.of("CONTROL","RELEASE","ENTRY","CANDIDATE","OPERATION"))
                Assertions.assertEquals("0",dao.one("SELECT COUNT(*) FROM F_SPECIALTY_" + name));
            String archiveId = UUID.randomUUID().toString();
            var privateDir = Files.createDirectory(root.resolve("private"));
            Files.writeString(privateDir.resolve("catalog-archive.json"),JSONObject.of("archiveId",archiveId,"schemaVersion",1).toString());
            Files.writeString(marker,JSONObject.of("archiveId",archiveId,"count",count).toString());
            dao.sql().update("INSERT INTO F_SPECIALTY_CONTROL VALUES('catalog',?)",JSONObject.of("archiveId",archiveId,
                    "schemaVersion",1,"workerEpoch",0,"confirmedSeq",0,"confirmedReleaseId",null,"semanticSeq",0).toString());
        }
        var witness = JSONObject.parseObject(Files.readString(marker));
        Assertions.assertEquals(count,witness.getIntValue("count"));
        Assertions.assertEquals(witness.get("archiveId"),dao.control("catalog",false).get("archiveId"));
        return witness;
    }

    private static Git bare(Path path) throws Exception {
        if (Files.exists(path)) return new Git(new FileRepositoryBuilder().setGitDir(path.toFile()).setMustExist(true).build());
        return Git.init().setBare(true).setInitialBranch("main").setDirectory(path.toFile()).call();
    }

    private static void log(Path root,String event,int count,Map<String,?> more) throws IOException {
        var row = JSONObject.of("event",event,"entries",count,"elapsedMs",(System.nanoTime()-START)/1_000_000);
        row.putAll(more);
        String line = row.toJSONString();
        Files.writeString(root.resolve("metrics.ndjson"),line + "\n",StandardOpenOption.CREATE,StandardOpenOption.APPEND);
        System.out.println("SPECIALTY_SCALE " + line);
    }

    private static void seed(Path root, SpecialtyCatalogDao dao, SpecialtyCatalogGit git, Git remote,
                             SpecialtyScaleFixture fixture,int count) throws Exception {
        int size = Integer.parseInt(dao.one("SELECT COUNT(*) FROM F_SPECIALTY_ENTRY"));
        long seq = dao.control("catalog",false).getLongValue("confirmedSeq");
        Assertions.assertEquals(seq * BATCH,size);
        String parent = dao.commit(seq);
        for (int n=size; n<count; n+=BATCH) {
            int batch = n/BATCH+1;
            fixture.persistBatch(n,n+BATCH-1,batch,parent);
            parent=dao.commit(batch);
            Assertions.assertEquals(parent,remote.getRepository().resolve("refs/heads/main").name());
            log(root,"batchConfirmed",n + BATCH,Map.of("releaseSeq",batch));
        }
        Assertions.assertEquals(String.valueOf(count*2L),dao.one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION"));
        Assertions.assertEquals(String.valueOf(count),dao.one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE"));
        // Packing the fixture writer is a separate measured activity; the remote keeps its original objects.
        try (Git local = bare(root.resolve("writer.git"))) {
            local.gc().call();
        }
        log(root,"gitPacked",count,Map.of());
    }

    private static void verifyPages(Path root, SpecialtyCatalogDao dao, SpecialtyManagerImpl manager,int count) throws Exception {
        Map<String,String> expected = new HashMap<>();
        dao.sql().query("SELECT CONCAT(ENTRY_ID,'@',HEAD_VERSION),LOWER(HEX(CONTENT_HASH)) FROM F_SPECIALTY_ENTRY WHERE WITHDRAW_SEQ IS NULL",
                rs -> {expected.put(rs.getString(1),rs.getString(2));});
        Assertions.assertEquals(count,expected.size());
        var pages = new ArrayList<Long>();
        var detail = new ArrayList<Long>();
        String cursor = null;
        int n=0;
        do {
            JSONObject input = JSONObject.of("limit",200);
            if (cursor!=null) input.put("cursor",cursor);
            long before = System.nanoTime();
            JSONObject response = manager.execute("search",input,null);
            pages.add(System.nanoTime()-before);
            Assertions.assertEquals(count,response.getIntValue("total"));
            Assertions.assertEquals(response.getLongValue("confirmedSeq"),response.getLongValue("watermark"));
            for (JSONObject row : response.getJSONArray("items").toList(JSONObject.class)) {
                String ref = row.getString("ref"), hash=row.getString("contentHash");
                Assertions.assertEquals(hash,expected.remove(ref),ref);
                Assertions.assertFalse(row.getJSONObject("entry").containsKey("bodyMarkdown"));
                if (++n % 100 == 0) {
                    before=System.nanoTime();
                    var item=manager.execute("read",JSONObject.of("entryId",row.getJSONObject("entry").getString("entryId")),null);
                    detail.add(System.nanoTime()-before);
                    Assertions.assertEquals(hash,item.get("contentHash"));
                    Assertions.assertFalse(item.getJSONArray("sources").isEmpty());
                }
            }
            cursor=response.getString("nextCursor");
        } while (cursor!=null);
        Assertions.assertTrue(expected.isEmpty());
        var facets = manager.execute("facets",new JSONObject(),null);
        Assertions.assertEquals(count,facets.getJSONArray("industry").toList(JSONObject.class).stream().mapToLong(x -> x.getLongValue("count")).sum());
        log(root,"verifiedAllPages",n,Map.of("pages",pages.size(),"pageP95ms",p95(pages),"details",detail.size(),"detailP95ms",p95(detail)));
    }

    private static double p95(List<Long> values) {
        long[] sorted=values.stream().mapToLong(Long::longValue).toArray();
        Arrays.sort(sorted);
        return sorted[(int)Math.ceil(sorted.length * 0.95)-1]/1_000_000d;
    }

    private static void checkSingleReleaseAndWithdrawal(SpecialtyManagerImpl manager, SpecialtyIndexWorker worker,
                                                       SpecialtyScaleFixture fixture,int n) throws Exception {
        var mcp = new SpecialtyActor(SpecialtyScaleFixture.ACTOR,List.of("editor","publisher"),"mcp");
        var web = new SpecialtyActor("scale-owner",List.of("editor","publisher"),"web");
        JSONObject record=fixture.record(n);
        JSONObject draft=manager.execute("candidate_create",fixture.createCommand(record,"scale-api-create"),mcp);
        var request = JSONObject.of("operationId","scale-api-publish","candidateId",draft.get("candidateId"),"expectedRevision",1,"contentHash",draft.get("contentHash"));
        JSONObject receipt=manager.execute("release_publish",request,mcp);
        Assertions.assertEquals(receipt,manager.execute("release_publish",request,mcp));
        Assertions.assertTrue(worker.advance(INDEX));
        var q=JSONObject.of("query",record.getJSONObject("entry").getString("entryId"));
        Assertions.assertEquals(1,manager.execute("search",q,null).getIntValue("total"));
        manager.execute("release_withdraw",JSONObject.of("operationId","scale-api-withdraw","ref",receipt.get("ref"),"expectedHash",receipt.get("contentHash"),"reason","合成撤回验收"),web);
        Assertions.assertThrows(RuntimeException.class,() -> manager.execute("read",JSONObject.of("entryId",record.getJSONObject("entry").getString("entryId")),null));
        Assertions.assertThrows(RuntimeException.class,() -> manager.execute("search",q,null));
        Assertions.assertTrue(worker.advance(INDEX));
        Assertions.assertEquals(0,manager.execute("search",q,null).getIntValue("total"));
    }
}
