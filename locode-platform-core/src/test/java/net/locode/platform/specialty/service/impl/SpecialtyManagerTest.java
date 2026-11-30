package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.service.SpecialtyRelationalManager;
import net.locode.platform.specialty.service.impl.search.SpecialtyManagerFixture;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

@EnabledIfEnvironmentVariable(named = "LOCODE_TEST_SPECIALTY_MANAGER_DB", matches = ".+")
class SpecialtyManagerTest {
    private static final SpecialtyActor EDITOR = new SpecialtyActor("editor", List.of("editor"), "mcp");
    private static final SpecialtyActor WEB_EDITOR = new SpecialtyActor("editor", List.of("editor"), "web");
    private static final SpecialtyActor WEB_MAINTAINER = new SpecialtyActor("maintainer", List.of("editor", "publisher"), "web");
    private static final SpecialtyActor PUBLISHER = new SpecialtyActor("publisher", List.of("publisher"), "mcp");
    private static final String ID = "approval.amount-boundary";
    private static final String REF = ID + "@1.0.0";
    @TempDir Path temp;
    SpecialtyManagerFixture services;
    SpecialtyManagerImpl manager;
    JSONObject fixture;
    String expectedHash;

    @BeforeEach void setup() throws Exception {
        try (InputStream input = getClass().getResourceAsStream("/specialty/approval.json")) {
            fixture = JSON.parseObject(input.readAllBytes());
        }
        expectedHash = (String)fixture.remove("expectedHash");
        fixture.put("evidence", JSONObject.of("locator", "private-material-section-1", "permission", "approved for external preparation", "allowExternalAgent", true));
        fixture.put("rationale", "Confirm the boundary and preserve regional scope");
        services = new SpecialtyManagerFixture(temp);
        services.initialize();
        reopen();
    }

    private void reopen() {
        manager = services.open();
    }

    @AfterEach void close() throws IOException {
        if (services != null) services.close();
    }

    private JSONObject publicRead(String action, JSONObject input) {
        if ("search".equals(action) || "facets".equals(action)) services.catchUp();
        return manager.execute(action, input, null);
    }

    private long confirmed() {
        return services.dao().control("catalog", false).getLongValue("confirmedSeq");
    }

    private long finishedAt(String operationId) {
        return Long.parseLong(services.dao().one("""
                SELECT TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', FINISHED_AT) DIV 1000
                  FROM F_SPECIALTY_OPERATION WHERE OPERATION_ID=?
                """, operationId));
    }

    private JSONObject call(String action, JSONObject input, SpecialtyActor actor) {
        JSONObject command = input.clone();
        command.putIfAbsent("operationId", UUID.randomUUID().toString());
        return manager.execute(action, command, actor);
    }

    private JSONObject command(JSONObject item) {
        return JSONObject.of("candidateId", item.get("candidateId"), "expectedRevision", item.get("revision"));
    }

    private JSONObject publication(JSONObject candidate) {
        JSONObject input = command(candidate);
        input.put("contentHash", candidate.get("contentHash"));
        return input;
    }

    private JSONObject publish(JSONObject candidate) {
        return call("release_publish", publication(candidate), PUBLISHER);
    }

    private JSONObject newEntry(String id) {
        JSONObject input = SpecialtyContent.copy(fixture);
        input.getJSONObject("entry").put("entryId", id);
        return input;
    }

