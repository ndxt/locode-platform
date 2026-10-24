package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDocumentStore;
import net.locode.platform.ontology.service.OntologyDocumentWriteGuard;
import net.locode.platform.ontology.service.OntologyDraftStore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

/** Backup copies must obey the real native singleton guard, even after an earlier read-only check. */
class OntologyBackupRestoreH2Test {
    private static final String ORIGINAL_ID = "11111111111111111111111111111111";
    private static final String COPY_ID = "22222222222222222222222222222222";

    @Test
    void creationFromBodyScopeKeepsTheImmediateReceiptManifestAndNativeModuleConsistent() {
        Fixture fixture = new Fixture();
        WorkspaceSyncCommitCommand command = fixture.command(COPY_ID, definition(""));
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        operation.getDraft().remove("moduleId");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject receipt = fixture.environment.workspace.commit("app", command, fixture.environment.user);
            Assertions.assertEquals("module", fixture.module(COPY_ID));
            Assertions.assertEquals("module", JSONObject.parseObject(fixture.body(COPY_ID))
                    .getJSONObject("scope").getString("moduleId"));
            Assertions.assertEquals("module", receipt.getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
            Assertions.assertEquals("module", receipt.getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
            String persistedWorkspace = fixture.environment.jdbc.queryForObject(
                    "select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_TYPE='workspace'", String.class);
            Assertions.assertEquals("module", JSONObject.parseObject(persistedWorkspace).getJSONObject("fileTree")
                    .getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
            Assertions.assertEquals("module", fixture.environment.workspace.getSnapshot("app").getJSONObject("fileTree")
                    .getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
            Assertions.assertEquals("module", fixture.environment.workspace.getChanges("app", "0").getJSONArray("changes")
                    .getJSONObject(0).getJSONArray("nodes").getJSONObject(0).getString("remoteModuleId"));
            Assertions.assertFalse(operation.getDraft().containsKey("moduleId"));
            Assertions.assertFalse(operation.getNode().containsKey("remoteModuleId"));

            JSONObject replay = fixture.environment.workspace.commit("app", command, fixture.environment.user);
            Assertions.assertTrue(replay.getBooleanValue("idempotentReplay"));
            Assertions.assertEquals(receipt.getString("revision"), replay.getString("revision"));
            Assertions.assertEquals("module", replay.getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
            Assertions.assertEquals("module", fixture.environment.workspace.getOperationReceipt("app", command.getOperationId())
                    .getJSONObject("result").getJSONArray("artifacts").getJSONObject(0).getString("moduleId"));
            fixture.environment.assertCounters(4, 7);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "sales"})
    void occupiedModuleAndGroupRejectTheNewIdentityWithoutChangingTheOriginalOrWorkspace(String group) {
        Fixture fixture = new Fixture();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject selectedBackup = definition(group);
            fixture.commit(ORIGINAL_ID, selectedBackup);
            String original = fixture.body(ORIGINAL_ID);
            JSONObject before = fixture.environment.workspace.getSnapshot("app");
            String backupBefore = selectedBackup.toJSONString();

            ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                    () -> fixture.commit(COPY_ID, selectedBackup));
            Assertions.assertTrue(rejected.getMessage().contains("该作用域已有模型"));

            Assertions.assertEquals(original, fixture.body(ORIGINAL_ID));
            Assertions.assertEquals(0, fixture.count(COPY_ID));
            Assertions.assertEquals(before, fixture.environment.workspace.getSnapshot("app"));
            Assertions.assertEquals(backupBefore, selectedBackup.toJSONString());
            fixture.environment.assertCounters(4, 7);
        }
    }

    @ParameterizedTest
    @CsvSource(value = {"''|false", "sales|false", "''|true", "sales|true"}, delimiter = '|')
    void anUnoccupiedOrDeletedGroupCanRestoreAnIndependentDraft(String group, boolean deletedOriginal) {
        Fixture fixture = new Fixture();
        JSONObject selectedBackup = definition(group);
        if (deletedOriginal) fixture.seed(ORIGINAL_ID, selectedBackup, true);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            fixture.commit(COPY_ID, selectedBackup);

            JSONObject saved = JSONObject.parseObject(fixture.body(COPY_ID));
            Assertions.assertEquals(group, saved.getString("x-ontology-group"));
            Assertions.assertEquals("module", fixture.module(COPY_ID));
            Assertions.assertEquals(1, saved.getJSONObject("version").getLongValue("number"));
            Assertions.assertEquals("draft", saved.getJSONObject("version").getString("state"));
            Assertions.assertFalse(saved.containsKey("x-design-review"));
            Assertions.assertEquals(selectedBackup.getJSONArray("actions"), saved.getJSONArray("actions"));
            if (deletedOriginal) {
                Assertions.assertEquals(selectedBackup, JSONObject.parseObject(fixture.body(ORIGINAL_ID)));
                Assertions.assertEquals("T", fixture.environment.jdbc.queryForObject(
                        "select IS_DELETED from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, ORIGINAL_ID));
            }
            JSONObject node = fixture.environment.workspace.getSnapshot("app")
                    .getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(0);
            Assertions.assertEquals(COPY_ID, node.getString("remoteId"));
            Assertions.assertEquals("module", node.getString("remoteModuleId"));
            fixture.environment.assertCounters(4, 7);
        }
    }

    @Test
    void aScopeLessGroupUsesItsVerifiedNativeModuleWithoutInventingScope() {
        Fixture fixture = new Fixture();
        JSONObject selectedBackup = definition("sales");
        selectedBackup.remove("scope");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            fixture.commit(COPY_ID, selectedBackup);
            JSONObject saved = JSONObject.parseObject(fixture.body(COPY_ID));
            Assertions.assertFalse(saved.containsKey("scope"));
            Assertions.assertEquals("sales", saved.getString("x-ontology-group"));
            Assertions.assertEquals("module", fixture.module(COPY_ID));
        }
    }

    @Test
    void anExistingRootDoesNotBlockAnIndependentGroupInTheSameModule() {
        Fixture fixture = new Fixture();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            fixture.commit(ORIGINAL_ID, definition(""));
            String original = fixture.body(ORIGINAL_ID);
            fixture.commit(COPY_ID, definition("sales"));
            Assertions.assertEquals(original, fixture.body(ORIGINAL_ID));
            Assertions.assertEquals("sales", JSONObject.parseObject(fixture.body(COPY_ID)).getString("x-ontology-group"));
            fixture.environment.assertCounters(5, 7);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "sales"})
    void aZeroRevisionIsStillAnOccupiedNativeGroup(String group) {
        Fixture fixture = new Fixture();
        JSONObject original = definition(group);
        original.put("version", JSONObject.of("number", 0));
        fixture.seed(ORIGINAL_ID, original, false);
        JSONObject presence = fixture.drafts.getRevisions("app", "module");
        Assertions.assertTrue(presence.containsKey(group));
        Assertions.assertEquals(0, presence.getLongValue(group));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                    () -> fixture.commit(COPY_ID, definition(group)));
            Assertions.assertTrue(rejected.getMessage().contains("该作用域已有模型"));
            Assertions.assertEquals(original, JSONObject.parseObject(fixture.body(ORIGINAL_ID)));
            Assertions.assertEquals(0, fixture.count(COPY_ID));
            fixture.environment.assertCounters(3, 7);
        }
    }

    @Test
    void aModelCreatedAfterThePresenceCheckStillWinsWithoutBeingOverwritten() {
        Fixture fixture = new Fixture();
        Assertions.assertFalse(fixture.drafts.getRevisions("app", "module").containsKey(""));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            fixture.commit(ORIGINAL_ID, definition(""));
            String original = fixture.body(ORIGINAL_ID);
            ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                    () -> fixture.commit(COPY_ID, definition("")));
            Assertions.assertTrue(rejected.getMessage().contains("该作用域已有模型"));
            Assertions.assertEquals(original, fixture.body(ORIGINAL_ID));
            Assertions.assertEquals(0, fixture.count(COPY_ID));
            fixture.environment.assertCounters(4, 7);
        }
    }

    @Test
    void restoreCopiesCannotBypassPermissionsScopeOrProjectGeneration() {
        Fixture fixture = new Fixture();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"))
                    .thenThrow(OntologyAccess.denied());
            Assertions.assertThrows(ObjectException.class, () -> fixture.commit(COPY_ID, definition("")));
            security.reset();
            JSONObject forged = definition("");
            forged.getJSONObject("scope").put("moduleId", "other-module");
            Assertions.assertThrows(ObjectException.class, () -> fixture.commit(COPY_ID, forged));
            WorkspaceSyncCommitCommand stale = fixture.command(COPY_ID, definition(""));
            stale.setExpectedGeneration("6");
            Assertions.assertThrows(ObjectException.class,
                    () -> fixture.environment.workspace.commit("app", stale, fixture.environment.user));
            Assertions.assertEquals(0, fixture.count(COPY_ID));
            fixture.environment.assertCounters(3, 7);
            Assertions.assertEquals("0", fixture.environment.workspace.getSnapshot("app").getString("revision"));
        }
    }

    @Test
    void aStaleFileRevisionCannotReplaceTheExistingNativeModel() {
        Fixture fixture = new Fixture();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            fixture.commit(ORIGINAL_ID, definition(""));
            String original = fixture.body(ORIGINAL_ID);
            WorkspaceSyncCommitCommand stale = fixture.command(ORIGINAL_ID, definition(""));
            stale.setOperationId("stale-update");
            stale.setTransactionId("stale-update");
            stale.getOperations().get(0).setExpectedContentRevision("0");
            Assertions.assertThrows(ObjectException.class,
                    () -> fixture.environment.workspace.commit("app", stale, fixture.environment.user));
            Assertions.assertEquals(original, fixture.body(ORIGINAL_ID));
            fixture.environment.assertCounters(4, 7);
            Assertions.assertEquals("1", fixture.environment.workspace.getSnapshot("app").getString("revision"));
        }
    }

    private static JSONObject definition(String group) {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"design",
                 "scope":{"topUnit":"tenant","applicationId":"app","moduleId":"module"},
                 "version":{"number":42,"state":"published"},
                 "actions":[{"id":"submit","implementation":{"kind":"gateway-node",
                   "gatewayFileId":"original-api","nodeId":"node","extra":"keep"}}],
                 "x-design-review":{"status":"approved","approvedBy":"old-reviewer"}}
                """).fluentPut("x-ontology-group", group);
    }

    private static final class Fixture {
        final ProjectWriteGateManagerH2Test.Environment environment = new ProjectWriteGateManagerH2Test.Environment();
        final OntologyDraftStore drafts = new OntologyDraftStore();

        Fixture() {
            environment.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
            environment.jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar primary key, APPLICATION_ID varchar)");
            environment.jdbc.update("insert into F_MODULE_INFO values ('module','app')");
            WorkspaceSyncManagerImpl workspace = AopTestUtils.getUltimateTargetObject(environment.workspace);
            ApplicationDocumentManagerImpl manager = AopTestUtils.getUltimateTargetObject(
                    ReflectionTestUtils.getField(workspace, "applicationDocumentManager"));
            ApplicationDocumentDao dao = (ApplicationDocumentDao) ReflectionTestUtils.getField(manager, "applicationDocumentDao");
            OntologyDocumentStore store = new OntologyDocumentStore();
            ReflectionTestUtils.setField(store, "documents", dao);
            ReflectionTestUtils.setField(drafts, "documentManager", store);
            OntologyAccess access = Mockito.spy(new OntologyAccess());
            Mockito.doReturn("author").when(access).currentUser();
            ApplicationManager applications = Mockito.mock(ApplicationManager.class);
            Mockito.when(applications.getApplicationInfoById("app"))
                    .thenAnswer(call -> environment.applications.getObjectById("app"));
            ModuleInfo module = new ModuleInfo();
            module.setModuleId("module");
            module.setApplicationId("app");
            ModuleManager modules = Mockito.mock(ModuleManager.class);
            Mockito.when(modules.getModuleById("module")).thenReturn(module);
            ReflectionTestUtils.setField(access, "applicationManager", applications);
            ReflectionTestUtils.setField(access, "moduleManager", modules);
            OntologyDocumentWriteGuard guard = new OntologyDocumentWriteGuard();
            ReflectionTestUtils.setField(guard, "access", access);
            ReflectionTestUtils.setField(guard, "documents", store);
            DefaultListableBeanFactory guards = new DefaultListableBeanFactory();
            guards.registerSingleton("ontologyGuard", guard);
            ReflectionTestUtils.setField(manager, "writeGuards", guards.getBeanProvider(ApplicationDocumentWriteGuard.class));
            ReflectionTestUtils.setField(manager, "projectWriteGate", environment.gate);
            ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
            ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications);
            ReflectionTestUtils.setField(manager, "projectWriteTargetResolver", resolver);
        }

        void seed(String id, JSONObject content, boolean deleted) {
            environment.jdbc.update("insert into F_APPLICATION_DOCUMENT "
                            + "(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_NAME,DOC_CONTENT,IS_DELETED) values (?,?,?,?,?,?,?)",
                    id, "app", "module", ApplicationDocument.DOC_TYPE_ONTOLOGY, "Original model", content.toJSONString(), deleted ? "T" : "F");
        }

        void commit(String id, JSONObject content) {
            environment.workspace.commit("app", command(id, content), environment.user);
        }

        WorkspaceSyncCommitCommand command(String id, JSONObject content) {
            String name = ORIGINAL_ID.equals(id) ? "Original model" : "Recovered model";
            WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
            operation.setKind("upsert");
            operation.setNodeId(id);
            operation.setRemoteId(id);
            operation.setFileType("ontology");
            operation.setPublish(false);
            operation.setNode(JSONObject.of("id", id, "remoteId", id, "type", "file", "fileType", "ontology",
                    "docType", "ontology", "name", name, "parentId", null, "createdAt", 1, "updatedAt", 1));
            operation.setDraft(JSONObject.of("docId", id, "applicationId", "app", "moduleId", "module",
                    "docType", "ontology", "docName", name, "docContent", content.toJSONString()));
            WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
            command.setOperationId("restore-" + id);
            command.setTransactionId(command.getOperationId());
            command.setClientId("backup-restore-test");
            command.setExpectedGeneration("7");
            command.setBaseRevision(environment.workspace.getSnapshot("app").getString("revision"));
            command.setOperations(List.of(operation));
            return command;
        }

        String body(String id) {
            return environment.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, id);
        }

        String module(String id) {
            return environment.jdbc.queryForObject("select MODULE_ID from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, id);
        }

        int count(String id) {
            return environment.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_ID=?", Integer.class, id);
        }
    }
}
