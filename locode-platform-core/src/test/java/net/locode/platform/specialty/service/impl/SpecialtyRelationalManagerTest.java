package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

/** Supply an empty, disposable MySQL database with the approved five-table DDL. */
@EnabledIfEnvironmentVariable(named="SPECIALTY_TEST_JDBC_URL",matches=".+")
class SpecialtyRelationalManagerTest {
    @TempDir Path temp;
    private SpecialtyCatalogDao fixtureDao;
    private String fixtureArchive;

    @org.junit.jupiter.api.AfterEach
    void cleanFixture() {
        if (fixtureDao == null || !fixtureArchive.equals(fixtureDao.control("catalog", false).getString("archiveId"))) return;
        fixtureDao.transaction(() -> {
            for (String suffix : List.of("OPERATION","CANDIDATE","ENTRY","RELEASE","CONTROL"))
                fixtureDao.sql().update("DELETE FROM F_SPECIALTY_" + suffix);
            return null;
        });
    }

    @Test void publishesEditsWithdrawsAndReplaysPermanentReceipts() throws Exception {
        var ds = new DriverManagerDataSource(System.getenv("SPECIALTY_TEST_JDBC_URL"),
                System.getenv("SPECIALTY_TEST_JDBC_USER"),System.getenv("SPECIALTY_TEST_JDBC_PASSWORD"));
        var failConfirmation = new java.util.concurrent.atomic.AtomicBoolean();
        var dao = new SpecialtyCatalogDao(ds, new DataSourceTransactionManager(ds)) {
            @Override
            public void confirmRelease(String releaseId, long seq, String oid, String manifestHash) {
                super.confirmRelease(releaseId, seq, oid, manifestHash);
                if (failConfirmation.getAndSet(false)) throw new IllegalStateException("simulated interruption before commit");
            }
        };
        Assertions.assertTrue(dao.one("select database()").endsWith("_runtime_test"));
        Assertions.assertEquals("0",dao.one("select count(*) from F_SPECIALTY_CONTROL"));
        String archiveId = UUID.randomUUID().toString();
        var control = JSONObject.of("schemaVersion",1,"confirmedSeq",0,"confirmedReleaseId",null,"semanticSeq",0,
                "workerEpoch",0,"activeReleaseId",null,"leaseUntil",null,"archiveId",archiveId);
        dao.sql().update("insert into F_SPECIALTY_CONTROL values('catalog',?)",control.toString());
        fixtureDao = dao;
        fixtureArchive = archiveId;
        Path dir = Files.createDirectory(temp.resolve("private"));
        Files.writeString(dir.resolve("catalog-archive.json"),JSONObject.of("schemaVersion",1,"archiveId",archiveId).toString());
        var archive = new SpecialtyPrivateArchive(dir);
        try (Git git = Git.init().setBare(true).setInitialBranch("main").setDirectory(temp.resolve("public.git").toFile()).call()) {
            var store = new SpecialtyCatalogGit(git.getRepository(),"main",null,null);
            var runtime = new SpecialtyRelationalManagerImpl(dao,store,archive,null);
            var maintainer = new SpecialtyActor("web-owner",List.of("editor","publisher"),"web");
            var mcp = new SpecialtyActor("agent-user",List.of("editor","publisher"),"mcp");
            JSONObject fixture;
            try (var input = getClass().getResourceAsStream("/specialty/approval.json")) {
                fixture = com.alibaba.fastjson2.JSON.parseObject(input.readAllBytes());
            }
            String hash = fixture.getString("expectedHash");
            fixture.remove("expectedHash");
            fixture.put("rationale","A documented acceptance boundary");
            fixture.put("operationId","create");
            JSONObject e = JSONObject.of("locator","restricted-file","permission","approved","allowExternalAgent",true);
            JSONObject register = e.clone();
            register.put("operationId","source");
            String source = runtime.execute("source_register",register,mcp).getString("sourceId");
            fixture.put("evidence",JSONObject.of("sourceId",source));
            JSONObject item = runtime.execute("candidate_create",fixture,mcp);
            String id = item.getString("candidateId");
            var target = JSONObject.of("candidateId",id);
            Assertions.assertEquals(item,runtime.execute("candidate_read",target,maintainer));
            var publish = JSONObject.of("operationId","release","candidateId",id,"expectedRevision",1,"contentHash",hash);
            // Simulate the process losing the SQL confirmation after Git durably accepted the batch.
            failConfirmation.set(true);
            Assertions.assertThrows(RuntimeException.class, () -> runtime.execute("release_publish",publish,mcp));
            Assertions.assertEquals("pending", runtime.execute("operation_read",JSONObject.of("operationId","release"),mcp).get("status"));
            Assertions.assertThrows(ObjectException.class, () -> runtime.execute("read",JSONObject.of("entryId","approval.amount-boundary"),null));
            dao.sql().update("UPDATE F_SPECIALTY_CONTROL SET CONTROL_VALUE=JSON_SET(CONTROL_VALUE,'$.leaseUntil','2000-01-01T00:00:00Z') WHERE CONTROL_KEY='catalog'");
            var recovered = new SpecialtyRelationalManagerImpl(dao,store,archive,null);
            recovered.recoverPending();
            JSONObject released = recovered.execute("release_publish",publish,mcp);
            String ref = released.getString("ref");
            Assertions.assertEquals(hash,runtime.execute("read",JSONObject.of("entryId","approval.amount-boundary"),null).getString("contentHash"));
            Assertions.assertEquals(released,runtime.execute("release_publish",publish,mcp));
            JSONObject direct = JSONObject.of("operationId","meta","ref",ref,"expectedHash",hash,
                    "tags",fixture.getJSONObject("entry").get("tags"),"customerContext",null,"sourceRegion","江苏省/南京市");
            JSONObject next = runtime.execute("entry_metadata_publish",direct,maintainer);
            Assertions.assertThrows(ObjectException.class, () -> runtime.execute("merge_preview",target,maintainer));
            JSONObject changed = runtime.execute("read",JSONObject.of("entryId","approval.amount-boundary"),null);
            Assertions.assertEquals("江苏省/南京市",changed.getJSONObject("entry").getString("sourceRegion"));
            Assertions.assertEquals(fixture.getJSONObject("entry").get("bodyMarkdown"),changed.getJSONObject("entry").get("bodyMarkdown"));
            var withdrawn = JSONObject.of("operationId","withdraw","ref",ref,"expectedHash",hash,"reason","historical correction");
            Assertions.assertThrows(ObjectException.class,() -> runtime.execute("release_withdraw",withdrawn,maintainer));
            withdrawn.put("ref",next.get("ref"));
            withdrawn.put("expectedHash",next.get("contentHash"));
            runtime.execute("release_withdraw",withdrawn,maintainer);
            Assertions.assertThrows(ObjectException.class,() -> runtime.execute("read",JSONObject.of("entryId","approval.amount-boundary"),null));
            Assertions.assertEquals(1,runtime.execute("candidate_list",JSONObject.of("status","withdrawn"),maintainer).getIntValue("total"));
            JSONObject reissue = JSONObject.parseObject(fixture.toJSONString());
            reissue.put("operationId","reissue");
            reissue.getJSONObject("entry").put("version","2.0.0");
            reissue.put("baseRef",ref);
            Assertions.assertThrows(ObjectException.class,() -> runtime.execute("candidate_create",reissue,mcp));
            reissue.put("baseRef",next.get("ref"));
            JSONObject reissueDraft = runtime.execute("candidate_create",reissue,mcp);
            Assertions.assertNull(runtime.execute("merge_preview",JSONObject.of("candidateId",reissueDraft.get("candidateId")),mcp).get("before"));
            fixture.put("operationId","draft");
            fixture.getJSONObject("entry").put("entryId","approval.next");
            JSONObject draft = runtime.execute("candidate_create",fixture,mcp);
            var delete = JSONObject.of("operationId","delete","candidateId",draft.get("candidateId"),"expectedRevision",1);
            JSONObject deleted = runtime.execute("candidate_delete",delete,mcp);
            // Recreate the Java service to check that replays depend only on the durable stores.
            var restarted = new SpecialtyRelationalManagerImpl(dao,store,archive,null);
            Assertions.assertEquals(deleted,restarted.execute("candidate_delete",delete,mcp));
            Assertions.assertEquals(released,restarted.execute("operation_read",JSONObject.of("operationId","release"),mcp).get("result"));
            Assertions.assertThrows(ObjectException.class,() -> restarted.execute("operation_read",JSONObject.of("operationId","release"),maintainer));
            publish.put("expectedRevision",17);
            Assertions.assertThrows(ObjectException.class,() -> restarted.execute("release_publish",publish,mcp));
            Assertions.assertEquals("8",dao.one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION"));
            Assertions.assertEquals("3",dao.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
            Assertions.assertEquals("1",dao.one("SELECT COUNT(*) FROM F_SPECIALTY_ENTRY"));
        }
    }
}