    @Test void publishesAnAdditionAndRevisionOnceAndReplaysTheFrozenBatchAfterGitSucceeds() throws Exception {
        publish(call("candidate_create", fixture, EDITOR));
        services.catchUp();
        JSONObject addition = call("candidate_create", newEntry("approval.extra"), EDITOR);
        JSONObject revision = newEntry(ID);
        revision.put("baseRef", REF);
        revision.getJSONObject("entry").put("version", "1.1.0");
        revision.getJSONObject("entry").put("summary", "Changed after a documented correction.");
        JSONObject updated = call("candidate_create", revision, EDITOR);
        JSONArray items = JSONArray.of(publication(addition), publication(updated));
        JSONObject input = JSONObject.of("operationId", "batch-with-revision", "items", items);
        var dao = services.dao();

        // Let Git accept the entire batch, then interrupt only the SQL confirmation transaction.
        dao.sql().execute("CREATE TRIGGER interrupt_batch BEFORE UPDATE ON F_SPECIALTY_RELEASE " +
                "FOR EACH ROW BEGIN IF NEW.STATE_CODE='confirmed' THEN " +
                "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture: lost confirmation'; END IF; END");
        try {
            Assertions.assertThrows(org.springframework.dao.DataAccessException.class,
                    () -> manager.execute("release_publish_batch", input, PUBLISHER));
        } finally {
            dao.sql().execute("DROP TRIGGER interrupt_batch");
        }
        String release = dao.control("catalog", false).getString("activeReleaseId");
        Assertions.assertNotNull(release);
        Assertions.assertEquals(1, confirmed());
        Assertions.assertEquals(REF, publicRead("read", JSONObject.of("entryId", ID)).get("ref"));
        Assertions.assertThrows(ObjectException.class, () -> publicRead("read", JSONObject.of("entryId", "approval.extra")));
        JSONObject receiptQuery = JSONObject.of("operationId", input.get("operationId"));
        Assertions.assertEquals("pending", manager.execute("operation_read", receiptQuery, PUBLISHER).get("status"));
        JSONObject result;
        try (Git remote = Git.open(temp.resolve("remote.git").toFile())) {
            var target = remote.getRepository().resolve("refs/heads/main");
            Assertions.assertEquals(target.name(), dao.one("SELECT COMMIT_OID FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID=?", release));
            reopen();
            result = manager.execute("release_publish_batch", input, PUBLISHER);
            Assertions.assertEquals(target.name(), result.get("commit"));
            Assertions.assertEquals(target, remote.getRepository().resolve("refs/heads/main"));
            Assertions.assertTrue(remote.tagList().call().isEmpty());
        }
        Assertions.assertEquals(result, manager.execute("release_publish_batch", input, PUBLISHER));
        Assertions.assertEquals(result, manager.execute("operation_read", receiptQuery, PUBLISHER).get("result"));
        JSONArray published = result.getJSONArray("items");
        Assertions.assertEquals(2, published.size());
        for (int i = 0; i < published.size(); i++) {
            JSONObject item = published.getJSONObject(i);
            Assertions.assertEquals(items.getJSONObject(i).get("candidateId"), item.get("candidateId"));
            Assertions.assertEquals(items.getJSONObject(i).get("contentHash"), item.get("contentHash"));
            String entryId = i == 0 ? "approval.extra" : ID;
            Assertions.assertEquals(entryId + (i == 0 ? "@1.0.0" : "@1.1.0"), item.get("ref"));
            Assertions.assertEquals(String.valueOf(i + 1), dao.one(
                    "SELECT PUBLISH_ITEM_NO FROM F_SPECIALTY_ENTRY WHERE ENTRY_ID=? AND PUBLISH_SEQ=2", entryId));
            Assertions.assertEquals(item.get("contentHash"), publicRead("read", JSONObject.of("entryId", entryId)).get("contentHash"));
        }
        Assertions.assertEquals(2, confirmed());
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("search", new JSONObject(), null));
        JSONObject page = publicRead("search", new JSONObject());
        Assertions.assertEquals(2, page.getIntValue("total"));
        Assertions.assertEquals(2, page.getLongValue("watermark"));
        Assertions.assertEquals("5", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION"));
        Assertions.assertEquals("2", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
        JSONObject reordered = JSONObject.of("operationId", input.get("operationId"), "items",
                JSONArray.of(publication(updated), publication(addition)));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("release_publish_batch", reordered, PUBLISHER));
        SpecialtyActor sameUserWeb = new SpecialtyActor(PUBLISHER.id(), PUBLISHER.roles(), "web");
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("operation_read", receiptQuery, sameUserWeb));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("operation_read", receiptQuery, EDITOR));
        // An external replay must respect the current per-candidate visibility projection.
        dao.sql().update("UPDATE F_SPECIALTY_CANDIDATE SET ALLOW_EXTERNAL_AGENT=0 WHERE CANDIDATE_ID=?", updated.get("candidateId"));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("operation_read", receiptQuery, PUBLISHER));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("release_publish_batch", input, PUBLISHER));
    }

    @ParameterizedTest
    @ValueSource(strings = {"source", "tag", "entry", "candidate", "revision", "hash", "restricted"})
    void rejectsTheWholeBatchBeforeReservingARelease(String conflict) throws IOException {
        JSONObject first = newEntry(ID);
        JSONObject second = newEntry("entry".equals(conflict) ? ID : "approval.extra");
        if ("source".equals(conflict)) {
            second.getJSONArray("sources").getJSONObject(0).put("title", "Conflicting card content");
            second.getJSONObject("entry").getJSONArray("sourceRefs").getJSONObject(0).remove("contentHash");
        }
        if ("tag".equals(conflict)) {
            JSONObject definition = JSONObject.of("dimension", "industry", "tagId", "office", "label", "办公", "aliases", new JSONArray());
            first.put("tagDefinitions", JSONArray.of(definition));
            second.put("tagDefinitions", JSONArray.of(JSONObject.of("dimension", "industry", "tagId", "office", "label", "办公服务", "aliases", new JSONArray())));
        }
        if ("restricted".equals(conflict)) second.getJSONObject("evidence").put("allowExternalAgent", false);
        JSONObject a = call("candidate_create", first, WEB_MAINTAINER);
        JSONObject b = call("candidate_create", second, WEB_MAINTAINER);
        JSONObject member = publication("candidate".equals(conflict) ? a : b);
        if ("revision".equals(conflict)) member.put("expectedRevision", 2);
        if ("hash".equals(conflict)) member.put("contentHash", "0".repeat(64));
        JSONObject input = JSONObject.of("items", JSONArray.of(publication(a), member), "operationId", "rejected-batch");
        ObjectException failure = Assertions.assertThrows(ObjectException.class, () -> manager.execute("release_publish_batch", input, PUBLISHER));
        JSONObject error = Assertions.assertInstanceOf(JSONObject.class, failure.getObjectData());
        Assertions.assertEquals(2, error.getIntValue("itemNo"));
        Assertions.assertEquals(member.get("candidateId"), error.get("candidateId"));
        Assertions.assertEquals(0, confirmed());
        Assertions.assertNull(services.dao().control("catalog", false).get("activeReleaseId"));
        Assertions.assertEquals("0", services.dao().one("SELECT COUNT(*) FROM F_SPECIALTY_RELEASE"));
        Assertions.assertEquals("0", services.dao().one("SELECT COUNT(*) FROM F_SPECIALTY_OPERATION WHERE OPERATION_ID='rejected-batch'"));
        Assertions.assertEquals("2", services.dao().one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE WHERE STATUS_CODE='draft'"));
        try (Git remote = Git.open(temp.resolve("remote.git").toFile())) {
            Assertions.assertNull(remote.getRepository().resolve("main"));
        }
    }

    @Test void rejectsEmptyBatchesAndLinksToAHeadReplacedInTheSameBatch() {
        Assertions.assertThrows(ObjectException.class,
                () -> call("release_publish_batch", JSONObject.of("items", new JSONArray()), PUBLISHER));
        publish(call("candidate_create", fixture, EDITOR));
        JSONObject related = newEntry("approval.linked");
        related.getJSONObject("entry").put("relations", JSONArray.of(JSONObject.of("type", "uses", "ref", REF)));
        JSONObject link = publication(call("candidate_create", related, EDITOR));
        JSONObject revision = newEntry(ID);
        revision.put("baseRef", REF);
        revision.getJSONObject("entry").put("version", "1.1.0");
        JSONObject target = publication(call("candidate_create", revision, EDITOR));
        for (JSONArray members : List.of(JSONArray.of(link, target), JSONArray.of(target, link))) {
            JSONObject input = JSONObject.of("items", members);
            ObjectException failure = Assertions.assertThrows(ObjectException.class,
                    () -> call("release_publish_batch", input, PUBLISHER));
            JSONObject error = Assertions.assertInstanceOf(JSONObject.class, failure.getObjectData());
            Assertions.assertEquals(members.indexOf(link) + 1, error.getIntValue("itemNo"));
            Assertions.assertEquals(link.get("candidateId"), error.get("candidateId"));
        }
        Assertions.assertEquals(1, confirmed());
        Assertions.assertNull(services.dao().control("catalog", false).get("activeReleaseId"));
    }

    @Test void publishesOverOneHundredCandidatesInOneReleaseAndIndexesEveryCurrentHead() {
        JSONArray members = new JSONArray();
        for (int i = 0; i < 101; i++) {
            JSONObject draft = call("candidate_create", newEntry("approval.batch-" + i), EDITOR);
            members.add(publication(draft));
        }
        JSONObject input = JSONObject.of("items", members, "operationId", "large-batch");
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("release_publish_batch", input, EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("release_publish_batch", input, null));
        JSONObject receipt = manager.execute("release_publish_batch", input, PUBLISHER);
        Assertions.assertEquals(101, receipt.getJSONArray("items").size());
        Assertions.assertEquals(1, confirmed());
        Assertions.assertEquals("101", services.dao().one(
                "SELECT COUNT(*) FROM F_SPECIALTY_ENTRY WHERE PUBLISH_SEQ=1 AND PUBLISH_ITEM_NO BETWEEN 1 AND 101"));
        JSONObject page = publicRead("search", JSONObject.of("limit", 100));
        Assertions.assertEquals(101, page.getIntValue("total"));
        Assertions.assertEquals(1, page.getLongValue("watermark"));
    }

    @Test void rejectsChangingASharedSourceVersionAtDraftAndPublication() {
        JSONObject different = SpecialtyContent.copy(fixture);
        different.getJSONObject("entry").put("entryId", "approval.other-boundary");
        different.getJSONArray("sources").getJSONObject(0).put("title", "修改后的来源名称");
        different.getJSONObject("entry").getJSONArray("sourceRefs").getJSONObject(0).remove("contentHash");
        JSONObject draft = call("candidate_create", different, EDITOR);
        publish(call("candidate_create", fixture, EDITOR));

        Assertions.assertThrows(ObjectException.class, () -> publish(draft));
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", different, EDITOR));
        Assertions.assertEquals(1, confirmed());
    }

    @Test void validatesNewRelationsAgainstTheCurrentVersionAndPreservesInheritedProvenance() {
        publish(call("candidate_create", fixture, EDITOR));
        JSONObject referring = SpecialtyContent.copy(fixture);
        JSONObject entry = referring.getJSONObject("entry");
        entry.put("entryId", "approval.related");
        JSONObject relation = JSONObject.of("type", "uses", "ref", ID + "@99.0.0");
        entry.put("relations", JSONArray.of(relation));
        JSONObject future = call("candidate_create", referring, EDITOR);
        Assertions.assertThrows(ObjectException.class, () -> publish(future));

        relation.put("ref", REF);
        JSONObject linked = publish(call("candidate_create", referring, EDITOR));
        JSONObject other = SpecialtyContent.copy(referring);
        other.getJSONObject("entry").put("entryId", "approval.another");
        JSONObject pending = call("candidate_create", other, EDITOR);

        fixture.put("baseRef", REF);
        fixture.getJSONObject("entry").put("version", "1.0.1");
        JSONObject target = publish(call("candidate_create", fixture, EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> publish(pending));

        referring.put("baseRef", linked.get("ref"));
        entry.put("version", "1.0.1");
        relation.put("type", "refines");
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", referring, EDITOR));
        relation.put("type", "uses");
        JSONObject inherited = publish(call("candidate_create", referring, EDITOR));
        JSONArray stored = publicRead("read", JSONObject.of("entryId", "approval.related")).getJSONObject("entry").getJSONArray("relations");
        Assertions.assertEquals(JSONArray.of(relation), stored);

        call("release_withdraw", JSONObject.of("ref", target.get("ref"), "expectedHash", target.get("contentHash"),
                "reason", "Withdraw referenced target"), WEB_MAINTAINER);
        referring.put("baseRef", inherited.get("ref"));
        entry.put("version", "1.0.2");
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", referring, EDITOR));
        entry.put("relations", new JSONArray());
        Assertions.assertEquals("approval.related@1.0.2", publish(call("candidate_create", referring, EDITOR)).get("ref"));
    }

    @Test void publishesAndRecoversWithdrawals() {
        String op = UUID.randomUUID().toString();
        fixture.put("operationId", op);
        JSONObject draft = call("candidate_create", fixture, EDITOR);
        Assertions.assertEquals(draft, call("candidate_create", fixture, EDITOR));
        Assertions.assertEquals(expectedHash, draft.getString("contentHash"));
        Assertions.assertFalse(draft.getJSONObject("evidence").containsKey("excerpt"));
        Assertions.assertThrows(ObjectException.class, () -> publicRead("read", JSONObject.of("entryId", ID)));
        Assertions.assertEquals(REF, publish(draft).get("ref"));
        reopen();
        JSONObject detail = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals(expectedHash, detail.get("contentHash"));
        Assertions.assertFalse(detail.toJSONString().contains("private-material"));
        Assertions.assertEquals(draft, manager.execute("operation_read", JSONObject.of("operationId", op), EDITOR).get("result"));
        JSONObject withdrawal = JSONObject.of("ref", REF, "expectedHash", expectedHash, "reason", "outdated content", "operationId", "withdraw");
        Assertions.assertThrows(ObjectException.class, () -> call("release_withdraw", withdrawal, PUBLISHER));
        call("release_withdraw", withdrawal, new SpecialtyActor("publisher", List.of("publisher"), "web"));
        reopen();
        JSONObject list = call("candidate_list", JSONObject.of("status", "withdrawn"), WEB_MAINTAINER);
        Assertions.assertEquals(1, list.getIntValue("total"));
        Assertions.assertEquals(finishedAt("withdraw"), list.getJSONArray("items").getJSONObject(0).getLongValue("updatedAt"));
        Assertions.assertEquals(0, publicRead("search", new JSONObject()).getIntValue("total"));
        Assertions.assertThrows(ObjectException.class, () -> publicRead("read", JSONObject.of("entryId", ID)));
        Assertions.assertThrows(ObjectException.class, () -> publish(draft));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void deletesKnowledgeAndItsDraftsWhileKeepingSharedBatchAndHistory(boolean withdrawn) throws Exception {
        var dao = services.dao();
        JSONObject candidate = call("candidate_create", fixture, EDITOR);
        String other = "approval.retained";
        JSONObject sibling = call("candidate_create", newEntry(other), EDITOR);
        JSONObject batch = JSONObject.of("operationId", "publish-both", "items",
                JSONArray.of(publication(candidate), publication(sibling)));
        JSONObject published = call("release_publish_batch", batch, PUBLISHER);
        Assertions.assertEquals(2, publicRead("search", new JSONObject()).getIntValue("total"));
        JSONObject revision = newEntry(ID);
        revision.put("baseRef", REF);
        revision.getJSONObject("entry").put("version", "1.1.0");
        call("candidate_create", revision, EDITOR);
        JSONObject deletion = JSONObject.of("operationId", "delete-knowledge", "ref", REF, "expectedHash", expectedHash);
        Assertions.assertThrows(ObjectException.class, () -> call("entry_delete", deletion, PUBLISHER));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_delete", deletion, WEB_EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_delete", deletion, null));
        JSONObject stale = deletion.clone();
        stale.put("expectedHash", "0".repeat(64));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_delete", stale, WEB_MAINTAINER));
        if (withdrawn) {
            call("release_withdraw", JSONObject.of("ref", REF, "expectedHash", expectedHash, "reason", "superseded"), WEB_MAINTAINER);
            Assertions.assertTrue(call("candidate_read", command(candidate), WEB_MAINTAINER).getBooleanValue("isWithdrawnHead"));
        } else {
            dao.sql().execute("CREATE TRIGGER interrupt_delete BEFORE UPDATE ON F_SPECIALTY_RELEASE FOR EACH ROW "
                    + "BEGIN IF NEW.STATE_CODE='confirmed' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture: interrupt delete'; END IF; END");
            try {
                Assertions.assertThrows(RuntimeException.class, () -> call("entry_delete", deletion, WEB_MAINTAINER));
                Assertions.assertEquals("2", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE WHERE ENTRY_ID=?", ID));
                Assertions.assertNotNull(dao.headVersion(ID));
            } finally {
                dao.sql().execute("DROP TRIGGER interrupt_delete");
            }
        }
        reopen();
        JSONObject deleted = call("entry_delete", deletion, WEB_MAINTAINER);
        Assertions.assertTrue(deleted.getBooleanValue("deleted"));
        Assertions.assertEquals(deleted, call("entry_delete", deletion, WEB_MAINTAINER));
        Assertions.assertEquals(2, confirmed()); // One deletion or one prior withdrawal changed the public tree.
        Assertions.assertNull(dao.headVersion(ID));
        Assertions.assertEquals("0", dao.one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE WHERE ENTRY_ID=?", ID));
        Assertions.assertThrows(ObjectException.class, () -> publicRead("read", JSONObject.of("entryId", ID)));
        ObjectException waiting = Assertions.assertThrows(ObjectException.class,
                () -> manager.execute("search", new JSONObject(), null));
        Assertions.assertEquals(ResponseData.HTTP_SERVICE_UNAVAILABLE, waiting.getExceptionCode());
        JSONObject page = publicRead("search", new JSONObject());
        Assertions.assertEquals(1, page.getIntValue("total"));
        Assertions.assertEquals(other, page.getJSONArray("items").getJSONObject(0).getJSONObject("entry").get("entryId"));
        try (Git remote = Git.open(temp.resolve("remote.git").toFile())) {
            var git = new SpecialtyCatalogGit(remote.getRepository(), "main", null, null);
            String main = remote.getRepository().resolve("refs/heads/main").name();
            Assertions.assertNull(git.currentRecord(main, ID));
            Assertions.assertNotNull(git.currentRecord(main, other));
            Assertions.assertNotNull(git.currentRecord(published.getString("commit"), ID));
        }
        Assertions.assertEquals(published, call("release_publish_batch", batch, PUBLISHER));
        Assertions.assertEquals(deleted, manager.execute("operation_read", JSONObject.of("operationId", "delete-knowledge"), WEB_MAINTAINER).get("result"));
        Assertions.assertNull(dao.headVersion(ID));
        Assertions.assertEquals(2, confirmed());
    }

    @Test void filtersAndPaginatesVisibleCandidateSummariesByTheirLastChange() {
        // Give two visible drafts the same update time and leave one without a recorded time.
        long boundary = 1795449600000L;
        List<String> tiedIds = new ArrayList<>();
        for (String operation : List.of("first", "second", "undated", "private")) {
            fixture.put("operationId", operation);
            fixture.getJSONObject("evidence").put("allowExternalAgent", !"private".equals(operation));
            JSONObject result = call("candidate_create", fixture, WEB_MAINTAINER);
            String id = result.getString("candidateId");
            if (Set.of("first", "second").contains(operation)) tiedIds.add(id);
            java.time.LocalDateTime time = java.time.LocalDateTime.ofInstant(
                    java.time.Instant.ofEpochMilli(boundary + ("private".equals(operation) ? 1 : 0)), java.time.ZoneOffset.UTC);
            services.dao().sql().update("UPDATE F_SPECIALTY_CANDIDATE SET UPDATED_AT=? WHERE CANDIDATE_ID=?",
                    "undated".equals(operation) ? null : time, id);
        }
        reopen();

        JSONObject all = call("candidate_list", new JSONObject(), WEB_MAINTAINER);
        Assertions.assertEquals(4, all.getIntValue("total"));
        Assertions.assertEquals(30, all.getIntValue("limit"));
        Assertions.assertEquals(0, all.getIntValue("offset"));
        Assertions.assertNull(all.getJSONArray("items").getJSONObject(3).get("updatedAt"));
        Assertions.assertEquals(3, call("candidate_list", new JSONObject(), EDITOR).getIntValue("total"));
        JSONObject filters = JSONObject.of("status", "draft", "updatedFrom", boundary, "updatedBefore", boundary + 1, "limit", 1);
        tiedIds.sort(String::compareTo);
        for (int offset = 0; offset < 2; offset++) {
            filters.put("offset", offset);
            JSONObject page = call("candidate_list", filters, EDITOR);
            Assertions.assertEquals(2, page.getIntValue("total"));
            Assertions.assertEquals(offset, page.getIntValue("offset"));
            JSONArray items = page.getJSONArray("items");
            Assertions.assertEquals(1, items.size());
            JSONObject row = items.getJSONObject(0);
            Assertions.assertEquals(tiedIds.get(offset), row.get("candidateId"));
            Assertions.assertEquals(boundary, row.getLongValue("updatedAt"));
            Assertions.assertEquals(Set.of("candidateId", "revision", "status", "entry", "updatedAt"), row.keySet());
            Assertions.assertEquals(Set.of("entryId", "version", "title"), row.getJSONObject("entry").keySet());
        }
        Assertions.assertEquals(0, call("candidate_list", JSONObject.of("updatedBefore", boundary), WEB_MAINTAINER).getIntValue("total"));
        Assertions.assertEquals(1, call("candidate_list", JSONObject.of("updatedFrom", boundary + 1), WEB_MAINTAINER).getIntValue("total"));
        filters.put("offset", 2);
        JSONObject pastEnd = call("candidate_list", filters, EDITOR);
        Assertions.assertEquals(2, pastEnd.getIntValue("total"));
        Assertions.assertTrue(pastEnd.getJSONArray("items").isEmpty());
        for (JSONObject invalid : List.of(JSONObject.of("status", "pending"), JSONObject.of("offset", -1),
                JSONObject.of("limit", 201), JSONObject.of("updatedFrom", "2026-11-24"),
                JSONObject.of("updatedFrom", boundary, "updatedBefore", boundary))) {
            Assertions.assertThrows(ObjectException.class, () -> call("candidate_list", invalid, EDITOR));
        }
    }

    @Test void deletesOnlyAnEditableCandidateAndKeepsTheOperationReceipt() {
        JSONObject draft = call("candidate_create", fixture, EDITOR);
        JSONObject command = command(draft);
        command.put("operationId", UUID.randomUUID().toString());
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_delete", command, PUBLISHER));
        JSONObject stale = command.clone();
        stale.put("expectedRevision", 0);
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_delete", stale, EDITOR));
        JSONObject removed = call("candidate_delete", command, EDITOR);
        Assertions.assertTrue(removed.getBooleanValue("deleted"));
        Assertions.assertEquals(draft.get("candidateId"), removed.get("candidateId"));
        reopen();
        Assertions.assertEquals(removed, call("candidate_delete", command, EDITOR));
        Assertions.assertEquals(removed, manager.execute("operation_read", command, EDITOR).get("result"));
        Assertions.assertTrue(call("candidate_list", new JSONObject(), EDITOR).getJSONArray("items").isEmpty());
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_read", command, EDITOR));
        JSONObject another = call("candidate_create", fixture, EDITOR);
        publish(another);
        JSONObject published = call("candidate_read", command(another), EDITOR);
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_delete", command(published), EDITOR));
        Assertions.assertEquals(1, publicRead("search", new JSONObject()).getIntValue("total"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"web", "mcp"})
    void directPublicationRequiresTheExactDigestAndKeepsAuditPrivate(String channel) throws IOException {
        SpecialtyActor publisher = new SpecialtyActor("publisher", List.of("publisher"), channel);
        JSONObject candidate = call("candidate_create", fixture, EDITOR);
        JSONObject publication = command(candidate);
        Assertions.assertThrows(ObjectException.class, () -> call("release_publish", publication, publisher));
        publication.put("contentHash", "0".repeat(64));
        Assertions.assertThrows(ObjectException.class, () -> call("release_publish", publication, publisher));
        publication.put("contentHash", expectedHash);
        Assertions.assertThrows(ObjectException.class, () -> call("release_publish", publication, EDITOR));
        Assertions.assertEquals(0, publicRead("search", new JSONObject()).getIntValue("total"));

        JSONObject receipt = call("release_publish", publication, publisher);
        Assertions.assertEquals(REF, receipt.getString("ref"));
        Assertions.assertEquals(expectedHash, receipt.getString("contentHash"));
        String releaseId = receipt.getString("releaseId");
        try (Git git = Git.open(temp.resolve("remote.git").toFile());
             RevWalk walk = new RevWalk(git.getRepository())) {
            var commit = git.getRepository().resolve("refs/heads/main");
            Assertions.assertEquals(receipt.getString("commit"), commit.name());
            Assertions.assertEquals(commit.name(), services.dao().one("SELECT COMMIT_OID FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID=?", releaseId));
            try (TreeWalk manifest = TreeWalk.forPath(git.getRepository(), SpecialtyCatalogGit.MANIFEST_PATH,
                    walk.parseCommit(commit).getTree())) {
                Assertions.assertNotNull(manifest);
                String contents = new String(git.getRepository().open(manifest.getObjectId(0)).getBytes(), StandardCharsets.UTF_8);
                Assertions.assertTrue(contents.contains(expectedHash));
                Assertions.assertFalse(contents.contains("directPublication"));
            }
        }

        reopen();
        JSONObject published = call("candidate_read", command(candidate), publisher);
        JSONObject audit = published.getJSONObject("directPublication");
        Assertions.assertEquals("published", published.getString("status"));
        Assertions.assertFalse(published.containsKey("approval"));
        Assertions.assertEquals(publisher.id(), audit.getString("publisher"));
        Assertions.assertEquals(candidate.getLongValue("revision"), audit.getLongValue("revision"));
        Assertions.assertEquals(expectedHash, audit.getString("contentHash"));
        Assertions.assertNotNull(audit.get("at"));
        JSONObject detail = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals(expectedHash, detail.getString("contentHash"));
        Assertions.assertFalse(detail.containsKey("directPublication"));
    }

    @Test void acceptsLocationOnlyAndProtectsSourceRestrictionsAndPublicFields() {
        JSONObject cap = manager.execute("capabilities", new JSONObject(), null);
        Assertions.assertFalse(cap.getJSONArray("actions").contains("source_register"));
        JSONObject locator = JSONObject.of("locator", "https://example.org/policy#p1", "permission", "citation only");
        JSONObject source = call("source_register", locator, WEB_EDITOR);
        Assertions.assertFalse(source.containsKey("excerpt"));
        fixture.put("evidence", JSONObject.of("sourceId", source.get("sourceId")));
        JSONObject restricted = call("candidate_create", fixture, WEB_EDITOR);
        Assertions.assertEquals(0, call("candidate_list", new JSONObject(), EDITOR).getJSONArray("items").size());
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_read", command(restricted), EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_delete", command(restricted), EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> publish(restricted));
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", fixture, EDITOR));
        fixture.getJSONObject("entry").put("internalNotes", "private");
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", fixture, WEB_EDITOR));
    }

    @Test void allowsAnOutdatedDraftToBeRebasedAndRequiresItsNewRevision() {
        JSONObject outdated = call("candidate_create", fixture, EDITOR);
        fixture.getJSONObject("entry").put("sourceRegion", "江苏省/南京市");
        publish(call("candidate_create", fixture, EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> publish(outdated));
        JSONObject rebase = command(outdated);
        fixture.getJSONObject("entry").remove("sourceRegion");
        fixture.getJSONObject("entry").put("version", "1.1.0");
        rebase.put("entry", fixture.get("entry"));
        rebase.put("baseRef", REF);
        JSONObject changed = call("candidate_update", rebase, EDITOR);
        Assertions.assertEquals("draft", changed.get("status"));
        Assertions.assertThrows(ObjectException.class, () -> publish(outdated));
        JSONObject preview = call("merge_preview", command(changed), EDITOR);
        Assertions.assertTrue(preview.getJSONArray("changes").toList(JSONObject.class).stream()
                .anyMatch(change -> "version".equals(change.getString("field"))));
        JSONObject removedRegion = preview.getJSONArray("changes").toList(JSONObject.class).stream()
                .filter(change -> "sourceRegion".equals(change.getString("field"))).findFirst().orElseThrow();
        Assertions.assertEquals("江苏省/南京市", removedRegion.getString("before"));
        Assertions.assertNull(removedRegion.get("after"));
        Assertions.assertEquals("approval.amount-boundary@1.1.0", publish(changed).get("ref"));
        Assertions.assertEquals("approval.amount-boundary@1.1.0", publicRead("read", JSONObject.of("entryId", ID)).getString("ref"));
    }

    @Test void serializesConcurrentWritesAtTheExpectedRevision() throws Exception {
        JSONObject draft = call("candidate_create", fixture, EDITOR);
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            Callable<Boolean> change = () -> {
                try { call("candidate_update", command(draft), EDITOR); return true; } catch (ObjectException rejected) { return false; }
            };
            List<Future<Boolean>> result = threads.invokeAll(List.of(change, change));
            Assertions.assertNotEquals(result.get(0).get(), result.get(1).get());
        } finally { threads.shutdownNow(); }
    }

    private JSONObject classify(JSONObject base, Object customerContext) {
        return JSONObject.of("ref", base.get("ref"), "expectedHash", base.get("contentHash"),
                "tags", SpecialtyContent.copy(base.getJSONObject("entry").getJSONObject("tags")),
                "customerContext", customerContext, "operationId", UUID.randomUUID().toString());
    }

    @Test void publishesMetadataOnlyFromTheLatestVersionAndPreservesPrivateEvidence() {
        fixture.getJSONObject("evidence").put("allowExternalAgent", false);
        JSONObject original = call("candidate_create", fixture, WEB_MAINTAINER);
        call("release_publish", publication(original), WEB_MAINTAINER);
        JSONObject baseline = publicRead("read", JSONObject.of("entryId", ID));
        JSONObject customer = JSONObject.of("organizationType", "enterprise", "ownership", "state-owned");
        JSONObject input = classify(baseline, customer);
        input.getJSONObject("tags").getJSONArray("business").add("asset-audit");
        input.put("tagDefinitions", JSONArray.of(JSONObject.of("dimension", "business", "tagId", "asset-audit",
                "label", "资产核查", "aliases", new JSONArray())));

        for (SpecialtyActor actor : List.of(WEB_EDITOR,
                new SpecialtyActor("reader", List.of(), "web"),
                new SpecialtyActor("publisher", List.of("publisher"), "web"),
                new SpecialtyActor("maintainer", List.of("editor", "publisher"), "mcp"))) {
            Assertions.assertFalse(call("capabilities", new JSONObject(), actor).getJSONArray("actions").contains("entry_metadata_publish"));
            Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", input, actor));
        }
        Assertions.assertTrue(call("capabilities", new JSONObject(), WEB_MAINTAINER).getJSONArray("actions").contains("entry_metadata_publish"));
        JSONObject wrongHash = SpecialtyContent.copy(input);
        wrongHash.put("expectedHash", "f".repeat(64));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", wrongHash, WEB_MAINTAINER));

        JSONObject receipt = call("entry_metadata_publish", input, WEB_MAINTAINER);
        Assertions.assertEquals("approval.amount-boundary@1.0.1", receipt.get("ref"));
        Assertions.assertNotNull(receipt.get("commit"));
        Assertions.assertNotNull(receipt.get("releaseId"));
        reopen();
        Assertions.assertEquals(receipt, call("entry_metadata_publish", input, WEB_MAINTAINER));
        Assertions.assertEquals(receipt, call("operation_read", JSONObject.of("operationId", input.get("operationId")), WEB_MAINTAINER).get("result"));
        Assertions.assertEquals(2, confirmed());
        Assertions.assertThrows(ObjectException.class, () -> publicRead("read", JSONObject.of("ref", REF)));
        Assertions.assertFalse(call("candidate_read", command(original), WEB_MAINTAINER).getBooleanValue("isCurrent"));
        JSONObject latest = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals(customer, latest.getJSONObject("entry").get("customerContext"));
        Assertions.assertEquals(baseline.getJSONArray("sources"), latest.getJSONArray("sources"));
        JSONObject latestCore = SpecialtyContent.copy(latest.getJSONObject("entry"));
        latestCore.remove("customerContext");
        latestCore.put("version", "1.0.0");
        latestCore.put("tags", baseline.getJSONObject("entry").get("tags"));
        Assertions.assertEquals(baseline.getJSONObject("entry"), latestCore);
        Assertions.assertFalse(latest.toJSONString().contains("private-material"));
        JSONObject successor = call("candidate_list", new JSONObject(), WEB_MAINTAINER).getJSONArray("items").toList(JSONObject.class)
                .stream().filter(item -> "1.0.1".equals(item.getJSONObject("entry").getString("version"))).findFirst().orElseThrow();
        Assertions.assertNotNull(successor.get("updatedAt"));
        Assertions.assertFalse(successor.containsKey("evidence"));
        JSONObject privateDetail = call("candidate_read", JSONObject.of("candidateId", successor.get("candidateId")), WEB_MAINTAINER);
        Assertions.assertEquals(original.getJSONObject("evidence"), privateDetail.getJSONObject("evidence"));
        Assertions.assertEquals(0, call("candidate_list", new JSONObject(), EDITOR).getJSONArray("items").size());
        Assertions.assertEquals(1, publicRead("search", JSONObject.of("business", "资产核查", "customerOwnership", "state-owned"))
                .getIntValue("total"));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", classify(baseline, customer), WEB_MAINTAINER));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", classify(latest, customer), WEB_MAINTAINER));

        JSONObject cleared = call("entry_metadata_publish", classify(latest, null), WEB_MAINTAINER);
        Assertions.assertEquals("approval.amount-boundary@1.0.2", cleared.get("ref"));
        Assertions.assertFalse(publicRead("read", JSONObject.of("entryId", ID))
                .getJSONObject("entry").containsKey("customerContext"));
    }

    @Test void metadataPublicationReusesVocabularyAndRejectsSharedLabelOverwrites() {
        fixture.put("tagDefinitions", JSONArray.of(JSONObject.of("dimension", "industry", "tagId", "office",
                "label", "办公", "aliases", JSONArray.of("机关办公"))));
        publish(call("candidate_create", fixture, EDITOR));
        JSONObject base = publicRead("read", JSONObject.of("entryId", ID));
        JSONObject customer = JSONObject.of("organizationType", "government");
        JSONObject wouldRename = classify(base, customer);
        wouldRename.put("tagDefinitions", JSONArray.of(JSONObject.of("dimension", "industry", "tagId", "office",
                "label", "新名称", "aliases", new JSONArray())));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", wouldRename, WEB_MAINTAINER));
        JSONObject unknown = classify(base, customer);
        unknown.getJSONObject("tags").getJSONArray("industry").add("unknown");
        Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", unknown, WEB_MAINTAINER));
        JSONObject alias = classify(base, customer);
        alias.getJSONObject("tags").put("industry", JSONArray.of("government", "another-id"));
        alias.put("tagDefinitions", JSONArray.of(JSONObject.of("dimension", "industry", "tagId", "another-id",
                "label", "机关办公", "aliases", new JSONArray())));
        JSONObject receipt = call("entry_metadata_publish", alias, WEB_MAINTAINER);
        JSONObject detail = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals(base.getJSONObject("entry").getJSONObject("tags"), detail.getJSONObject("entry").getJSONObject("tags"));
        Assertions.assertEquals(base.getJSONArray("tagDefinitions"), detail.getJSONArray("tagDefinitions"));
    }

    @Test void resumesInterruptedMetadataPublicationWithItsOriginalOperation() {
        publish(call("candidate_create", fixture, EDITOR));
        JSONObject old = publicRead("read", JSONObject.of("entryId", ID));
        JSONObject input = classify(old, JSONObject.of("organizationType", "government"));
        manager = services.unavailableRemote();
        Assertions.assertThrows(ObjectException.class, () -> call("entry_metadata_publish", input, WEB_MAINTAINER));
        Assertions.assertEquals(1, Integer.parseInt(services.dao().one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE")));
        Assertions.assertEquals(1, confirmed());
        Assertions.assertEquals("pending", call("operation_read", JSONObject.of("operationId", input.get("operationId")), WEB_MAINTAINER).get("status"));

        reopen();
        JSONObject receipt = call("entry_metadata_publish", input, WEB_MAINTAINER);
        Assertions.assertEquals("approval.amount-boundary@1.0.1", receipt.get("ref"));
        Assertions.assertEquals(receipt, call("entry_metadata_publish", input, WEB_MAINTAINER));
        Assertions.assertEquals(2, Integer.parseInt(services.dao().one("SELECT COUNT(*) FROM F_SPECIALTY_CANDIDATE")));
        Assertions.assertEquals(2, confirmed());
    }

    @ParameterizedTest
    @CsvSource({"1.3.999999999,1.4.0", "1.999999999.999999999,2.0.0"})
    void metadataPublicationCarriesAtTheVersionComponentBound(String prior, String next) {
        fixture.getJSONObject("entry").put("version", prior);
        JSONObject initial = publish(call("candidate_create", fixture, EDITOR));
        JSONObject base = publicRead("read", JSONObject.of("entryId", ID));
        JSONObject receipt = call("entry_metadata_publish", classify(base, JSONObject.of("organizationType", "government")), WEB_MAINTAINER);
        Assertions.assertEquals("approval.amount-boundary@" + next, receipt.get("ref"));
    }

    @Test void interruptedGitWriteKeepsPriorCatalogAndRecoversExactlyOneRelease() throws Exception {
        manager = services.unavailableRemote();
        JSONObject draft = call("candidate_create", fixture, EDITOR);
        JSONObject command = publication(draft);
        command.put("operationId", UUID.randomUUID().toString());

        Assertions.assertThrows(ObjectException.class, () -> call("release_publish", command, PUBLISHER));
        Assertions.assertEquals(0, publicRead("search", new JSONObject()).getIntValue("total"));
        Assertions.assertEquals("pending", manager.execute("operation_read", command, PUBLISHER).get("status"));
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("operation_read", command, EDITOR));

        var dao = services.dao();
        String release = dao.control("catalog", false).getString("activeReleaseId");
        String target = dao.one("SELECT COMMIT_OID FROM F_SPECIALTY_RELEASE WHERE RELEASE_ID=?", release);
        Assertions.assertNotNull(target);
        Assertions.assertThrows(ObjectException.class, () -> dao.pinPreparedCommit(release, "0".repeat(40)));
        try (Git remote = Git.open(temp.resolve("remote.git").toFile())) {
            Assertions.assertNull(remote.getRepository().resolve("refs/heads/main"));
        }
        reopen();
        JSONObject receipt = call("release_publish", command, PUBLISHER);
        Assertions.assertEquals(target, receipt.get("commit"));
        Assertions.assertEquals(receipt, call("release_publish", command, PUBLISHER));
        Assertions.assertEquals(expectedHash, publicRead("read", JSONObject.of("entryId", ID)).get("contentHash"));
        Assertions.assertEquals(1, confirmed());
        command.put("expectedRevision", draft.getLongValue("revision") - 1);
        Assertions.assertThrows(ObjectException.class, () -> call("release_publish", command, PUBLISHER));
    }

    @Test void readsPublishedMatchBeforeDecidingWhetherToMerge() {
        JSONObject draft = call("candidate_create", fixture, EDITOR);
        publish(draft);
        JSONObject hits = publicRead("search", JSONObject.of("query", ID));
        Assertions.assertEquals(1, hits.getIntValue("total"));
        Assertions.assertEquals(confirmed(), hits.getLongValue("watermark"));
        Assertions.assertEquals(hits.get("watermark"), hits.get("confirmedSeq"));
        JSONObject hit = hits.getJSONArray("items").getJSONObject(0);
        Assertions.assertTrue(hit.getJSONArray("matchReasons").contains("entryId"));
        JSONObject detail = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals(fixture.getJSONObject("entry").get("sourceRefs"), detail.getJSONObject("entry").get("sourceRefs"));
        Assertions.assertThrows(ObjectException.class, () -> publish(call("candidate_create", fixture, EDITOR)));
        Assertions.assertEquals(1, confirmed());
    }

    @Test void scopesSearchAndProposalAnchorsToThePublishedRecord() {
        JSONObject entry = fixture.getJSONObject("entry");
        JSONObject applicability = entry.getJSONObject("applicability");
        applicability.put("validity", JSONObject.of("mode", "period", "from", "2026-01-01", "until", "2027-01-01"));
        entry.put("sourceRegion", "江苏省 / 南京市");
        JSONObject tag = JSONObject.of("dimension", "industry", "tagId", "office", "label", "办公", "aliases", JSONArray.of("机关办公"));
        fixture.put("tagDefinitions", JSONArray.of(tag));
        JSONObject source = entry.getJSONArray("sourceRefs").getJSONObject(0);
        JSONObject suggestion = JSONObject.of("field", "/details/cases/0/given", "sourceRef", source.get("ref"), "anchor", source.get("anchor"),
                "change", "Clarify the boundary", "reason", "Keep the example linked to its evidence");
        fixture.put("suggestions", JSONArray.of(suggestion));
        JSONObject draft = call("candidate_create", fixture, EDITOR);
        Assertions.assertEquals(suggestion, draft.getJSONArray("suggestions").getJSONObject(0));
        suggestion.put("anchor", "bogus");
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", fixture, EDITOR));
        publish(draft);
        JSONObject query = JSONObject.of("sourceRegion", "江苏省/南京市", "date", "2026-01-01", "industry", JSONArray.of("机关办公", "unknown"), "business", "graded-approval");
        Assertions.assertEquals(1, publicRead("search", query).getIntValue("total"));
        query.put("date", "2027-01-01");
        Assertions.assertEquals(0, publicRead("search", query).getIntValue("total"));
        query.put("date", "2026-02-01");
        query.put("sourceRegion", "江苏省");
        Assertions.assertEquals(1, publicRead("search", query).getIntValue("total"));
        query.put("sourceRegion", "江苏省/苏州市");
        Assertions.assertEquals(0, publicRead("search", query).getIntValue("total"));
        Assertions.assertTrue(publicRead("facets", new JSONObject()).getJSONArray("industry").stream()
                .map(o -> (JSONObject)o).anyMatch(item -> "办公".equals(item.get("label")) && item.getIntValue("count") == 1));
    }

    @Test void searchesByOverlapWithTheInclusiveBusinessDateRange() {
        fixture.getJSONObject("entry").getJSONObject("applicability").put("validity",
                JSONObject.of("mode", "period", "from", "2026-01-01", "until", "2027-01-01"));
        publish(call("candidate_create", fixture, EDITOR));
        services.catchUp();
        for (JSONObject matching : List.of(JSONObject.of("dateFrom", "2025-01-01", "dateTo", "2028-01-01"),
                JSONObject.of("dateTo", "2026-01-01"), JSONObject.of("dateFrom", "2026-12-31", "dateTo", "2026-12-31"))) {
            Assertions.assertEquals(1, manager.execute("search", matching, null).getIntValue("total"));
        }
        for (JSONObject outside : List.of(JSONObject.of("dateFrom", "2027-01-01"), JSONObject.of("dateTo", "2025-12-31"))) {
            Assertions.assertEquals(0, manager.execute("search", outside, null).getIntValue("total"));
        }
        for (JSONObject invalid : List.of(JSONObject.of("dateFrom", "2026-02-30"),
                JSONObject.of("dateFrom", "2026-02-02", "dateTo", "2026-02-01"),
                JSONObject.of("date", "2026-01-01", "dateTo", "2026-01-01"))) {
            Assertions.assertThrows(ObjectException.class, () -> manager.execute("search", invalid, null));
        }
    }

    @Test void publishesSourceRegionInOneReleaseAndRejectsStaleBatches() {
        JSONObject first = publish(call("candidate_create", fixture, EDITOR));
        fixture.getJSONObject("entry").put("entryId", "approval.other");
        JSONObject second = publish(call("candidate_create", fixture, EDITOR));
        JSONObject item = JSONObject.of("ref", second.get("ref"), "expectedHash", "stale");
        JSONObject command = JSONObject.of("operationId", UUID.randomUUID().toString(), "sourceRegion", "江苏省/南京市",
                "entries", JSONArray.of(JSONObject.of("ref", first.get("ref"), "expectedHash", first.get("contentHash")), item));

        Assertions.assertThrows(ObjectException.class, () -> call("entry_source_region_publish", command, EDITOR));
        Assertions.assertThrows(ObjectException.class, () -> call("entry_source_region_publish", command, WEB_MAINTAINER));
        Assertions.assertEquals(2, confirmed());
        Assertions.assertNull(services.dao().control("catalog", false).get("activeReleaseId"));

        item.put("expectedHash", second.get("contentHash"));
        JSONObject receipt = call("entry_source_region_publish", command, WEB_MAINTAINER);
        Assertions.assertEquals(2, receipt.getJSONArray("entries").size());
        reopen();
        Assertions.assertEquals(receipt, call("entry_source_region_publish", command, WEB_MAINTAINER));
        Assertions.assertEquals(3, confirmed());
        Assertions.assertEquals("2", services.dao().one("SELECT ITEM_COUNT FROM F_SPECIALTY_RELEASE WHERE RELEASE_SEQ=3"));
        List<JSONObject> versions = call("candidate_list", JSONObject.of("status", "published"), WEB_MAINTAINER)
                .getJSONArray("items").toList(JSONObject.class).stream()
                .filter(row -> "1.0.1".equals(row.getJSONObject("entry").getString("version"))).toList();
        Assertions.assertEquals(2, versions.size());
        long completedAt = finishedAt(command.getString("operationId"));
        for (JSONObject row : versions) Assertions.assertEquals(completedAt, row.getLongValue("updatedAt"));
        JSONObject current = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals("江苏省/南京市",current.getJSONObject("entry").getString("sourceRegion"));
        Assertions.assertEquals(2, publicRead("search", JSONObject.of("sourceRegion", "江苏省")).getIntValue("total"));
        Assertions.assertEquals(2, publicRead("search", JSONObject.of("sourceRegion", "江苏省/南京市")).getIntValue("total"));
        for (Object facet : publicRead("facets", new JSONObject()).getJSONArray("sourceRegion")) {
            Assertions.assertEquals(2, ((JSONObject) facet).getIntValue("count"));
        }
    }

    @Test void classifiesPublishedVersionsWithoutChangingOlderEntries() {
        publish(call("candidate_create", fixture, EDITOR));
        JSONObject emptyFacets = publicRead("facets", new JSONObject());
        Assertions.assertTrue(emptyFacets.getJSONArray("customerType").isEmpty());
        Assertions.assertTrue(emptyFacets.getJSONArray("customerOwnership").isEmpty());
        Assertions.assertTrue(emptyFacets.getJSONArray("customerSize").isEmpty());
        Assertions.assertEquals(0, publicRead("search", JSONObject.of("customerType", "enterprise"))
                .getIntValue("total"));

        JSONObject context = JSONObject.of("organizationType", "enterprise", "ownership", "state-owned", "size", "sme");
        String currentRef = "approval.amount-boundary@1.0.1";
        fixture.getJSONObject("entry").put("version", "1.0.1");
        fixture.getJSONObject("entry").put("customerContext", context);
        fixture.put("baseRef", REF);
        JSONObject receipt = publish(call("candidate_create", fixture, EDITOR));
        Assertions.assertEquals(currentRef, receipt.getString("ref"));
        reopen();

        JSONObject current = publicRead("read", JSONObject.of("entryId", ID));
        Assertions.assertEquals(receipt.get("contentHash"), current.get("contentHash"));
        Assertions.assertFalse(current.containsKey("versions"));
        Assertions.assertEquals(context, current.getJSONObject("entry").getJSONObject("customerContext"));
        JSONObject combined = JSONObject.of("industry", "office", "business", "graded-approval", "customerType", "enterprise",
                "customerOwnership", "state-owned", "customerSize", "sme");
        JSONObject results = publicRead("search", combined);
        Assertions.assertEquals(1, results.getIntValue("total"));
        Assertions.assertEquals(currentRef, results.getJSONArray("items").getJSONObject(0).getString("ref"));
        combined.put("customerSize", "large");
        Assertions.assertEquals(0, publicRead("search", combined).getIntValue("total"));
        Assertions.assertThrows(ObjectException.class, () -> publicRead("search", JSONObject.of("history", true)));

        JSONObject facets = publicRead("facets", new JSONObject());
        Assertions.assertEquals(JSONArray.of(JSONObject.of("value", "enterprise", "label", "企业", "count", 1L)), facets.getJSONArray("customerType"));
        Assertions.assertEquals(JSONArray.of(JSONObject.of("value", "state-owned", "label", "国有", "count", 1L)), facets.getJSONArray("customerOwnership"));
        Assertions.assertEquals(JSONArray.of(JSONObject.of("value", "sme", "label", "中小企业", "count", 1L)), facets.getJSONArray("customerSize"));
    }

    @Test void rejectsUnknownCustomerCodesAndEnterpriseFieldsOnOtherOrganizations() {
        JSONObject entry = fixture.getJSONObject("entry");
        for (Object invalid : List.of("enterprise", new JSONObject(), JSONObject.of("organizationType", "unknown"),
                JSONObject.of("organizationType", "government", "ownership", "state-owned"),
                JSONObject.of("organizationType", "public-institution", "size", "sme"),
                JSONObject.of("organizationType", "enterprise", "ownership", "unknown"),
                JSONObject.of("organizationType", "enterprise", "size", "unknown"),
                JSONObject.of("organizationType", "enterprise", "customerName", "private"))) {
            entry.put("customerContext", invalid);
            Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", fixture, EDITOR));
        }
        entry.put("customerContext", null);
        Assertions.assertThrows(ObjectException.class, () -> call("candidate_create", fixture, EDITOR));
        for (JSONObject invalid : List.of(JSONObject.of("customerType", "government-agency"),
                JSONObject.of("customerOwnership", "unknown"), JSONObject.of("customerSize", JSONArray.of("sme")))) {
            Assertions.assertThrows(ObjectException.class, () -> publicRead("search", invalid));
        }
        JSONObject context = JSONObject.of("organizationType", "public-institution");
        entry.put("customerContext", context);
        publish(call("candidate_create", fixture, EDITOR));
        Assertions.assertEquals(1, publicRead("search", JSONObject.of("customerType", "public-institution"))
                .getIntValue("total"));
        Assertions.assertEquals(0, publicRead("search", JSONObject.of("customerOwnership", "state-owned"))
                .getIntValue("total"));
    }
}

/** The role and channel boundary remains covered when an integration fixture is unavailable. */
class SpecialtyPermissionBoundaryTest {
    @Test void protectedActionsAreRejectedBeforeStorageAccess() {
        var relational = Mockito.mock(SpecialtyRelationalManager.class);
        var manager = new SpecialtyManagerImpl(relational);
        var web = new SpecialtyActor("maintainer", List.of("editor", "publisher"), "web");
        var mcp = new SpecialtyActor("agent", List.of("editor", "publisher"), "mcp");
        Assertions.assertTrue(manager.execute("capabilities", new JSONObject(), web).getJSONArray("actions")
                .containsAll(List.of("release_withdraw", "entry_metadata_publish", "candidate_create")));
        for (String action : List.of("entry_metadata_publish", "release_withdraw")) {
            Assertions.assertThrows(ObjectException.class, () -> manager.execute(action, new JSONObject(), mcp));
        }
        Assertions.assertThrows(ObjectException.class, () -> manager.execute("candidate_list", new JSONObject(), null));
        Mockito.verifyNoInteractions(relational);
    }
}
