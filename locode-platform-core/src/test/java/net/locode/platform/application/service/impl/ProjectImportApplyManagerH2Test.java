package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationImportMappingDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportApplyManager.ObjectAction;
import net.locode.platform.application.service.ProjectImportApplyManager.SourceIdentity;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.service.OntologyCandidateWriteGuard;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.*;

/** Actual platform DAO writes, normal workspace commits and one real transaction; no business DB or external Git is used. */
class ProjectImportApplyManagerH2Test {
    private static final String TARGET = "B".repeat(22), SOURCE = "A".repeat(22), OPERATION = "O".repeat(22);
    private static final TypedKey MODULE = TypedKey.of("module", JSONObject.of("moduleId", "source-module"));
    private static final TypedKey DIRECTORY = TypedKey.of("directory", JSONObject.of("id", "source-directory"));

    @Test
    void importedCandidateUsesRealVersionScopeWhileNormalEditingAndUnscopedImportStayBlocked() {
        Environment env = new Environment();
        String id = "0123456789abcdef0123456789abcdef", raw = "{\r\n  \"candidate\": {\"text\":\"source text\",\"nullable\":null},\r\n  \"reviewHistory\": []\r\n}";
        ApplicationDocument input = new ApplicationDocument(); input.setDocId(id); input.setApplicationId("B"); input.setModuleId("B");
        input.setDocType("ontoCandidate"); input.setDocName("technical"); input.setDocContent(raw);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException editing = Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.documentManager.saveWorkspaceDocument(input, "developer")));
            Assertions.assertTrue(editing.getMessage().contains("候选"));
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.documentManager.saveImportedDocument(input, "developer")));
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> env.documentManager.saveImportedDocument(input, "developer"))));
            Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_ID=?", Integer.class, id));
            TypedKey key = TypedKey.of("document", JSONObject.of("docId", id));
            var converted = new ProjectImportReferenceManager.ConvertedDefinition(key, key, "CURRENT", null, "DRAFT_ONLY", ApplicationDocument.class.getName(),
                    JSONObject.of("docId", id, "applicationId", "B", "moduleId", "B", "docType", "ontoCandidate", "docName", "technical", "docContent", raw).toJSONString());
            ProjectImportDraftWriter writer = (ProjectImportDraftWriter) ReflectionTestUtils.getField(env.apply, "drafts");
            env.transaction.executeWithoutResult(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                writer.write(env.applications.getObjectById("B"), converted, Decision.CREATE, null, env.user); return null;
            }));
            Assertions.assertEquals(raw, env.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, id));
            ApplicationDocument stored = env.documentManager.getDocumentById(id);
            Assertions.assertEquals("B", stored.getApplicationId()); Assertions.assertEquals("B", stored.getModuleId());
            Assertions.assertEquals("ontoCandidate", stored.getDocType()); Assertions.assertEquals("technical", stored.getDocName());
            Assertions.assertEquals("developer", stored.getCreator()); Assertions.assertNotNull(stored.getCreateTime());
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.documentManager.saveWorkspaceDocument(input, "developer")));
            env.jdbc.update("update F_APPLICATION_DOCUMENT set IS_DELETED=true where DOC_ID=?", id);
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.VERSION,
                    () -> env.documentManager.saveImportedDocument(input, "developer"))));
            Assertions.assertEquals(raw, env.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, id));
        }
    }

    @Test
    void ontologyAuxiliaryJsonIsImportedWithoutCompletenessChecksOrLosingBookkeeping() {
        Environment env = new Environment();
        String id = "auxiliary-ontology";
        String raw = "{\"version\":{\"number\":99,\"baseVersion\":98,\"state\":\"published\"},"
                + "\"x-draft-revisions\":[\"source-history\"],\"x-design-review\":{\"status\":\"pending\"},"
                + "\"policies\":[{\"role\":\"unimplemented-role\"}],\"objects\":[]}";
        TypedKey key = TypedKey.of("document", JSONObject.of("docId", id));
        var converted = new ProjectImportReferenceManager.ConvertedDefinition(key, key, "CURRENT", null, "DRAFT_ONLY", ApplicationDocument.class.getName(),
                JSONObject.of("docId", id, "applicationId", "B", "moduleId", "B", "docType", "ontology", "docName", "Requirements", "docContent", raw).toJSONString());
        ProjectImportDraftWriter writer = (ProjectImportDraftWriter) ReflectionTestUtils.getField(env.apply, "drafts");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.executeWithoutResult(status -> env.gate.execute("B", "2", env.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                writer.write(env.applications.getObjectById("B"), converted, Decision.CREATE, null, env.user); return null;
            }));
            Assertions.assertEquals(raw, env.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_ID=?", String.class, id));
            Assertions.assertEquals("B", env.documentManager.getDocumentById(id).getApplicationId());
            Assertions.assertEquals("B", env.documentManager.getDocumentById(id).getModuleId());
        }
    }

    @Test
    void appendCommitsNativeDraftNodesMappingsCountersAndJournalAndKeepsUnselectedSentinels() {
        Environment env = new Environment(); FrozenPlan plan = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject result = env.transaction.execute(status -> env.apply.apply("B", plan, env.user));
            Assertions.assertTrue(result.getBooleanValue("changed")); Assertions.assertEquals("8", result.getString("appliedRevision")); Assertions.assertEquals("3", result.getString("appliedGeneration"));
            Assertions.assertEquals(3, result.getIntValue("objects")); Assertions.assertEquals(2, result.getJSONObject("counts").getIntValue("CREATE")); Assertions.assertEquals(1, result.getJSONObject("counts").getIntValue("KEEP_TARGET"));
            Assertions.assertEquals("Imported business", env.jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID='target-module'", String.class));
            Assertions.assertEquals(2, env.mappingCount()); Assertions.assertEquals("DB_APPLIED", env.phase(OPERATION));
            JSONObject content = env.workspaceBody();
            Assertions.assertEquals("keep-outer", content.getString("sentinelExtension"));
            Assertions.assertEquals(2, content.getJSONObject("fileTree").getJSONArray("nodes").size());
            Assertions.assertEquals(env.originalTombstones, content.getJSONObject("fileTree").getJSONArray("tombstones"));
            JSONObject node = content.getJSONObject("fileTree").getJSONArray("nodes").stream().map(value -> (JSONObject) value).filter(value -> "target-directory".equals(value.getString("id"))).findFirst().orElseThrow();
            Assertions.assertEquals("Imported directory", node.getString("name")); Assertions.assertEquals("1", node.getString("nodeRevision"));
            Assertions.assertFalse(node.containsKey("archiveSources")); Assertions.assertFalse(node.containsKey("dirty")); Assertions.assertNotEquals(123L, node.getLongValue("createdAt"));
            env.assertSentinels();
        }
    }

    @Test
    void aFailureAfterDomainStaticMappingCounterAndJournalMutationRollsEverythingBack() {
        String asset = ProjectArchiveLayout.STATIC_PREFIX + "templates/report.xlsx";
        byte[] bytes = {0, (byte) 0xff, 3};
        Environment env = new Environment(Map.of(asset, bytes));
        FrozenPlan plan = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        String before = env.workspaceBody().toJSONString();
        env.jdbc.execute("create table TEST_STATIC_FILE(APPLICATION_ID varchar(32), ARCHIVE_PATH varchar(100))");
        Mockito.when(env.staticAssets.importFiles(Mockito.any(), Mockito.same(env.archive), Mockito.same(env.user))).thenAnswer(invocation -> {
            ApplicationInfo target = invocation.getArgument(0);
            env.gate.requireScope(target.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
            Assertions.assertEquals("B", target.getApplicationId());
            Assertions.assertEquals("tenant", target.getTopUnit());
            ProjectArchivePackage frozen = invocation.getArgument(1);
            Assertions.assertArrayEquals(bytes, frozen.files().get(asset));
            return env.jdbc.update("insert into TEST_STATIC_FILE values(?,?)", target.getApplicationId(), asset);
        });
        env.failAfterJournal = true;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(IllegalStateException.class, () -> env.transaction.execute(status -> env.apply.apply("B", plan, env.user)));
            Assertions.assertEquals(0, env.targetModuleCount()); Assertions.assertEquals(0, env.mappingCount()); Assertions.assertEquals("ARTIFACT_READY", env.phase(OPERATION));
            Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from TEST_STATIC_FILE", Integer.class));
            env.assertCounters(7, 2); Assertions.assertEquals(before, env.workspaceBody().toJSONString()); env.assertSentinels();
            env.failAfterJournal = false;
            JSONObject receipt = env.transaction.execute(status -> env.apply.apply("B", plan, env.user));
            Assertions.assertEquals(1, receipt.getIntValue("staticFiles"));
            Assertions.assertEquals(1, env.jdbc.queryForObject("select count(*) from TEST_STATIC_FILE", Integer.class));
            env.assertCounters(8, 3);
        }
    }

    @Test
    void explicitlySkippedInvalidRolePowerNeverWritesAPermissionAndReturnsAPartialReceipt() {
        Environment env = new Environment(); FrozenPlan base = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        env.jdbc.execute("create table F_ROLE_POWER(ROLE_CODE varchar(32),OPT_API_ID varchar(32),POWER_TYPE varchar(1))");
        env.jdbc.update("insert into F_ROLE_POWER values('keep-role','keep-api','A')");
        TypedKey grant = TypedKey.of("role", JSONObject.of("roleCode", "missing-role", "optApiId", "missing-api"));
        ApplicationInfo source = new ApplicationInfo(); source.setApplicationId("A"); source.setTopUnit("tenant"); source.setProjectIdentity(SOURCE); source.setProjectRevision(1L);
        List<SnapshotDefinition> sourceDefinitions = List.of(
                new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "A", "appName", "Source")),
                new SnapshotDefinition("module", MODULE.key(), "CURRENT", null, null, "PROJECT", JSONObject.of("moduleId", "source-module", "applicationId", "A", "moduleType", "O", "moduleName", "Imported business")),
                new SnapshotDefinition("role", grant.key(), "CURRENT", null, null, "PROJECT", JSONObject.of("roleCode", "missing-role", "optApiId", "missing-api", "powerType", "A")));
        JSONObject tree = JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "source-directory", "type", "directory", "name", "Imported directory", "createdAt", 123L, "updatedAt", 123L)));
        ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, tree, sourceDefinitions, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        List<TypedKey> selected = new ArrayList<>(base.selectedObjectKeys()); selected.add(grant);
        List<ObjectAction> actions = new ArrayList<>(base.actions()); actions.add(new ObjectAction(grant, Decision.SKIP, null, null, false, null));
        FrozenPlan plan = new FrozenPlan("S".repeat(22), TARGET, 7L, 2L, archive, selected, base.bindings(), actions, null, null, List.of());
        env.registerPlan(plan, "B");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject receipt = env.transaction.execute(status -> env.apply.apply("B", plan, env.user));
            Assertions.assertEquals("PARTIAL", receipt.getString("scope")); Assertions.assertEquals(1, receipt.getIntValue("skippedObjects"));
            Assertions.assertEquals(1, receipt.getJSONObject("counts").getIntValue("SKIP"));
            Assertions.assertEquals(1, env.jdbc.queryForObject("select count(*) from F_ROLE_POWER", Integer.class));
            Assertions.assertEquals("keep-role", env.jdbc.queryForObject("select ROLE_CODE from F_ROLE_POWER", String.class));
            Assertions.assertEquals(2, env.mappingCount()); Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='role'", Integer.class));
            env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void unchangedSecondImportReusesTheTrustedMappingWithoutIncrementingCountersOrWorkspaceRevision() {
        Environment env = new Environment(); FrozenPlan initial = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", initial, env.user)); String workspace = env.workspaceBody().toJSONString();
            FrozenPlan repeat = env.plan("R".repeat(22), Decision.REUSE, 8L, 3L);
            JSONObject result = env.transaction.execute(status -> env.apply.apply("B", repeat, env.user));
            Assertions.assertFalse(result.getBooleanValue("changed")); env.assertCounters(8, 3); Assertions.assertEquals(2, env.mappingCount());
            Assertions.assertEquals(workspace, env.workspaceBody().toJSONString()); Assertions.assertEquals("DB_APPLIED", env.phase(repeat.operationId())); env.assertSentinels();
        }
    }

    @Test
    void policyAuthorizedUpdatesStillRejectTargetChangesAfterPreflightWithoutAdvancingMappings() {
        Environment env = new Environment(); FrozenPlan initial = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", initial, env.user));
            env.jdbc.update("update F_APPLICATION_IMPORT_MAPPING set LAST_SOURCE_DIGEST=?", "b".repeat(64));
            FrozenPlan update = env.plan("R".repeat(22), Decision.UPDATE, 8L, 3L);
            env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Concurrent target edit' where MODULE_ID='target-module'");
            String workspace = env.workspaceBody().toJSONString();
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.apply.apply("B", update, env.user)));
            Assertions.assertEquals("Concurrent target edit", env.jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID='target-module'", String.class));
            Assertions.assertEquals(workspace, env.workspaceBody().toJSONString());
            Assertions.assertEquals(2, env.jdbc.queryForObject("select count(*) from F_APPLICATION_IMPORT_MAPPING where LAST_OPERATION_ID=? and LAST_SOURCE_DIGEST=?", Integer.class, OPERATION, "b".repeat(64)));
            Assertions.assertEquals("ARTIFACT_READY", env.phase(update.operationId())); env.assertCounters(8, 3); env.assertSentinels();
        }
    }

    @Test
    void aRecycledDirectoryIsRestoredAtItsMappedIdentityAndUnrelatedPreparedContentIsPreserved() {
        Environment env = new Environment(); FrozenPlan initial = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", initial, env.user));
            env.recycleDirectoryAndPrepareReplacement();
            FrozenPlan plan = env.restoreDirectoryPlan("R".repeat(22));
            JSONObject prepared = env.workspaceBody().getJSONObject("fileTree").getJSONArray("nodes").stream().map(value -> (JSONObject) value).filter(value -> "prepared-directory".equals(value.getString("id"))).findFirst().orElseThrow();
            String mappingId = env.jdbc.queryForObject("select MAPPING_ID from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='directory'", String.class);
            JSONObject result = env.transaction.execute(status -> env.apply.apply("B", plan, env.user));
            Assertions.assertTrue(result.getBooleanValue("changed")); env.assertCounters(9, 4);
            Assertions.assertEquals(prepared, env.workspaceBody().getJSONObject("fileTree").getJSONArray("nodes").stream().map(value -> (JSONObject) value).filter(value -> "prepared-directory".equals(value.getString("id"))).findFirst().orElseThrow()); Assertions.assertEquals(2, env.mappingCount());
            Assertions.assertEquals(mappingId, env.jdbc.queryForObject("select MAPPING_ID from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='directory'", String.class));
            Assertions.assertEquals("{\"id\":\"target-directory\"}", env.jdbc.queryForObject("select TARGET_KEY_JSON from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='directory'", String.class));
            Assertions.assertEquals("CREATED", env.jdbc.queryForObject("select MAPPING_MODE from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='directory'", String.class));
            Assertions.assertEquals(plan.operationId(), env.jdbc.queryForObject("select LAST_OPERATION_ID from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='directory'", String.class));
            Assertions.assertEquals("DB_APPLIED", env.phase(plan.operationId())); Assertions.assertEquals("DB_APPLIED", env.phase(OPERATION)); env.assertSentinels();
        }
    }

    @Test
    void aConcurrentRestorationInvalidatesTheFrozenRestoreBeforeAnyMappingOrContentWrite() {
        Environment env = new Environment(); FrozenPlan initial = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", initial, env.user)); env.recycleDirectoryAndPrepareReplacement();
            FrozenPlan plan = env.restoreDirectoryPlan("R".repeat(22));
            JSONObject body = env.workspaceBody(); JSONObject tree = body.getJSONObject("fileTree");
            tree.getJSONArray("tombstones").removeIf(value -> "target-directory".equals(((JSONObject) value).getString("id")));
            tree.getJSONArray("nodes").add(JSONObject.of("id", "target-directory", "type", "directory", "name", "Restored old target", "nodeRevision", "1"));
            env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'", body.toJSONString());
            String before = env.workspaceBody().toJSONString();
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.apply.apply("B", plan, env.user)));
            Assertions.assertEquals(before, env.workspaceBody().toJSONString()); env.assertCounters(8, 3);
            Assertions.assertEquals("{\"id\":\"target-directory\"}", env.jdbc.queryForObject("select TARGET_KEY_JSON from F_APPLICATION_IMPORT_MAPPING where OBJECT_KIND='directory'", String.class));
            Assertions.assertEquals("ARTIFACT_READY", env.phase(plan.operationId())); env.assertSentinels();
        }
    }

    @Test
    void staleRevisionOrModifiedFrozenFactsCannotWriteAnyDomainObject() {
        Environment env = new Environment(); FrozenPlan plan = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        env.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=8 where APPLICATION_ID='B'");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.apply.apply("B", plan, env.user)));
            Assertions.assertEquals(0, env.targetModuleCount()); Assertions.assertEquals(0, env.mappingCount()); Assertions.assertEquals("ARTIFACT_READY", env.phase(OPERATION));
            env.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=7 where APPLICATION_ID='B'");
            env.operationFacts.getJSONObject("applyPlan").put("expectedGeneration", "9");
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.apply.apply("B", plan, env.user)));
            Assertions.assertEquals(0, env.targetModuleCount()); env.assertCounters(7, 2); env.assertSentinels();
        }
    }

    @Test
    void dbAppliedIsNotAnInstructionToApplyTheArchiveAgain() {
        Environment env = new Environment(); FrozenPlan plan = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", plan, env.user));
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.apply.apply("B", plan, env.user)));
            env.assertCounters(8, 3); Assertions.assertEquals(1, env.targetModuleCount()); Assertions.assertEquals(2, env.mappingCount()); env.assertSentinels();
        }
    }

    @Test
    void unrelatedForeignOriginalIdOccupancyDoesNotReallocateOrBlockTheFrozenIndependentTarget() {
        Environment env = new Environment(); FrozenPlan base = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        List<ObjectAction> actions = base.actions().stream().map(value -> MODULE.equals(value.sourceKey())
                ? new ObjectAction(value.sourceKey(), value.decision(), value.mappingMode(), value.expectedMapping(), value.confirmedUpdate(), new SourceIdentity("source-module", false, false)) : value).toList();
        FrozenPlan plan = new FrozenPlan(base.operationId(), base.expectedProjectIdentity(), base.expectedProjectRevision(), base.expectedGeneration(), base.archive(), base.selectedObjectKeys(), base.bindings(), actions, null, null, base.preparedBindings());
        env.operationFacts = JSONObject.of("applyPlan", plan.toFacts());
        env.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('source-module','C','Concurrent foreign object','O')");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", plan, env.user));
            Assertions.assertEquals(1, env.targetModuleCount()); Assertions.assertEquals(2, env.mappingCount()); env.assertCounters(8, 3);
            Assertions.assertEquals("C", env.jdbc.queryForObject("select APPLICATION_ID from F_MODULE_INFO where MODULE_ID='source-module'", String.class));
            Assertions.assertEquals("DB_APPLIED", env.phase(OPERATION)); env.assertSentinels();
        }
    }

    @Test
    void aChangedMappedTargetRequiresExplicitSelectedUpdateAndOnlyThatObjectIsOverwritten() {
        Environment env = new Environment(); FrozenPlan initial = env.plan(OPERATION, Decision.CREATE, 7L, 2L);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.transaction.execute(status -> env.apply.apply("B", initial, env.user));
            env.jdbc.update("update F_MODULE_INFO set MODULE_NAME='Human target edit' where MODULE_ID='target-module'");
            env.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=9 where APPLICATION_ID='B'");
            FrozenPlan unconfirmed = env.plan("R".repeat(22), Decision.REUSE, 9L, 3L);
            Assertions.assertThrows(ObjectException.class, () -> env.transaction.execute(status -> env.apply.apply("B", unconfirmed, env.user)));
            Assertions.assertEquals("Human target edit", env.jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID='target-module'", String.class));
            FrozenPlan base = env.plan("C".repeat(22), Decision.REUSE, 9L, 3L);
            List<ObjectAction> actions = base.actions().stream().map(value -> MODULE.equals(value.sourceKey()) ? new ObjectAction(value.sourceKey(), Decision.UPDATE, value.mappingMode(), value.expectedMapping(), true, null) : value).toList();
            FrozenPlan confirmed = new FrozenPlan(base.operationId(), base.expectedProjectIdentity(), base.expectedProjectRevision(), base.expectedGeneration(), base.archive(), base.selectedObjectKeys(), base.bindings(), actions, null, null, base.preparedBindings());
            env.operationFacts = JSONObject.of("applyPlan", confirmed.toFacts()); String beforeWorkspace = env.workspaceBody().toJSONString();
            env.transaction.execute(status -> env.apply.apply("B", confirmed, env.user));
            Assertions.assertEquals("Imported business", env.jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID='target-module'", String.class));
            env.assertCounters(10, 4); Assertions.assertEquals(beforeWorkspace, env.workspaceBody().toJSONString()); env.assertSentinels();
        }
    }

    @Test
    void journalCountsRemainBoundedWhenTheFrozenDecisionSetContainsTenThousandObjects() {
        List<ObjectAction> actions = new ArrayList<>();
        for (int i = 0; i < 10000; i++) actions.add(new ObjectAction(TypedKey.of("page", JSONObject.of("pageId", "page-" + i)), Decision.values()[i % 5],
                i % 5 >= 3 ? null : "CREATED", i % 5 == 1 ? new ExpectedMapping("M".repeat(22), "0".repeat(64), "1".repeat(64), "O".repeat(22), TypedKey.of("page", JSONObject.of("pageId", "target-" + i)).projectMappingKey(), "CREATED") : null, i % 5 == 1, null));
        JSONObject counts = ProjectImportApplyManagerImpl.actionCounts(actions);
        for (Decision decision : Decision.values()) Assertions.assertEquals(2000, counts.getIntValue(decision.name()));
        JSONObject receipt = JSONObject.of("operationId", OPERATION, "objects", actions.size(), "counts", counts, "appliedRevision", "8", "appliedGeneration", "3");
        Assertions.assertTrue(receipt.toJSONString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 1024);
        Assertions.assertFalse(receipt.containsKey("objectKeys"));
    }

    @Test
    void firstConfirmedFormalBindingThenReuseAndLowerVersionUseRealWriterMappingsAndNativeProofs() {
        Environment env = new Environment();
        env.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE,SOURCE_ID) values('target-module','B','Existing module','O','source-module')");
        String id = OntologyIdentity.storageId("tenant", "B", "target-module", "orders");
        TypedKey source = TypedKey.of("ontology", JSONObject.of("ontologyId", "source-ontology"));
        for (int version : List.of(1, 5)) {
            OntologyDefine existing = new OntologyDefine(); existing.setOntologyId(id); existing.setVersion(version);
            existing.setApplicationId("B"); existing.setTopUnit("tenant"); existing.setModuleId("target-module"); existing.setPublishState("published");
            existing.setDefinitionJson(JSONObject.of("ontologyId", "orders", "scope", JSONObject.of("topUnit", "tenant", "applicationId", "B", "moduleId", "target-module"), "description", "target-" + version));
            env.ontologies.saveDefine(existing);
        }
        env.ontologyDependencies.saveIndexBatch(List.of(JSONObject.of("ontologyId", id, "version", 5, "fromType", "object", "fromId", "order", "toType", "object", "toId", "old-target", "dependencyKind", "reference").toJavaObject(OntologyDependency.class)));
        env.seedOntologyDrafts();
        String workspace = env.workspaceBody().toJSONString();
        String previousDraft = env.documentDao.getDocumentById("target-ontology-root").getDocContent();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            FrozenPlan first = env.formalPlan("F".repeat(22), 3, Decision.UPDATE);
            ObjectAction initialAction = first.actions().stream().filter(value -> value.sourceKey().equals(source)).findFirst().orElseThrow();
            Assertions.assertNull(initialAction.expectedMapping()); Assertions.assertNull(initialAction.sourceIdentity());
            Assertions.assertEquals("BOUND", initialAction.mappingMode()); Assertions.assertTrue(initialAction.confirmedUpdate());
            FrozenPlan restored = FrozenPlan.fromFacts(first.toFacts(), first.archive()).withOperationId(first.operationId());
            Assertions.assertEquals(first.digest(), restored.digest());
            env.failAfterJournal = true;
            Assertions.assertThrows(IllegalStateException.class, () -> env.transaction.execute(status -> env.apply.apply("B", restored, env.user)));
            Assertions.assertEquals(List.of(5, 1), env.ontologies.listVersions(id).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals(1, env.ontologyDependencies.listByTarget(id, 5, "object", "old-target").size());
            Assertions.assertEquals(previousDraft, env.documentDao.getDocumentById("target-ontology-root").getDocContent());
            Assertions.assertFalse(env.documentDao.getDocumentById("target-ontology-group").isDeleted());
            Assertions.assertEquals(workspace, env.workspaceBody().toJSONString()); env.assertCounters(7, 2);
            Assertions.assertEquals(0, env.mappingCount()); Assertions.assertEquals("ARTIFACT_READY", env.phase(first.operationId()));
            env.failAfterJournal = false;
            JSONObject applied = env.transaction.execute(status -> env.apply.apply("B", restored, env.user));
            Assertions.assertTrue(applied.getBooleanValue("changed")); env.assertCounters(8, 3);
            Assertions.assertEquals(List.of(3, 1), env.ontologies.listVersions(id).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals("source-version-3", env.ontologies.getLatestPublished(id).getDefinitionJson().getString("description"));
            Assertions.assertEquals(JSONObject.of("topUnit", "tenant", "applicationId", "B", "moduleId", "target-module"), env.ontologies.getLatestPublished(id).getDefinitionJson().getJSONObject("scope"));
            Assertions.assertEquals(1, env.ontologyDependencies.listByTarget(id, 3, "object", "order").size());
            Assertions.assertEquals("target-ontology-root", env.ontologies.getLatestPublished(id).getSourceDraftId());
            JSONObject importedDraft = JSON.parseObject(env.documentDao.getDocumentById("target-ontology-root").getDocContent());
            Assertions.assertEquals("source-version-3", importedDraft.getString("description")); Assertions.assertEquals("", importedDraft.getString("x-ontology-group"));
            Assertions.assertEquals("Existing editable model", env.documentDao.getDocumentById("target-ontology-root").getDocName());
            Assertions.assertTrue(env.documentDao.getDocumentById("target-ontology-group").isDeleted());
            Assertions.assertEquals(2, env.mappingCount()); Assertions.assertEquals("DB_APPLIED", env.phase(first.operationId()));
            var mapping = env.mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), env.targets).get(0);
            Assertions.assertFalse(mapping.targetChanged()); Assertions.assertEquals(first.operationId(), mapping.mapping().getLastOperationId());
            String afterImportWorkspace = env.workspaceBody().toJSONString();

            FrozenPlan reuse = env.formalPlan("U".repeat(22), 3, Decision.REUSE);
            JSONObject reused = env.transaction.execute(status -> env.apply.apply("B", reuse, env.user));
            Assertions.assertFalse(reused.getBooleanValue("changed")); env.assertCounters(8, 3);
            Assertions.assertEquals(List.of(3, 1), env.ontologies.listVersions(id).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals(1, env.ontologyDependencies.listObjectsByProperties(Map.of("ontologyId", id)).size());
            var reusedMapping = env.mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), env.targets).get(0);
            Assertions.assertFalse(reusedMapping.targetChanged()); Assertions.assertEquals(reuse.operationId(), reusedMapping.mapping().getLastOperationId());
            Assertions.assertEquals(mapping.mapping().getLastImportedTargetDigest(), reusedMapping.mapping().getLastImportedTargetDigest());
            Assertions.assertEquals(afterImportWorkspace, env.workspaceBody().toJSONString());
            Assertions.assertEquals(importedDraft, JSON.parseObject(env.documentDao.getDocumentById("target-ontology-root").getDocContent()));

            JSONObject humanDraft = JSON.parseObject(importedDraft.toJSONString()); humanDraft.put("description", "human edit after import");
            env.jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_ID='target-ontology-root'", humanDraft.toJSONString());
            Assertions.assertTrue(env.mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), env.targets).get(0).targetChanged());

            FrozenPlan lower = env.formalPlan("L".repeat(22), 2, Decision.UPDATE);
            env.transaction.execute(status -> env.apply.apply("B", lower, env.user)); env.assertCounters(9, 4);
            Assertions.assertEquals(List.of(2, 1), env.ontologies.listVersions(id).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals(1, env.ontologyDependencies.listByTarget(id, 2, "object", "order").size());
            Assertions.assertTrue(env.ontologyDependencies.listByTarget(id, 3, "object", "order").isEmpty());
            Assertions.assertFalse(env.mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), env.targets).get(0).targetChanged());
            Assertions.assertEquals("source-version-2", JSON.parseObject(env.documentDao.getDocumentById("target-ontology-root").getDocContent()).getString("description"));
            Assertions.assertEquals("keep-other-module", JSON.parseObject(env.documentDao.getDocumentById("other-module-ontology").getDocContent()).getString("description"));
            Assertions.assertEquals("Keep requirements", env.documentDao.getDocumentById("same-module-requirement").getDocContent());
            Assertions.assertEquals(2, env.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_TYPE='ontology' and IS_DELETED=false", Integer.class));
            Assertions.assertTrue(env.workspaceBody().getJSONObject("fileTree").getJSONArray("nodes").stream().anyMatch(value -> "target-ontology-root".equals(((JSONObject) value).getString("remoteId"))));
            Assertions.assertTrue(env.workspaceBody().getJSONObject("fileTree").getJSONArray("nodes").stream().noneMatch(value -> "target-ontology-group".equals(((JSONObject) value).getString("remoteId"))));
            env.assertSentinels();
        }
    }

    @Test
    void oneNativeArchiveIsPlannedAndAppliedToBAndCWithIndependentPrimaryKeys() {
        Environment env = new Environment();
        env.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('source-module','A','Original source','O')");
        env.jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values('C','tenant','T',?,7,2)", "C".repeat(22));
        env.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('c-sentinel','C','Keep C','O')");
        var planner = new ProjectImportPlanManagerImpl();
        var exchange = Mockito.mock(ProjectExchangeManager.class);
        Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.eq("same-original-package"), Mockito.eq(env.user))).thenReturn(env.archive);
        var references = new ProjectImportReferenceManagerImpl(); ReflectionTestUtils.setField(references, "applicationInfoDao", env.applications);
        ProjectImportBindingVerifier proof = (app, user, definitions, bindings) -> {
            Map<TypedKey, BindingProof> result = new HashMap<>();
            var actual = env.targets.loadNativeTargets(app, bindings.stream().map(Binding::target).toList());
            for (Binding binding : bindings) {
                var target = actual.get(binding.target());
                result.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(),
                        target.authorized(), target.keyCapacityVerified(), true, target.existing(), target.deleted(), target.contentDigest(), target.allowedAccess()));
            }
            return result;
        };
        ReflectionTestUtils.setField(planner, "applications", env.applications); ReflectionTestUtils.setField(planner, "exchange", exchange);
        ReflectionTestUtils.setField(planner, "snapshots", new ProjectSnapshotManagerImpl()); ReflectionTestUtils.setField(planner, "mappings", env.mapping);
        ReflectionTestUtils.setField(planner, "targets", env.targets); ReflectionTestUtils.setField(planner, "verifier", proof); ReflectionTestUtils.setField(planner, "references", references);
        ProjectImportIdentityResolver identities = new ProjectImportIdentityResolver(); ReflectionTestUtils.setField(identities, "modules", ReflectionTestUtils.getField(env.targets, "modules")); ReflectionTestUtils.setField(identities, "targets", env.targets); ReflectionTestUtils.setField(planner, "identities", identities);
        ReflectionTestUtils.setField(planner, "workspace", ReflectionTestUtils.getField(env.apply, "workspace"));
        JSONObject command = JSONObject.of("uploadId", "same-original-package", "selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()),
                "targetDirectoryId", null, "moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(), "confirmedUpdateKeys", new JSONArray(), "expectedRevision", "7", "expectedGeneration", "2");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject b = planner.plan("B", command, env.user), c = planner.plan("C", command, env.user);
            Assertions.assertTrue(b.getBooleanValue("canExecute"), b.toJSONString()); Assertions.assertTrue(c.getBooleanValue("canExecute"), c.toJSONString());
            FrozenPlan bPlan = planner.getFrozenPlan("B", b.getString("planId"), b.getString("fingerprint"), env.user).withOperationId(OPERATION);
            FrozenPlan cPlan = planner.getFrozenPlan("C", c.getString("planId"), c.getString("fingerprint"), env.user).withOperationId("C".repeat(22));
            String bModule = bPlan.bindings().bindings().get(MODULE).target().key().getString("moduleId");
            String cModule = cPlan.bindings().bindings().get(MODULE).target().key().getString("moduleId");
            String bDirectory = bPlan.bindings().bindings().get(DIRECTORY).target().key().getString("id");
            String cDirectory = cPlan.bindings().bindings().get(DIRECTORY).target().key().getString("id");
            Assertions.assertNotEquals(bModule, cModule); Assertions.assertNotEquals(bDirectory, cDirectory);
            env.registerPlan(bPlan, "B"); env.transaction.execute(status -> env.apply.apply("B", bPlan, env.user));
            env.registerPlan(cPlan, "C"); env.transaction.execute(status -> env.apply.apply("C", cPlan, env.user));
            Assertions.assertEquals("B", env.jdbc.queryForObject("select APPLICATION_ID from F_MODULE_INFO where MODULE_ID=?", String.class, bModule));
            Assertions.assertEquals("C", env.jdbc.queryForObject("select APPLICATION_ID from F_MODULE_INFO where MODULE_ID=?", String.class, cModule));
            Assertions.assertEquals(4, env.mappingCount()); env.assertCounters(8, 3); env.assertSentinels();
            Assertions.assertEquals("Keep C", env.jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID='c-sentinel'", String.class));
            Assertions.assertEquals(8L, env.applications.getObjectById("C").getProjectRevision()); Assertions.assertEquals(3L, env.applications.getObjectById("C").getGeneration());
            Assertions.assertEquals(bPlan.archive().manifest().getString("contentDigest"), cPlan.archive().manifest().getString("contentDigest"));
        }
    }

    static class Environment {
        final JdbcTemplate jdbc;
        final ApplicationInfoDao applications;
        final ProjectImportNativeTargetLoader targets = new ProjectImportNativeTargetLoader();
        final ProjectImportMappingManagerImpl mapping = new ProjectImportMappingManagerImpl();
        final ApplicationVersionOperationManager journal = Mockito.mock(ApplicationVersionOperationManager.class);
        final ProjectImportApplyManagerImpl apply = new ProjectImportApplyManagerImpl();
        final ProjectStaticAssets staticAssets = Mockito.mock(ProjectStaticAssets.class);
        final ApplicationDocumentManagerImpl documentManager = new ApplicationDocumentManagerImpl();
        final ApplicationDocumentDao documentDao = new ApplicationDocumentDao();
        final ProjectWriteGateManagerImpl gate = new ProjectWriteGateManagerImpl();
        final OntologyDefineDao ontologies = new OntologyDefineDao();
        final OntologyDependencyDao ontologyDependencies = new OntologyDependencyDao();
        final ProjectImportOntologyDrafts ontologyDrafts = new ProjectImportOntologyDrafts();
        final TransactionTemplate transaction;
        final UserInfo user = new UserInfo();
        final ProjectArchivePackage archive;
        JSONObject operationFacts;
        JSONArray originalTombstones;
        boolean failAfterJournal;
        Environment() {
            this(Map.of());
        }
        Environment(Map<String, byte[]> staticFiles) {
            var data = new DriverManagerDataSource("jdbc:h2:mem:typed_apply_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
            jdbc = new JdbcTemplate(data); schema(jdbc, ApplicationInfo.class); schema(jdbc, ApplicationDocument.class); schema(jdbc, ModuleInfo.class); schema(jdbc, ApplicationImportMapping.class);
            schema(jdbc, OntologyDefine.class); schema(jdbc, OntologyDependency.class);
            ontologies.setDataSource(data); ontologyDependencies.setDataSource(data);
            jdbc.execute("create unique index import_source_key on F_APPLICATION_IMPORT_MAPPING(TARGET_TOP_UNIT,TARGET_APPLICATION_ID,SOURCE_PROJECT_IDENTITY,OBJECT_KIND,PORTABLE_KEY)");
            jdbc.execute("create table TEST_OPERATION(OPERATION_ID varchar(22) primary key, PHASE varchar(32))");
            jdbc.execute("create table TEST_RUNTIME_AND_BUSINESS(K varchar(32) primary key,V varchar(2000))");
            jdbc.update("insert into TEST_RUNTIME_AND_BUSINESS values('runtime-business-sentinel','preserved')");
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION,APP_SET_UP,GIT_CONFIG) values('B','tenant','T',?,7,2,?,?)", TARGET,
                    "{\"loginPage\":{\"source\":\"builtin\",\"id\":\"login-default\"},\"im\":{\"groupId\":\"target-group\"}}", "{\"tokenCiphertext\":\"target-private\"}");
            jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('unselected-module','B','Keep target','O')");
            jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('B','B','Candidate module','O')");
            applications = new ApplicationInfoDao(); applications.setDataSource(data);
            ModuleInfoDao modules = new ModuleInfoDao(); modules.setDataSource(data); documentDao.setDataSource(data);
            ApplicationImportMappingDao mappingDao = new ApplicationImportMappingDao(); mappingDao.setDataSource(data);
            ReflectionTestUtils.setField(targets, "applications", applications); ReflectionTestUtils.setField(targets, "modules", modules); ReflectionTestUtils.setField(targets, "documents", documentDao);
            ReflectionTestUtils.setField(targets, "ontologies", ontologies); ReflectionTestUtils.setField(targets, "ontologyDependencies", ontologyDependencies);
            ReflectionTestUtils.setField(targets, "ontologyDrafts", ontologyDrafts);
            ReflectionTestUtils.setField(mapping, "applicationInfoDao", applications); ReflectionTestUtils.setField(mapping, "mappingDao", mappingDao);
            ReflectionTestUtils.setField(gate, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(documentManager, "applicationDocumentDao", documentDao); ReflectionTestUtils.setField(documentManager, "projectWriteGate", gate);
            ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
            ReflectionTestUtils.setField(resolver, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(documentManager, "projectWriteTargetResolver", resolver);
            DefaultListableBeanFactory guards = new DefaultListableBeanFactory(); guards.registerSingleton("candidateGuard", new OntologyCandidateWriteGuard());
            ReflectionTestUtils.setField(documentManager, "writeGuards", guards.getBeanProvider(ApplicationDocumentWriteGuard.class));
            WorkspaceSyncManagerImpl workspace = new WorkspaceSyncManagerImpl(); ReflectionTestUtils.setField(workspace, "applicationDocumentManager", documentManager); ReflectionTestUtils.setField(workspace, "applicationInfoDao", applications); ReflectionTestUtils.setField(workspace, "projectWriteGateManager", gate);
            ReflectionTestUtils.setField(ontologyDrafts, "documents", documentDao); ReflectionTestUtils.setField(ontologyDrafts, "documentManager", documentManager);
            ReflectionTestUtils.setField(ontologyDrafts, "workspace", workspace); ReflectionTestUtils.setField(ontologyDrafts, "gate", gate);
            ProjectImportDraftWriter drafts = new ProjectImportDraftWriter(); ReflectionTestUtils.setField(drafts, "modules", modules); ReflectionTestUtils.setField(drafts, "gate", gate);
            ReflectionTestUtils.setField(drafts, "documents", documentManager);
            ReflectionTestUtils.setField(drafts, "ontologies", ontologies); ReflectionTestUtils.setField(drafts, "ontologyDependencies", ontologyDependencies);
            ReflectionTestUtils.setField(drafts, "ontologyDrafts", ontologyDrafts);
            ProjectImportReferenceManagerImpl references = new ProjectImportReferenceManagerImpl(); ReflectionTestUtils.setField(references, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(apply, "applications", applications); ReflectionTestUtils.setField(apply, "gate", gate); ReflectionTestUtils.setField(apply, "operations", journal);
            ReflectionTestUtils.setField(apply, "references", references); ReflectionTestUtils.setField(apply, "targets", targets); ReflectionTestUtils.setField(apply, "mappings", mapping);
            ReflectionTestUtils.setField(apply, "drafts", drafts); ReflectionTestUtils.setField(apply, "documents", documentManager); ReflectionTestUtils.setField(apply, "workspace", workspace);
            ReflectionTestUtils.setField(apply, "staticAssets", staticAssets);
            ProjectImportBindingVerifier verifier = new ProjectImportBindingVerifier() {
                @Override public ProjectImportBindingVerifier lockForImport(ApplicationInfo app, List<ProjectImportDefinition> definitions, List<Binding> bindings, List<TypedKey> previousMappingTargets) {
                    gate.requireScope(app.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
                    Assertions.assertTrue(bindings.stream().allMatch(value -> Set.of("module", "directory", "ontology").contains(value.target().kind())));
                    return this;
                }
                @Override public Map<TypedKey, BindingProof> proveBindings(ApplicationInfo app, UserInfo author, List<ProjectImportDefinition> definitions, List<Binding> bindings) {
                    gate.requireScope(app.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
                    Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> loaded = targets.loadNativeTargets(app, bindings.stream().map(Binding::target).toList()); Map<TypedKey, BindingProof> result = new HashMap<>();
                    for (Binding binding : bindings) { var actual = loaded.get(binding.target()); result.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(), actual.authorized(), actual.keyCapacityVerified(), true, actual.existing(), actual.deleted(), actual.contentDigest(), actual.allowedAccess())); }
                    return result;
                }
            };
            ReflectionTestUtils.setField(apply, "verifier", verifier); user.setUserCode("developer"); transaction = new TransactionTemplate(new DataSourceTransactionManager(data));
            transaction.executeWithoutResult(status -> documentManager.saveSingletonDocument("B", "workspace", "{\"sentinelExtension\":\"keep-outer\",\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},\"fileTree\":{\"nodes\":[{\"id\":\"unselected-directory\",\"type\":\"directory\",\"name\":\"Keep target\",\"createdAt\":1000,\"updatedAt\":1000,\"nodeRevision\":\"0\"}],\"tombstones\":[{\"id\":\"deleted-target\",\"remoteId\":\"deleted-file\",\"type\":\"file\",\"docType\":\"plan\",\"name\":\"Deleted target\",\"createdAt\":1000,\"updatedAt\":1000,\"deletedAt\":\"2026-10-01T00:00:00Z\",\"deletedBy\":\"target-author\"}]}}", "target-author"));
            originalTombstones = workspaceBody().getJSONObject("fileTree").getJSONArray("tombstones");
            ApplicationInfo source = new ApplicationInfo(); source.setApplicationId("A"); source.setTopUnit("tenant"); source.setProjectIdentity(SOURCE); source.setProjectRevision(1L);
            List<SnapshotDefinition> definitions = new ArrayList<>(); definitions.add(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "A", "appName", "Source")));
            definitions.add(new SnapshotDefinition("module", MODULE.key(), "CURRENT", null, null, "PROJECT", JSONObject.of("moduleId", "source-module", "applicationId", "A", "moduleType", "O", "moduleName", "Imported business")));
            JSONObject sourceTree = JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "source-directory", "type", "directory", "name", "Imported directory", "createdAt", 123L, "updatedAt", 123L, "dirty", true, "archiveSources", JSONObject.of("source-only", true))));
            ProjectArchivePackage sourceArchive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, sourceTree, definitions, new JSONArray()), new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source-author");
            if (staticFiles.isEmpty()) {
                archive = sourceArchive;
            } else {
                Map<String, byte[]> files = new LinkedHashMap<>(sourceArchive.files());
                files.putAll(staticFiles);
                JSONObject manifest = sourceArchive.manifest();
                staticFiles.keySet().forEach(path -> manifest.getJSONArray("files")
                        .add(JSONObject.of("path", path, "mediaType", ProjectArchiveLayout.STATIC_MEDIA_TYPE)));
                archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
            }
        }
        FrozenPlan plan(String operationId, Decision decision, long revision, long generation) {
            List<Binding> bindings = new ArrayList<>(); List<ObjectAction> actions = new ArrayList<>();
            TypedKey app = TypedKey.of("application", JSONObject.of("applicationId", "A")); actions.add(new ObjectAction(app, Decision.KEEP_TARGET, null, null, false, null));
            for (TypedKey source : List.of(MODULE, DIRECTORY)) {
                TypedKey target = TypedKey.of(source.kind(), JSONObject.of(source.kind().equals("module") ? "moduleId" : "id", source.kind().equals("module") ? "target-module" : "target-directory"));
                if (decision == Decision.CREATE) { bindings.add(new Binding(source, target, "NEW", "W", null)); actions.add(new ObjectAction(source, decision, "CREATED", null, false, null)); }
                else {
                    var known = mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), targets).get(0);
                    bindings.add(new Binding(source, target, "EXISTING", "W", known.currentTargetDigest())); actions.add(new ObjectAction(source, decision, "CREATED", ExpectedMapping.of(known.mapping()), decision == Decision.UPDATE, null));
                }
            }
            FrozenPlan plan = new FrozenPlan(operationId, TARGET, revision, generation, archive, List.of(app, MODULE, DIRECTORY), new ProjectImportBindingIndex(bindings), actions, null, null, List.of());
            return registerPlan(plan, "B");
        }
        FrozenPlan formalPlan(String operationId, int version, Decision decision) {
            ApplicationInfo sourceApp = new ApplicationInfo(); sourceApp.setApplicationId("A"); sourceApp.setTopUnit("tenant"); sourceApp.setProjectIdentity(SOURCE); sourceApp.setProjectRevision(1L);
            TypedKey appKey = TypedKey.of("application", JSONObject.of("applicationId", "A"));
            TypedKey ontologyKey = TypedKey.of("ontology", JSONObject.of("ontologyId", "source-ontology"));
            JSONObject model = JSONObject.of("ontologyId", "orders", "scope", JSONObject.of("topUnit", "tenant", "applicationId", "A", "moduleId", "source-module"), "description", "source-version-" + version);
            JSONObject formal = JSONObject.of("ontologyId", "source-ontology", "version", version, "topUnit", "tenant", "applicationId", "A", "moduleId", "source-module", "publishState", "published",
                    "definitionJson", model, "dependencyEvidence", JSONArray.of(JSONObject.of("ontologyId", "source-ontology", "version", version, "fromType", "object", "fromId", "order", "toType", "object", "toId", "order", "dependencyKind", "reference")));
            ProjectArchivePackage formalArchive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(sourceApp, new JSONObject(), List.of(
                    new SnapshotDefinition("application", appKey.key(), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "A")),
                    new SnapshotDefinition("module", MODULE.key(), "CURRENT", null, null, "PROJECT", JSONObject.of("moduleId", "source-module", "applicationId", "A", "moduleType", "O", "moduleName", "Existing module")),
                    new SnapshotDefinition("ontology", ontologyKey.key(), "PUBLISHED", Integer.toString(version), null, "PROJECT", formal)), new JSONArray()),
                    new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
            ApplicationInfo targetApp = applications.getObjectById("B");
            List<Binding> bindings = new ArrayList<>(); List<ObjectAction> actions = new ArrayList<>();
            actions.add(new ObjectAction(appKey, Decision.KEEP_TARGET, null, null, false, null));
            for (TypedKey source : List.of(MODULE, ontologyKey)) {
                TypedKey target = "module".equals(source.kind()) ? TypedKey.of("module", JSONObject.of("moduleId", "target-module"))
                        : TypedKey.of("ontology", JSONObject.of("ontologyId", OntologyIdentity.storageId("tenant", "B", "target-module", "orders")));
                var proof = targets.loadNativeTargets(targetApp, List.of(target)).get(target);
                var known = mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), targets);
                var prior = known.isEmpty() ? null : known.get(0).mapping();
                Decision action = "module".equals(source.kind()) ? Decision.REUSE : decision;
                bindings.add(new Binding(source, target, "EXISTING", "W", proof.contentDigest()));
                actions.add(new ObjectAction(source, action, "BOUND", prior == null ? null : ExpectedMapping.of(prior), action == Decision.UPDATE, null));
            }
            return registerPlan(new FrozenPlan(operationId, TARGET, targetApp.getProjectRevision(), targetApp.getGeneration(), formalArchive,
                    List.of(appKey, MODULE, ontologyKey), new ProjectImportBindingIndex(bindings), actions, null, null, List.of()), "B");
        }
        void seedOntologyDrafts() {
            JSONObject workspace = workspaceBody(); JSONArray nodes = workspace.getJSONObject("fileTree").getJSONArray("nodes");
            for (String group : List.of("", "old-group")) {
                ApplicationDocument document = new ApplicationDocument(); document.setDocId(group.isEmpty() ? "target-ontology-root" : "target-ontology-group");
                document.setApplicationId("B"); document.setModuleId("target-module"); document.setDocType("ontology");
                document.setDocName(group.isEmpty() ? "Existing editable model" : "Old group");
                document.setDocContent(JSONObject.of("ontologyId", "orders", "x-ontology-group", group, "description", "old-editable-draft").toJSONString());
                documentDao.saveDocument(document);
                nodes.add(JSONObject.of("id", document.getDocId(), "remoteId", document.getDocId(), "type", "file", "docType", "ontology", "name", document.getDocName(), "parentId", "unselected-directory", "createdAt", 1000L, "updatedAt", 1000L));
            }
            ApplicationDocument unrelated = new ApplicationDocument(); unrelated.setDocId("other-module-ontology"); unrelated.setApplicationId("B"); unrelated.setModuleId("unselected-module"); unrelated.setDocType("ontology"); unrelated.setDocName("Other module model");
            unrelated.setDocContent(JSONObject.of("ontologyId", "other", "description", "keep-other-module").toJSONString()); documentDao.saveDocument(unrelated);
            ApplicationDocument requirement = new ApplicationDocument(); requirement.setDocId("same-module-requirement"); requirement.setApplicationId("B"); requirement.setModuleId("target-module"); requirement.setDocType("requirement"); requirement.setDocName("Requirements"); requirement.setDocContent("Keep requirements"); documentDao.saveDocument(requirement);
            jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'", workspace.toJSONString());
        }
        void recycleDirectoryAndPrepareReplacement() {
            JSONObject body = workspaceBody(), tree = body.getJSONObject("fileTree");
            tree.getJSONArray("nodes").removeIf(value -> "target-directory".equals(((JSONObject) value).getString("id")));
            tree.getJSONArray("nodes").add(JSONObject.of("id", "prepared-directory", "type", "directory", "name", "Prepared target layout", "createdAt", 1000L, "updatedAt", 1000L, "nodeRevision", "4", "extension", "preserve-exactly"));
            tree.getJSONArray("tombstones").add(JSONObject.of("id", "target-directory", "type", "directory", "deletedAt", "2026-10-28T00:00:00Z"));
            jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'", body.toJSONString());
        }
        FrozenPlan restoreDirectoryPlan(String operationId) {
            List<Binding> bindings = new ArrayList<>(); List<ObjectAction> actions = new ArrayList<>();
            TypedKey appKey = TypedKey.of("application", JSONObject.of("applicationId", "A"));
            actions.add(new ObjectAction(appKey, Decision.KEEP_TARGET, null, null, false, null));
            for (TypedKey source : List.of(MODULE, DIRECTORY)) {
                var known = mapping.resolveMappings("B", TARGET, SOURCE, List.of(source.projectMappingKey()), targets).get(0);
                TypedKey target = new TypedKey(source.kind(), known.mapping().getTargetKeyJson());
                var actual = targets.loadNativeTargets(applications.getObjectById("B"), List.of(target)).get(target);
                bindings.add(new Binding(source, target, "EXISTING", "W", actual.contentDigest()));
                actions.add(new ObjectAction(source, source.equals(DIRECTORY) ? Decision.UPDATE : Decision.REUSE, known.mapping().getMappingMode(), ExpectedMapping.of(known.mapping()), source.equals(DIRECTORY), null));
            }
            return registerPlan(new FrozenPlan(operationId, TARGET, 8L, 3L, archive, List.of(appKey, MODULE, DIRECTORY), new ProjectImportBindingIndex(bindings), actions, null, null, List.of()), "B");
        }
        FrozenPlan registerPlan(FrozenPlan plan, String applicationId) {
            String operationId = plan.operationId();
            operationFacts = JSONObject.of("applyPlan", plan.toFacts()); jdbc.update("insert into TEST_OPERATION values(?, 'ARTIFACT_READY')", operationId);
            Mockito.when(journal.getForUpdate(applicationId, operationId, user)).thenAnswer(call -> { ApplicationVersionOperation operation = new ApplicationVersionOperation(); operation.setOperationId(operationId); operation.setProjectIdentity(plan.expectedProjectIdentity()); operation.setExpectedRevision(plan.expectedProjectRevision()); operation.setExpectedGeneration(plan.expectedGeneration()); operation.setContentDigest(plan.archive().manifest().getString("contentDigest")); operation.setOperationType("IMPORT"); operation.setOperationState("RUNNING"); operation.setOperationPhase(phase(operationId)); operation.setFrozenInputJson(operationFacts); return operation; });
            Mockito.when(journal.recordDbApplied(Mockito.eq(applicationId), Mockito.eq(operationId), Mockito.eq(ApplicationVersionOperation.Phase.ARTIFACT_READY), Mockito.any(), Mockito.any(), Mockito.eq(user))).thenAnswer(call -> {
                jdbc.update("update TEST_OPERATION set PHASE='DB_APPLIED' where OPERATION_ID=?", operationId);
                if (failAfterJournal) throw new IllegalStateException("Synthetic failure after all platform mutations"); return journal.getForUpdate(applicationId, operationId, user);
            }); return plan;
        }
        JSONObject workspaceBody() { return JSON.parseObject(jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_TYPE='workspace'", String.class)); }
        String phase(String operation) { return jdbc.queryForObject("select PHASE from TEST_OPERATION where OPERATION_ID=?", String.class, operation); }
        int mappingCount() { return jdbc.queryForObject("select count(*) from F_APPLICATION_IMPORT_MAPPING", Integer.class); }
        int targetModuleCount() { return jdbc.queryForObject("select count(*) from F_MODULE_INFO where MODULE_ID='target-module'", Integer.class); }
        void assertCounters(long revision, long generation) { ApplicationInfo app = applications.getObjectById("B"); Assertions.assertEquals(revision, app.getProjectRevision()); Assertions.assertEquals(generation, app.getGeneration()); }
        void assertSentinels() {
            Assertions.assertEquals("Keep target", jdbc.queryForObject("select MODULE_NAME from F_MODULE_INFO where MODULE_ID='unselected-module'", String.class));
            Assertions.assertEquals("{\"loginPage\":{\"source\":\"builtin\",\"id\":\"login-default\"},\"im\":{\"groupId\":\"target-group\"}}", jdbc.queryForObject("select APP_SET_UP from F_APPLICATION_INFO where APPLICATION_ID='B'", String.class));
            Assertions.assertEquals("{\"tokenCiphertext\":\"target-private\"}", jdbc.queryForObject("select GIT_CONFIG from F_APPLICATION_INFO where APPLICATION_ID='B'", String.class));
            Assertions.assertEquals("preserved", jdbc.queryForObject("select V from TEST_RUNTIME_AND_BUSINESS", String.class));
        }
    }
    static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>(), keys = new ArrayList<>(); for (Field field : type.getDeclaredFields()) { Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == JSONObject.class || column.name().endsWith("_KEY_JSON") || column.name().equals("DOC_CONTENT") ? "clob" : field.getType() == Date.class ? "timestamp" : field.getType() == Long.class ? "bigint" : field.getType() == Integer.class ? "integer" : field.getType() == Boolean.class ? "boolean" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType);
            if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
        }
        if (!keys.isEmpty()) columns.add("primary key (" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(jakarta.persistence.Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
