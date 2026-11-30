package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;

import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dao.SpecialtySubmissionDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.po.SpecialtySubmission;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.template.service.impl.TemplateReleaseProof;

import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

class SpecialtySubmissionTest {
    @TempDir Path directory;
    private static final SpecialtyActor ADMIN =
            new SpecialtyActor("reviewer", List.of("publisher", "editor"), "web");
    private static final SpecialtyActor MCP =
            new SpecialtyActor("reviewer", List.of("publisher", "editor"), "mcp");
    private static final List<String> TABLES =
            List.of("SUBMISSION", "OPERATION", "RELEASE", "ENTRY", "CANDIDATE", "CONTROL");

    @Test
    void freezesOnlyTheSubmittedPrivateCitationForWorkspaceFilesAndAttachments() throws Exception {
        var archive = new SpecialtyPrivateArchive(directory);
        var items = new SpecialtySubmissionItems(archive, null);
        JSONObject item = item("one", "approval.one", "source");
        for (String location : List.of("/workspace/需求/业务规则.md", "补充说明.pdf")) {
            item.put("artifactRef", location);
            JSONObject refs = items.freeze(JSONArray.of(item));
            JSONObject saved =
                    archive.load(refs.getJSONObject("one"), SpecialtySubmissionItems.ITEM);
            Assertions.assertEquals(location, saved.getString("artifactRef"));
            Assertions.assertEquals("share this paragraph", saved.getString("excerpt"));
        }
        item.remove("excerpt");
        Assertions.assertThrows(ObjectException.class, () -> items.freeze(JSONArray.of(item)));
    }

    @Test
    void onlyNamedWebReviewersCanOpenTheQueueOrPublish() {
        var manager = new SpecialtySubmissionManagerImpl(null, null, null, null, null, null, null);
        for (SpecialtyActor denied :
                List.of(
                        MCP,
                        new SpecialtyActor("member", List.of(), "web"),
                        new SpecialtyActor(null, List.of(), "anonymous"))) {
            Assertions.assertThrows(
                    ObjectException.class, () -> manager.queue(null, null, null, 1, 10, denied));
            Assertions.assertThrows(
                    ObjectException.class, () -> manager.reviewDetail("id", denied));
            Assertions.assertThrows(
                    ObjectException.class, () -> manager.publish("id", new JSONObject(), denied));
        }
    }

    @ParameterizedTest
    @CsvSource({"PostgreSQL,postgresql", "Oracle,oracle"})
    void submissionDialectRoundTripsLargePrivateJson(String mode, String dialect) throws Exception {
        var ds =
                new DriverManagerDataSource(
                        "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=" + mode + ";DB_CLOSE_DELAY=-1",
                        "sa",
                        "");
        var jdbc = new JdbcTemplate(ds);
        Path ddl =
                Path.of(
                        "../locode-background-apis/src/main/resources/db/bootstrap/specialty-submission-"
                                + dialect
                                + ".sql");
        for (String statement : Files.readString(ddl).split(";"))
            if (!statement.isBlank()) jdbc.execute(statement);
        var dao = new SpecialtySubmissionDao(ds);
        SpecialtySubmission row = new SpecialtySubmission();
        row.setSubmissionId(UuidOpt.getUuidAsString22());
        row.setTopUnit("tenant");
        row.setApplicationId("app");
        row.setCreator("user");
        row.setCreateTime(new Date());
        row.setLastUpdateTime(row.getCreateTime());
        row.setLastUpdator("user");
        row.setManifestRef(JSONObject.of("kind", "submission"));
        row.setReviewJson(JSONObject.of("metadata", "汉字".repeat(90000)));
        row.setStatusCode("reviewing");
        row.setRevisionNo(1L);
        dao.insert(row);
        Assertions.assertEquals(
                row.getReviewJson(), dao.get(row.getSubmissionId(), true).getReviewJson());
        Assertions.assertEquals(
                1, dao.list("tenant", "app", "reviewing", null, null, 1, 1).total());
        row.setReviewer("editor");
        row.setReviewTime(new Date());
        row.setReviewComments("审".repeat(2000));
        row.setRevisionNo(2L);
        Assertions.assertTrue(dao.update(row, 1));
        Assertions.assertFalse(dao.update(row, 1));
        Assertions.assertEquals(
                row.getReviewComments(), dao.get(row.getSubmissionId(), false).getReviewComments());
    }

    /** Uses both production DDL scripts in an empty, explicitly local test schema. */
    @Test
    @EnabledIfEnvironmentVariable(
            named = "SPECIALTY_SUBMISSION_TEST_DB",
            matches = "jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/phase2_submission_test(\\?.*)?")
    void reviewsSupplementsRecoversGitAndOpensASeparateUpdateRound() throws Exception {
        var ds =
                new DriverManagerDataSource(
                        System.getenv("SPECIALTY_SUBMISSION_TEST_DB"),
                        "root",
                        System.getenv().getOrDefault("SPECIALTY_SUBMISSION_TEST_PASSWORD", ""));
        var catalog = new SpecialtyCatalogDao(ds, new DataSourceTransactionManager(ds));
        Assertions.assertEquals("phase2_submission_test", catalog.one("SELECT DATABASE()"));
        for (String table : TABLES)
            Assertions.assertEquals("0", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_" + table));
        String archiveId = UUID.randomUUID().toString();
        Files.writeString(
                directory.resolve("catalog-archive.json"),
                JSONObject.of("schemaVersion", 1, "archiveId", archiveId).toString());
        var archive = new SpecialtyPrivateArchive(directory);
        var dao = new SpecialtySubmissionDao(ds);
        var apps = Mockito.mock(ApplicationInfoDao.class);
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("app");
        app.setTopUnit("project-tenant");
        app.setProjectIdentity("source");
        app.setAppStatus("T");
        Mockito.when(apps.getObjectById("app")).thenReturn(app);
        // Same project-row lock as ApplicationInfoDao, held by the real MySQL transaction manager.
        catalog.sql()
                .execute(
                        "CREATE TABLE F_APPLICATION_INFO (APPLICATION_ID VARCHAR(32) PRIMARY KEY)"
                                + " ENGINE=InnoDB");
        catalog.sql().update("INSERT INTO F_APPLICATION_INFO VALUES ('app')");
        Mockito.when(apps.getApplicationForUpdate("app"))
                .thenAnswer(
                        call -> {
                            Assertions.assertEquals(
                                    "app",
                                    catalog.one(
                                            "SELECT APPLICATION_ID FROM F_APPLICATION_INFO WHERE"
                                                    + " APPLICATION_ID=? FOR UPDATE",
                                            "app"));
                            return app;
                        });
        var users = Mockito.mock(UserInfoManager.class);
        UserInfo creator = new UserInfo();
        creator.setUserCode("creator");
        creator.setUserName("Original submitter");
        UserInfo editor = new UserInfo();
        editor.setUserCode("editor");
        editor.setUserName("Latest submitter");
        Mockito.when(users.listUsersByCodes(Mockito.anyCollection()))
                .thenReturn(List.of(creator, editor));
        var proof = Mockito.mock(TemplateReleaseProof.class);
        ApplicationVersion v = new ApplicationVersion();
        v.setAppVersionId("release");
        v.setGitCommitId("sha");
        v.setVersionLabel("1");
        Mockito.when(proof.verifiedReleases(app)).thenReturn(List.of(v));
        var control =
                JSONObject.of(
                        "schemaVersion",
                        1,
                        "confirmedSeq",
                        0,
                        "semanticSeq",
                        0,
                        "workerEpoch",
                        0,
                        "archiveId",
                        archiveId);
        catalog.sql()
                .update("INSERT INTO F_SPECIALTY_CONTROL VALUES('catalog',?)", control.toString());
        try (var git =
                        Git.init()
                                .setBare(true)
                                .setInitialBranch("main")
                                .setDirectory(directory.resolve("git").toFile())
                                .call();
                var remote =
                        Git.init()
                                .setBare(true)
                                .setInitialBranch("main")
                                .setDirectory(directory.resolve("remote.git").toFile())
                                .call();
                var auth = Mockito.mockStatic(SecurityMetadata.class)) {
            var store =
                    new SpecialtyCatalogGit(
                            git.getRepository(),
                            "main",
                            remote.getRepository().getDirectory().toURI().toString(),
                            null);
            var runtime = new SpecialtyRelationalManagerImpl(catalog, store, archive, null);
            var manager =
                    new SpecialtySubmissionManagerImpl(
                            apps, dao, catalog, proof, archive, runtime, users);
            JSONObject response = manager.application("app", 1, 1, creator);
            String allocated = response.getString("submissionId");
            Assertions.assertEquals(0, response.getIntValue("historyTotal"));
            JSONObject first = item("first", "approval.first", "artifact");
            JSONObject second = item("second", "approval.second", "artifact");
            JSONObject input =
                    JSONObject.of(
                            "submissionId",
                            allocated,
                            "expectedRevision",
                            0,
                            "releaseId",
                            "release",
                            "items",
                            JSONArray.of(first, second));
            JSONObject initial = concurrentFirstSubmission(manager, input, creator);
            String id = initial.getString("submissionId");
            input.put("submissionId", id);
            Assertions.assertEquals("reviewing", initial.get("statusCode"));
            Assertions.assertEquals(initial, manager.submit("app", input, creator));
            Assertions.assertThrows(
                    ObjectException.class,
                    () ->
                            manager.submit(
                                    "app",
                                    JSONObject.of(
                                            "submissionId",
                                            UuidOpt.getUuidAsString22(),
                                            "expectedRevision",
                                            0,
                                            "releaseId",
                                            "release",
                                            "items",
                                            JSONArray.of(first)),
                                    editor));
            Assertions.assertEquals("0", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE"));
            JSONObject approved =
                    manager.review(
                            id,
                            JSONObject.of(
                                    "expectedRevision",
                                    1,
                                    "decisions",
                                    JSONObject.of("first", JSONObject.of("decision", "add")),
                                    "reviewComments",
                                    "review first"),
                            ADMIN);
            Assertions.assertEquals("reviewing", approved.getString("statusCode"));
            Assertions.assertThrows(
                    ObjectException.class,
                    () ->
                            manager.publish(
                                    id,
                                    JSONObject.of("expectedRevision", approved.get("revisionNo")),
                                    ADMIN));
            Assertions.assertEquals("reviewer", approved.get("reviewer"));
            second.getJSONObject("entry").put("title", "updated applicant title");
            JSONObject supplemented =
                    manager.submit(
                            "app",
                            JSONObject.of(
                                    "submissionId",
                                    id,
                                    "expectedRevision",
                                    2,
                                    "releaseId",
                                    "release",
                                    "items",
                                    JSONArray.of(first, second)),
                            editor);
            Assertions.assertEquals(initial.get("createTime"), supplemented.get("createTime"));
            Assertions.assertEquals("creator", supplemented.get("creator"));
            Assertions.assertEquals("editor", supplemented.get("lastUpdator"));
            Assertions.assertEquals("Latest submitter", supplemented.get("lastUpdatorName"));
            Assertions.assertNotNull(supplemented.getJSONObject("decisions").get("first"));
            JSONObject ready =
                    manager.review(
                            id,
                            JSONObject.of(
                                    "expectedRevision",
                                    3,
                                    "decisions",
                                    JSONObject.of("second", JSONObject.of("decision", "add")),
                                    "reviewComments",
                                    "approved"),
                            ADMIN);
            Assertions.assertEquals("ready", ready.getString("statusCode"));
            catalog.sql()
                    .execute(
                            "CREATE TRIGGER interrupt_submission BEFORE UPDATE ON"
                                    + " F_SPECIALTY_RELEASE FOR EACH ROW BEGIN IF"
                                    + " NEW.STATE_CODE='confirmed' THEN SIGNAL SQLSTATE '45000' SET"
                                    + " MESSAGE_TEXT='fixture'; END IF; END");
            try {
                Assertions.assertThrows(
                        org.springframework.dao.DataAccessException.class,
                        () -> manager.publish(id, JSONObject.of("expectedRevision", 4), ADMIN));
            } finally {
                catalog.sql().execute("DROP TRIGGER interrupt_submission");
            }
            JSONObject interrupted = manager.reviewDetail(id, ADMIN);
            Assertions.assertEquals("publishing", interrupted.get("statusCode"));
            Assertions.assertEquals("0", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_ENTRY"));
            String operation = interrupted.getString("operationId");
            Assertions.assertNotNull(operation);
            Assertions.assertNotNull(remote.getRepository().resolve("refs/heads/main"));
            // Another authorized reviewer resumes the original publisher's frozen operation and
            // receipt.
            SpecialtyActor nextReviewer =
                    new SpecialtyActor("second-admin", List.of("editor", "publisher"), "web");
            JSONObject published =
                    manager.publish(id, JSONObject.of("expectedRevision", 4), nextReviewer);
            Assertions.assertEquals("published", published.get("statusCode"));
            JSONObject result = published.getJSONObject("decisions").getJSONObject("first");
            Assertions.assertEquals("approval.first@1.0.0", result.get("publishedRef"));
            Assertions.assertEquals(operation, published.get("operationId"));
            JSONObject receipt =
                    runtime.execute(
                                    "operation_read",
                                    JSONObject.of("operationId", operation),
                                    ADMIN)
                            .getJSONObject("result");
            Assertions.assertEquals("1", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION"));
            Assertions.assertEquals("1", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
            Assertions.assertEquals("2", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_ENTRY"));
            Assertions.assertThrows(
                    ObjectException.class,
                    () ->
                            runtime.execute(
                                    "candidate_read",
                                    JSONObject.of(
                                            "candidateId",
                                            receipt.getJSONArray("items")
                                                    .getJSONObject(0)
                                                    .get("candidateId")),
                                    MCP));
            Assertions.assertEquals(
                    published, manager.publish(id, JSONObject.of("expectedRevision", 4), ADMIN));
            JSONObject contributed = manager.application("app", 1, 1, creator);
            String updateId = contributed.getString("submissionId");
            Assertions.assertNotEquals(id, updateId);
            manager.submit(
                    "app",
                    JSONObject.of(
                            "submissionId",
                            updateId,
                            "expectedRevision",
                            0,
                            "baseSubmissionId",
                            id,
                            "releaseId",
                            "release",
                            "items",
                            JSONArray.of(first, second)),
                    creator);
            JSONObject closed =
                    manager.review(
                            updateId,
                            JSONObject.of(
                                    "expectedRevision",
                                    1,
                                    "decisions",
                                    JSONObject.of(
                                            "first",
                                            JSONObject.of(
                                                    "decision",
                                                    "reuse",
                                                    "targetRef",
                                                    result.get("publishedRef"),
                                                    "baseHash",
                                                    catalog.publicHeadHash("approval.first")),
                                            "second",
                                            JSONObject.of("decision", "reject")),
                                    "reviewComments",
                                    "second: incomplete permission"),
                            ADMIN);
            Assertions.assertEquals("no_release", closed.get("statusCode"));
            JSONObject history = manager.application("app", 2, 1, creator);
            Assertions.assertEquals(id, history.getJSONObject("lastPublished").get("submissionId"));
            Assertions.assertEquals(updateId, history.getJSONObject("latest").get("submissionId"));
            Assertions.assertEquals(
                    id, history.getJSONArray("history").getJSONObject(0).get("submissionId"));
            Assertions.assertEquals(2, history.getIntValue("historyTotal"));
            Assertions.assertEquals(
                    1, manager.queue("no_release", null, null, 1, 1, ADMIN).getIntValue("total"));
            Assertions.assertEquals("1", catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
            verifyStaleRevision(manager, runtime, catalog, id, creator, ADMIN);
            JSONArray linked = manager.linked("app", creator).getJSONArray("items");
            Assertions.assertEquals(
                    java.util.Set.of("approval.first", "approval.second", "approval.keep"),
                    new java.util.HashSet<>(
                            linked.toList(JSONObject.class).stream()
                                    .map(i -> i.getString("itemId"))
                                    .toList()));
            Assertions.assertEquals(3, linked.size());
            JSONObject current =
                    linked.toList(JSONObject.class).stream()
                            .filter(i -> "approval.first".equals(i.getString("itemId")))
                            .findFirst()
                            .orElseThrow();
            Assertions.assertEquals("approval.first", current.getString("itemId"));
            Assertions.assertEquals("approval.first@1.2.0", current.getString("targetRef"));
            Assertions.assertEquals(
                    catalog.publicHeadHash("approval.first"), current.getString("baseHash"));
            Assertions.assertEquals("reuse", current.getString("proposal"));
            runtime.execute(
                    "entry_delete",
                    JSONObject.of(
                            "operationId",
                            "project-knowledge-delete",
                            "ref",
                            current.get("targetRef"),
                            "expectedHash",
                            current.get("baseHash")),
                    ADMIN);
            var remaining =
                    manager.linked("app", creator).getJSONArray("items").toList(JSONObject.class);
            Assertions.assertEquals(
                    java.util.Set.of("approval.second", "approval.keep"),
                    remaining.stream()
                            .map(i -> i.getString("itemId"))
                            .collect(java.util.stream.Collectors.toSet()));
            Assertions.assertEquals(published, manager.projectDetail("app", id, creator));
            Assertions.assertEquals(published, manager.reviewDetail(id, ADMIN));
            Assertions.assertEquals(
                    published, manager.publish(id, JSONObject.of("expectedRevision", 4), ADMIN));
            Assertions.assertEquals(
                    receipt,
                    runtime.execute(
                                    "operation_read",
                                    JSONObject.of("operationId", operation),
                                    ADMIN)
                            .get("result"));
            Assertions.assertNull(catalog.headVersion("approval.first"));
            String latest =
                    manager.application("app", 1, 1, creator)
                            .getJSONObject("lastPublished")
                            .getString("submissionId");
            verifyLargeUpdate(manager, catalog, remote, latest, creator, ADMIN);
            auth.verify(
                    () ->
                            SecurityMetadata.assertAdminOrDeveloper(
                                    "project-tenant", "app", "creator"),
                    Mockito.atLeastOnce());
        } finally {
            Assertions.assertEquals(
                    archiveId, catalog.control("catalog", false).getString("archiveId"));
            for (String table : TABLES) catalog.sql().update("DELETE FROM F_SPECIALTY_" + table);
            catalog.sql().execute("DROP TABLE F_APPLICATION_INFO");
        }
    }

    private JSONObject concurrentFirstSubmission(
            SpecialtySubmissionManagerImpl manager, JSONObject first, UserInfo user)
            throws Exception {
        JSONObject other = SpecialtyContent.copy(first);
        other.put("submissionId", UuidOpt.getUuidAsString22());
        var pool = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(2);
        try {
            var results =
                    List.of(first, other).stream()
                            .map(
                                    request ->
                                            pool.submit(
                                                    () -> {
                                                        try (var auth =
                                                                Mockito.mockStatic(
                                                                        SecurityMetadata.class)) {
                                                            start.countDown();
                                                            Assertions.assertTrue(
                                                                    start.await(
                                                                            10, TimeUnit.SECONDS));
                                                            return manager.submit(
                                                                    "app", request, user);
                                                        } catch (ObjectException competingRound) {
                                                            Assertions.assertEquals(
                                                                    SpecialtyManagerImpl.conflict(
                                                                                    "submission.round")
                                                                            .getMessage(),
                                                                    competingRound.getMessage());
                                                            return null;
                                                        }
                                                    }))
                            .toList();
            var winner = results.get(0).get(30, TimeUnit.SECONDS);
            var contender = results.get(1).get(30, TimeUnit.SECONDS);
            Assertions.assertNotEquals(winner == null, contender == null);
            Assertions.assertEquals(
                    1, manager.application("app", 1, 20, user).getIntValue("historyTotal"));
            return winner == null ? contender : winner;
        } finally {
            pool.shutdownNow();
        }
    }

    private void verifyStaleRevision(
            SpecialtySubmissionManagerImpl manager,
            SpecialtyRelationalManagerImpl runtime,
            SpecialtyCatalogDao catalog,
            String base,
            UserInfo user,
            SpecialtyActor actor)
            throws Exception {
        String id = manager.application("app", 1, 1, user).getString("submissionId");
        JSONObject revised = item("revise", "approval.first", "artifact");
        revised.getJSONObject("entry").put("version", "1.2.0");
        String originalHash = catalog.publicHeadHash("approval.first");
        revised.putAll(
                JSONObject.of(
                        "targetRef",
                        "approval.first@1.0.0",
                        "baseHash",
                        originalHash,
                        "proposal",
                        "revise"));
        manager.submit(
                "app",
                JSONObject.of(
                        "submissionId",
                        id,
                        "baseSubmissionId",
                        base,
                        "expectedRevision",
                        0,
                        "releaseId",
                        "release",
                        "items",
                        JSONArray.of(revised, item("unaffected", "approval.keep", "artifact"))),
                user);
        JSONObject approve =
                JSONObject.of(
                        "decision",
                        "revise",
                        "targetRef",
                        revised.get("targetRef"),
                        "baseHash",
                        originalHash);
        manager.review(
                id,
                JSONObject.of(
                        "expectedRevision",
                        1,
                        "decisions",
                        JSONObject.of(
                                "revise", approve, "unaffected", JSONObject.of("decision", "add"))),
                actor);
        JSONObject independent =
                runtime.execute(
                        "entry_metadata_publish",
                        JSONObject.of(
                                "operationId",
                                "independent-edit",
                                "ref",
                                revised.get("targetRef"),
                                "expectedHash",
                                originalHash,
                                "tags",
                                revised.getJSONObject("entry").get("tags"),
                                "sourceRegion",
                                "江苏省/南京市",
                                "customerContext",
                                null),
                        actor);
        long releasesBefore =
                Long.parseLong(catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
        Assertions.assertThrows(
                ObjectException.class,
                () -> manager.publish(id, JSONObject.of("expectedRevision", 2), actor));
        var stale = manager.reviewDetail(id, actor);
        Assertions.assertEquals("ready", stale.get("statusCode"));
        Assertions.assertEquals(2, stale.getIntValue("revisionNo"));
        Assertions.assertEquals(
                "revise", stale.getJSONObject("decisions").getJSONObject("revise").get("decision"));
        Assertions.assertEquals(
                "add",
                stale.getJSONObject("decisions").getJSONObject("unaffected").get("decision"));
        Assertions.assertNull(stale.get("operationId"));
        Assertions.assertNull(catalog.publicHeadHash("approval.keep"));
        Assertions.assertEquals(
                releasesBefore,
                Long.parseLong(catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE")));
        approve.put("targetRef", independent.get("ref"));
        approve.put("baseHash", independent.get("contentHash"));
        var checked =
                manager.review(
                        id,
                        JSONObject.of(
                                "expectedRevision",
                                stale.get("revisionNo"),
                                "decisions",
                                JSONObject.of("revise", approve)),
                        actor);
        var released =
                manager.publish(
                        id, JSONObject.of("expectedRevision", checked.get("revisionNo")), actor);
        Assertions.assertEquals(
                "approval.first@1.2.0",
                released.getJSONObject("decisions").getJSONObject("revise").get("publishedRef"));
    }

    private void verifyLargeUpdate(
            SpecialtySubmissionManagerImpl manager,
            SpecialtyCatalogDao catalog,
            Git remote,
            String base,
            UserInfo user,
            SpecialtyActor actor)
            throws Exception {
        String id = manager.application("app", 1, 1, user).getString("submissionId");
        JSONArray entries = new JSONArray();
        JSONObject decisions = new JSONObject();
        for (int i = 0; i < 101; i++) {
            String item = "item-" + i;
            entries.add(item(item, "approval.bulk-" + i, "artifact"));
            decisions.put(item, JSONObject.of("decision", "add"));
        }
        entries.getJSONObject(0)
                .getJSONObject("entry")
                .put(
                        "relations",
                        JSONArray.of(
                                JSONObject.of("type", "uses", "ref", "approval.bulk-100@1.0.0")));
        String parent = remote.getRepository().resolve("refs/heads/main").name();
        long operations = Long.parseLong(catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION"));
        long releases = Long.parseLong(catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
        manager.submit(
                "app",
                JSONObject.of(
                        "submissionId",
                        id,
                        "expectedRevision",
                        0,
                        "baseSubmissionId",
                        base,
                        "releaseId",
                        "release",
                        "items",
                        entries),
                user);
        manager.review(id, JSONObject.of("expectedRevision", 1, "decisions", decisions), actor);
        JSONObject published = manager.publish(id, JSONObject.of("expectedRevision", 2), actor);
        Assertions.assertEquals("published", published.get("statusCode"));
        Assertions.assertNotNull(published.getString("operationId"));
        Assertions.assertEquals(101, published.getJSONObject("decisions").size());
        for (int i = 0; i < 101; i++) {
            JSONObject decision = published.getJSONObject("decisions").getJSONObject("item-" + i);
            Assertions.assertEquals("approval.bulk-" + i + "@1.0.0", decision.get("publishedRef"));
        }
        var latest =
                remote.log()
                        .add(remote.getRepository().resolve("refs/heads/main"))
                        .setMaxCount(1)
                        .call()
                        .iterator()
                        .next();
        Assertions.assertEquals(1, latest.getParentCount());
        Assertions.assertEquals(parent, latest.getParent(0).name());
        Assertions.assertEquals(
                operations + 1,
                Long.parseLong(catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION")));
        Assertions.assertEquals(
                releases + 1,
                Long.parseLong(catalog.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE")));
        Assertions.assertEquals(
                "101",
                catalog.one(
                        "SELECT ITEM_COUNT FROM F_SPECIALTY_RELEASE ORDER BY RELEASE_SEQ DESC LIMIT"
                                + " 1"));
        Assertions.assertEquals(
                published, manager.publish(id, JSONObject.of("expectedRevision", 2), actor));
    }

    private JSONObject item(String id, String entryId, String artifactRef) throws Exception {
        JSONObject fixture;
        try (var stream = getClass().getResourceAsStream("/specialty/approval.json")) {
            fixture = JSON.parseObject(stream.readAllBytes());
        }
        fixture.remove("expectedHash");
        fixture.getJSONObject("entry").put("entryId", entryId);
        fixture.putAll(
                JSONObject.of(
                        "itemId",
                        id,
                        "artifactRef",
                        artifactRef,
                        "permission",
                        "public summary approved",
                        "anchor",
                        "chapter one",
                        "excerpt",
                        "share this paragraph",
                        "proposal",
                        "add",
                        "rationale",
                        "standalone requirement"));
        return fixture;
    }
}
