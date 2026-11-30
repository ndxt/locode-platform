package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.application.dao.ApplicationImportMappingDao;
import net.locode.platform.application.dao.ApplicationImportSessionDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationImportSession;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.utils.TableStructureState;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.AdditionalAnswers;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Real platform transactions, durable source ZIP, session CAS, write gate and operation journal. */
class ProjectImportSessionStagesH2Test {
    @TempDir Path storage;

    @Test
    void contentChoicesSurviveReloadAndInvalidateOnlyThePreviousContentPlan() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject created = env.manager.create("app", env.create("saved-content-choices"), env.base.user);
            String id = created.getString("sessionId");
            ApplicationImportSession stored = env.sessions.getObjectById(id);
            stored.getPlanJson().put("design", JSONObject.of("planId", "keep-design"));
            stored.getPlanJson().put("import", JSONObject.of("planId", "stale-content"));
            env.sessions.updateObject(stored);
            JSONObject choices = JSONObject.of("expectedSessionRevision", "0",
                    "resourceBindings", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "role", "portableKey", "source-role"), "target", JSONObject.of("roleCode", "existing-role"))),
                    "moduleBindings", new JSONArray(), "skippedObjectKeys", JSONArray.of("role-grant-key"), "confirmedUpdateKeys", JSONArray.of("page-key"));
            JSONObject saved = env.manager.saveDecisions("app", id, choices, env.base.user);
            Assertions.assertEquals("1", saved.getString("sessionRevision"));
            Assertions.assertNull(env.sessions.getObjectById(id).getPlanJson().get("import"));
            Assertions.assertEquals("keep-design", env.sessions.getObjectById(id).getPlanJson().getJSONObject("design").getString("planId"));
            JSONObject reopened = env.manager().get("app", id, env.base.user);
            Assertions.assertEquals(saved.getJSONObject("contentDecisions"), reopened.getJSONObject("contentDecisions"));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.saveDecisions("app", id, choices, env.base.user));
            Assertions.assertEquals("existing-role", reopened.getJSONObject("contentDecisions").getJSONArray("resourceBindings").getJSONObject(0).getJSONObject("target").getString("roleCode"));
            env.base.assertCounters(3, 7);
        }
    }

    @Test
    void sessionListDoesNotReadArchivesAndCompletedDetailsDoNotPublishDrafts() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject created = env.manager.create("app", env.create("list-summary-only"), env.base.user);
            ApplicationImportSession stored = env.sessions.getObjectById(created.getString("sessionId"));
            stored.setSessionState("COMPLETED"); env.sessions.updateObject(stored);
            ProjectVersionArtifactManager archives = Mockito.spy(env.artifacts);
            ProjectImportPublicationRunner publications = Mockito.mock(ProjectImportPublicationRunner.class);
            ReflectionTestUtils.setField(env.manager, "artifacts", archives);
            ReflectionTestUtils.setField(env.manager, "publications", publications);
            Assertions.assertEquals("COMPLETED", env.manager.list("app", null, env.base.user).getJSONObject(0).getString("state"));
            Mockito.verifyNoInteractions(archives, publications);
            Assertions.assertEquals("COMPLETED", env.manager.get("app", stored.getSessionId(), env.base.user).getString("state"));
            Mockito.verifyNoInteractions(publications);
            env.base.assertCounters(3, 7);
        }
    }

    @Test
    void publishedTargetAdaptationsBecomeDurableEvidenceWithoutReplacingSourceOrDraft() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            SchemaFixture schema = schemaFixture(env);
            JSONObject frozen = JSON.parseObject(schema.source().toJSONString());
            String targetBefore = JSON.toJSONString(schema.current());
            JSONObject checked = env.manager.verify("app", schema.sessionId(), JSONObject.of("idempotencyKey", "verify-adapted"), env.base.user);
            Assertions.assertEquals("METADATA_VERIFIED", checked.getString("state"));
            ApplicationImportSession stored = env.sessions.getObjectById(schema.sessionId());
            Assertions.assertEquals(frozen, stored.getContextJson().getJSONArray("designs").getJSONObject(0).getJSONObject("draft"));
            Assertions.assertEquals(targetBefore, JSON.toJSONString(schema.current()));
            JSONObject proof = stored.getContextJson().getJSONArray("verification").getJSONObject(0);
            Assertions.assertEquals(schema.current().getDraftFingerprint(), proof.getString("draftFingerprint"));
            Assertions.assertNotEquals(proof.getString("sourceDraftFingerprint"), proof.getString("draftFingerprint"));
            Assertions.assertEquals(3, proof.getIntValue("sourceDifferenceCount"));
            JSONArray changes = proof.getJSONArray("sourceDifferences");
            Assertions.assertTrue(changes.stream().map(value -> (JSONObject) value).anyMatch(value -> "ID".equals(value.getString("columnName")) && "primaryKey".equals(value.getString("field"))));
            Assertions.assertTrue(changes.stream().map(value -> (JSONObject) value).anyMatch(value -> "CREATED_AT".equals(value.getString("columnName")) && "defaultValue".equals(value.getString("field"))));
            Assertions.assertTrue(changes.stream().map(value -> (JSONObject) value).anyMatch(value -> "OLD_YEAR".equals(value.getString("columnName")) && "presence".equals(value.getString("field"))));
            JSONObject warning = stored.getContextJson().getJSONArray("diagnostics").stream().map(value -> (JSONObject) value)
                    .filter(value -> "import.session.draft_adapted".equals(value.getString("code"))).findFirst().orElseThrow();
            Assertions.assertEquals("WARN", warning.getString("severity"));
            Assertions.assertFalse(warning.containsKey("differences"));
            Assertions.assertEquals(List.of("continue"), warning.getJSONArray("resolutionActions"));
            Assertions.assertEquals("N", schema.current().getPublishStatus(), "Verification must not force a cached publication flag to success");
            Mockito.verify(env.drafts, Mockito.never()).updateObject(Mockito.any(TableStruct.class));
            Mockito.verify(env.drafts, Mockito.never()).saveNewObject(Mockito.any(TableStruct.class));
            env.base.assertCounters(3, 7);

            // A later edit invalidates the accepted target, both before preflight and execution.
            schema.current().getMetadataJson().getJSONArray("columns").getJSONObject(0).put("maxLength", 64);
            Assertions.assertThrows(ObjectException.class, () -> env.manager.importPlan("app", schema.sessionId(), contentPlan(), env.base.user));
            JSONObject write = JSONObject.of("planId", "unused", "fingerprint", "unused", "expectedRevision", "3", "expectedGeneration", "7", "idempotencyKey", "stale-target-write");
            Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", schema.sessionId(), write, env.base.user));
            Assertions.assertEquals(0, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            schema.current().getMetadataJson().getJSONArray("columns").getJSONObject(0).put("maxLength", 32);
            schema.metadata().getColumns().get(0).setColumnLength(64);
            Assertions.assertThrows(ObjectException.class, () -> env.manager.importPlan("app", schema.sessionId(), contentPlan(), env.base.user));
            schema.metadata().getColumns().get(0).setColumnLength(32);
            schema.physical().getJSONArray("columns").getJSONObject(0).put("maxLength", 64);
            Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", schema.sessionId(), write, env.base.user));
        }
    }

    @Test
    void adaptedDesignStillRequiresMatchingMetadataAndPhysicalStructure() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            SchemaFixture schema = schemaFixture(env);
            schema.metadata().getColumns().get(0).setPrimaryKey(false);
            JSONObject result = env.manager.verify("app", schema.sessionId(), JSONObject.of("idempotencyKey", "unpublished-adaptation"), env.base.user);
            Assertions.assertEquals("WAITING_PUBLICATION", result.getString("state"));
            Assertions.assertTrue(env.sessions.getObjectById(schema.sessionId()).getContextJson().getJSONArray("verification").isEmpty());
            JSONObject mismatch = result.getJSONArray("diagnostics").getJSONObject(0);
            Assertions.assertEquals("import.session.metadata_stale", mismatch.getString("code"));
            Assertions.assertEquals("metadata", mismatch.getString("layer"));
            Assertions.assertEquals("primaryKey", mismatch.getJSONArray("differences").getJSONObject(0).getString("field"));
            schema.metadata().getColumns().get(0).setPrimaryKey(true);
            schema.physical().getJSONArray("columns").remove(0);
            result = env.manager.verify("app", schema.sessionId(), JSONObject.of("idempotencyKey", "physical-not-published"), env.base.user);
            Assertions.assertEquals("WAITING_PUBLICATION", result.getString("state"));
            Assertions.assertEquals("physical", result.getJSONArray("diagnostics").getJSONObject(0).getString("layer"));
            Mockito.verify(env.drafts, Mockito.never()).updateObject(Mockito.any(TableStruct.class));
        }
    }

    @Test
    void acceptingAdaptationsDoesNotAcceptAnotherTargetIdentityOrMissingDatabasePermission() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            SchemaFixture schema = schemaFixture(env);
            for (String changed : List.of("table", "database", "draft")) {
                schema.current().setTableName("table".equals(changed) ? "OTHER" : "TASK");
                schema.current().setServiceId("database".equals(changed) ? "OTHER" : "target");
                schema.current().setTableId("draft".equals(changed) ? "OTHER" : "target-draft");
                Mockito.clearInvocations(env.metadata);
                JSONObject result = env.manager.verify("app", schema.sessionId(), JSONObject.of("idempotencyKey", "identity-" + changed), env.base.user);
                Assertions.assertEquals("WAITING_PUBLICATION", result.getString("state"));
                Assertions.assertEquals("import.session.draft_changed", result.getJSONArray("diagnostics").getJSONObject(0).getString("code"));
                Mockito.verifyNoInteractions(env.metadata);
            }
            schema.current().setTableId("target-draft");
            Mockito.when(schema.permissions().listApplicationResources("app", "1", null)).thenReturn(List.of());
            Assertions.assertThrows(ObjectException.class, () -> env.manager.verify("app", schema.sessionId(), JSONObject.of("idempotencyKey", "revoked-permission"), env.base.user));
        }
    }

    private record SchemaFixture(String sessionId, JSONObject source, TableStruct current, MetaTable metadata,
                                 JSONObject physical, ApplicationResourcesManager permissions) { }

    private static SchemaFixture schemaFixture(Environment env) throws Exception {
        JSONObject source = JSONObject.of("tableId", "source-table", "serviceId", "source-db", "tableName", "TASK", "tableType", "T", "columns", JSONArray.of(
                JSONObject.of("columnName", "ID", "fieldType", "string", "columnLength", 32, "primaryKey", false, "mandatory", true),
                JSONObject.of("columnName", "CREATED_AT", "fieldType", "timestamp", "defaultValue", "sysdate"),
                JSONObject.of("columnName", "OLD_YEAR", "fieldType", "string", "columnLength", 4)));
        TableStruct intended = ProjectMetadataDraftProjection.draftForImport(source, "target", "target-draft", "source-table");
        TableStruct current = JSON.parseObject(JSON.toJSONString(intended)).toJavaObject(TableStruct.class);
        current.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("primaryKey", true);
        current.getMetadataJson().getJSONArray("columns").getJSONObject(1).put("defaultValue", "");
        current.getMetadataJson().getJSONArray("columns").remove(2);
        MetaTable metadata = current.toTableInfo(DBType.H2); metadata.setTableId("target-metadata");
        JSONObject physical = TableStructureState.snapshot(metadata);
        physical.put("source", "jdbc-verification"); physical.put("tableType", "TABLE"); physical.put("indexes", new JSONArray());
        physical.put("importedKeys", new JSONArray()); physical.put("exportedKeys", new JSONArray()); physical.put("unverified", new JSONArray());
        for (Object item : physical.getJSONArray("columns")) {
            JSONObject column = (JSONObject) item;
            column.put("defaultDefinition", JSONObject.of("present", false));
        }
        DataService service = Mockito.mock(DataService.class);
        Mockito.when(service.getServiceId()).thenReturn("target"); Mockito.when(service.getServiceType()).thenReturn("D");
        Mockito.when(service.getTopUnit()).thenReturn("tenant"); Mockito.when(service.getDBType()).thenReturn(DBType.H2);
        DataServiceDao services = Mockito.mock(DataServiceDao.class); Mockito.when(services.getObjectById("target")).thenReturn(service);
        ApplicationResources association = new ApplicationResources(); association.setResourceId("target");
        ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class);
        Mockito.when(permissions.listApplicationResources("app", "1", null)).thenReturn(List.of(association));
        ReflectionTestUtils.setField(env.manager, "services", services); ReflectionTestUtils.setField(env.manager, "resourcePermissions", permissions);
        Mockito.when(env.drafts.getObjectById("target-draft")).thenReturn(current);
        Mockito.when(env.metadata.getMetaTableWithReferences("target", "TASK")).thenReturn(metadata);
        Mockito.when(env.metadata.getMetaTableWithReferences("target-metadata")).thenReturn(metadata);
        Mockito.when(env.metadata.getRealTableDetails("target", "TASK")).thenReturn(physical);
        Mockito.when(env.metadata.verifyRealTable("target", "TASK")).thenReturn(physical);
        String id = env.manager.create("app", env.create("schema-adaptations"), env.base.user).getString("sessionId");
        ApplicationImportSession session = env.sessions.getObjectById(id); session.setSessionState("WAITING_PUBLICATION");
        JSONObject frozen = JSON.parseObject(JSON.toJSONString(intended));
        session.getContextJson().put("designs", JSONArray.of(JSONObject.of("sourceTableId", "source-table", "chosenSourceTableId", "source-table", "targetServiceId", "target", "targetDraftId", "target-draft", "tableName", "TASK", "draft", frozen)));
        session.getContextJson().put("databaseMappings", new JSONArray());
        session.getContextJson().put("verificationKeys", new JSONObject());
        env.sessions.updateObject(session);
        return new SchemaFixture(id, frozen, current, metadata, physical, permissions);
    }

    @Test
    void originalManifestRestoresOnlyTheSameFrozenSourceWithoutReplayingAnyStage() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject created = env.manager.create("app", env.create("repair-source"), env.base.user); String id = created.getString("sessionId");
            ProjectArchivePackage original = env.exchange.uploadedArchive("app", "upload", env.base.user);
            byte[] originalZip = ProjectArchiveIO.writeZip(original); Files.delete(sourcePath(env, id));
            JSONObject otherManifest = original.manifest(); otherManifest.put("createdBy", "another-capture");
            ProjectArchivePackage other = ProjectArchiveIO.prepare(new ProjectArchivePackage(otherManifest, original.files()));
            Assertions.assertEquals(original.manifest().getString("contentDigest"), other.manifest().getString("contentDigest"));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.restoreSource("app", id, new ByteArrayInputStream(ProjectArchiveIO.writeZip(other)), env.base.user));
            Assertions.assertFalse(Files.exists(sourcePath(env, id)));
            JSONObject repaired = env.manager.restoreSource("app", id, new ByteArrayInputStream(originalZip), env.base.user);
            Assertions.assertTrue(repaired.getBooleanValue("sourceAvailable")); Assertions.assertEquals("SOURCE_FROZEN", repaired.getString("state"));
            Assertions.assertEquals("1", repaired.getString("sessionRevision"));
            Assertions.assertEquals(0, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            env.base.assertCounters(3, 7); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    @Test
    void explicitAdminTakeoverKeepsCreatorButOnlyTheReviewerCanContinue() throws Exception {
        Environment env = new Environment(storage); UserInfo reviewer = new UserInfo(); reviewer.setUserCode("reviewer");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant", "reviewer")).thenReturn(true);
            JSONObject created = env.manager.create("app", env.create("takeover-session"), env.base.user); String id = created.getString("sessionId");
            JSONObject summary = env.manager.list("app", null, reviewer).getJSONObject(0);
            Assertions.assertTrue(summary.getBooleanValue("canTakeOver")); Assertions.assertNull(summary.get("source"));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.get("app", id, reviewer));
            JSONObject owned = env.manager.takeOver("app", id, JSONObject.of("expectedSessionRevision", "0", "reason", "Original operator unavailable"), reviewer);
            Assertions.assertEquals("author", owned.getString("creator")); Assertions.assertEquals("reviewer", owned.getString("reviewOperator"));
            Assertions.assertNotNull(owned.getJSONObject("source")); Assertions.assertThrows(ObjectException.class, () -> env.manager.get("app", id, env.base.user));
            Assertions.assertNull(env.manager.list("app", null, env.base.user).getJSONObject(0).get("source"));
            Assertions.assertEquals("ABANDONED", env.manager.abandon("app", id, JSONObject.of("expectedSessionRevision", owned.getString("sessionRevision")), reviewer).getString("state"));
            Assertions.assertEquals("author", env.sessions.getObjectById(id).getCreator()); env.base.assertCounters(3, 7);
        }
    }

    @Test
    void missingHistoricalSourcesDoNotHideCompletedAbandonedOrNewSessions() throws Exception {
        Environment env = new Environment(storage); env.wireImport();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject first = env.manager.create("app", env.create("completed-source"), env.base.user); String completedId = first.getString("sessionId");
            JSONObject design = env.manager.designPlan("app", completedId, env.designPlan(first), env.base.user);
            env.manager.design("app", completedId, env.write(design, "completed-design"), env.base.user);
            JSONObject plan = env.manager.importPlan("app", completedId, contentPlan(), env.base.user);
            JSONObject receipt = env.manager.execute("app", completedId, env.write(plan, "completed-content"), env.base.user);
            String operationId = receipt.getJSONObject("operation").getString("operationId");
            JSONObject abandoned = env.manager.create("app", env.create("abandoned-source"), env.base.user); String abandonedId = abandoned.getString("sessionId");
            env.manager.abandon("app", abandonedId, JSONObject.of("expectedSessionRevision", abandoned.getString("sessionRevision")), env.base.user);
            Files.delete(sourcePath(env, completedId)); Files.delete(sourcePath(env, abandonedId));
            JSONObject current = env.manager.create("app", env.create("current-source"), env.base.user);
            JSONArray listed = env.manager.list("app", null, env.base.user); Assertions.assertEquals(3, listed.size());
            Map<String, JSONObject> rows = new java.util.HashMap<>();
            for (Object item : listed) { JSONObject row = (JSONObject) item; rows.put(row.getString("sessionId"), row); }
            for (JSONObject row : rows.values()) { Assertions.assertNull(row.get("source")); Assertions.assertNull(row.get("sourceAvailable")); }
            JSONObject completed = env.manager.get("app", completedId, env.base.user), stopped = env.manager.get("app", abandonedId, env.base.user);
            Assertions.assertEquals("COMPLETED", completed.getString("state"));
            Assertions.assertEquals(operationId, completed.getJSONObject("operation").getString("operationId"));
            Assertions.assertEquals("SUCCEEDED", completed.getJSONObject("operation").getString("state"));
            Assertions.assertEquals("ABANDONED", stopped.getString("state"));
            for (JSONObject historical : List.of(completed, stopped)) {
                Assertions.assertFalse(historical.getBooleanValue("sourceAvailable")); Assertions.assertNull(historical.get("source")); Assertions.assertNull(historical.get("databaseCount"));
                Assertions.assertEquals("import.session.source_unavailable", historical.getJSONArray("diagnostics").getJSONObject(0).getString("code"));
                Assertions.assertEquals("MISSING", historical.getJSONArray("diagnostics").getJSONObject(0).getString("reasonCode"));
                Assertions.assertFalse(historical.getJSONArray("nextActions").contains("abandon"));
            }
            Assertions.assertTrue(env.manager.get("app", current.getString("sessionId"), env.base.user).getBooleanValue("sourceAvailable"));
            Assertions.assertEquals("COMPLETED", env.sessions.getObjectById(completedId).getSessionState());
            Assertions.assertEquals(2, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            env.base.assertCounters(3, 7); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    @Test
    void missingSourceRejectsFrozenDesignWithoutAcceptingAnOperationAndStillAllowsExplicitAbandon() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject session = env.manager.create("app", env.create("lost-design-source"), env.base.user); String id = session.getString("sessionId");
            JSONObject plan = env.manager.designPlan("app", id, env.designPlan(session), env.base.user);
            String revision = env.sessions.getObjectById(id).getSessionRevision().toString(); Files.delete(sourcePath(env, id));
            ObjectException failure = Assertions.assertThrows(ObjectException.class, () -> env.manager.design("app", id, env.write(plan, "missing-source-design"), env.base.user));
            Assertions.assertEquals(I18nSupport.getMessage("error.project_import_session.source_unavailable", I18nSupport.getMessage("error.project_artifact.missing")), failure.getMessage());
            JSONObject unavailable = env.manager.get("app", id, env.base.user);
            Assertions.assertTrue(unavailable.getJSONArray("nextActions").contains("abandon"));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.designPlan("app", id, env.designPlan(unavailable), env.base.user));
            Assertions.assertEquals(revision, env.sessions.getObjectById(id).getSessionRevision().toString());
            Assertions.assertEquals(0, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Assertions.assertEquals("ABANDONED", env.manager.abandon("app", id, JSONObject.of("expectedSessionRevision", revision), env.base.user).getString("state"));
            env.base.assertCounters(3, 7); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    @Test
    void missingSourceRejectsSchemaVerificationAndContentImportDespiteAnExistingFrozenContentPlan() throws Exception {
        Environment env = new Environment(storage); env.wireImport();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject session = env.manager.create("app", env.create("lost-content-source"), env.base.user); String id = session.getString("sessionId");
            JSONObject design = env.manager.designPlan("app", id, env.designPlan(session), env.base.user);
            JSONObject prepared = env.manager.design("app", id, env.write(design, "prepared-design"), env.base.user);
            String operationId = prepared.getJSONObject("operation").getString("operationId");
            JSONObject plan = env.manager.importPlan("app", id, contentPlan(), env.base.user);
            String revision = env.sessions.getObjectById(id).getSessionRevision().toString(); Files.delete(sourcePath(env, id));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.verify("app", id, JSONObject.of("idempotencyKey", "missing-source-verify"), env.base.user));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.importPlan("app", id, contentPlan(), env.base.user));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", id, env.write(plan, "missing-source-content"), env.base.user));
            Assertions.assertEquals(revision, env.sessions.getObjectById(id).getSessionRevision().toString());
            Assertions.assertEquals(1, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Assertions.assertEquals("ABANDONED", env.manager.abandon("app", id, JSONObject.of("expectedSessionRevision", revision), env.base.user).getString("state"));
            ObjectException operationFailure = new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Original operation cannot be checked");
            Mockito.doThrow(operationFailure).when(env.operations).getOperation("app", operationId, env.base.user);
            Assertions.assertSame(operationFailure, Assertions.assertThrows(ObjectException.class, () -> env.manager.get("app", id, env.base.user)), "Operation failures must not be downgraded into a source diagnostic");
            env.base.assertCounters(3, 7); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    @Test
    void invalidSourceIsDiagnosedButArtifactPermissionAndProgrammingFailuresStillPropagate() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject session = env.manager.create("app", env.create("invalid-source"), env.base.user); String id = session.getString("sessionId");
            Files.write(sourcePath(env, id), new byte[]{1, 2, 3});
            JSONObject invalid = env.manager.get("app", id, env.base.user);
            Assertions.assertFalse(invalid.getBooleanValue("sourceAvailable"));
            Assertions.assertEquals("INVALID", invalid.getJSONArray("diagnostics").getJSONObject(0).getString("reasonCode"));
            ProjectVersionArtifactManager artifacts = Mockito.mock(ProjectVersionArtifactManager.class);
            ReflectionTestUtils.setField(env.manager, "artifacts", artifacts);
            ObjectException forbidden = new ObjectException(403, "Forbidden");
            Mockito.doThrow(forbidden).when(artifacts).read(Mockito.anyString(), Mockito.anyString());
            Assertions.assertSame(forbidden, Assertions.assertThrows(ObjectException.class, () -> env.manager.get("app", id, env.base.user)));
            IllegalStateException bug = new IllegalStateException("Unexpected artifact implementation failure");
            Mockito.doThrow(bug).when(artifacts).read(Mockito.anyString(), Mockito.anyString());
            Assertions.assertSame(bug, Assertions.assertThrows(IllegalStateException.class, () -> env.manager.get("app", id, env.base.user)));
            ProjectArchivePackage original = env.exchange.uploadedArchive("app", "upload", env.base.user);
            Map<String, byte[]> brokenPreview = new java.util.HashMap<>(original.files());
            brokenPreview.put(".locode/workspace-nodes.json", new byte[]{123});
            Mockito.doReturn(new ProjectArchivePackage(original.manifest(), brokenPreview)).when(artifacts).read(Mockito.anyString(), Mockito.anyString());
            Assertions.assertThrows(ObjectException.class, () -> env.manager.get("app", id, env.base.user), "Preview validation failures remain outside the artifact read catch");
            env.base.assertCounters(3, 7); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    private Path sourcePath(Environment env, String id) {
        return storage.resolve("project-version-artifacts").resolve(env.sessions.getObjectById(id).getArtifactKey());
    }

    private static JSONObject contentPlan() {
        return JSONObject.of("moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(), "confirmedUpdateKeys", new JSONArray(), "expectedRevision", "3", "expectedGeneration", "7");
    }

    @Test
    void completeNoTableSessionUsesTheExistingFrozenImportAndReturnsOnlyOriginalReceiptOnReplay() throws Exception {
        Environment env = new Environment(storage); env.wireImport();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject source = env.manager.create("app", env.create("full-session"), env.base.user); String id = source.getString("sessionId");
            JSONObject design = env.manager.designPlan("app", id, env.designPlan(source), env.base.user);
            Assertions.assertEquals("METADATA_VERIFIED", env.manager.design("app", id, env.write(design, "full-design"), env.base.user).getString("state"));
            JSONObject plan = env.manager.importPlan("app", id, JSONObject.of("moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(),
                    "confirmedUpdateKeys", new JSONArray(), "expectedRevision", "3", "expectedGeneration", "7"), env.base.user);
            Assertions.assertTrue(plan.getBooleanValue("canExecute"));
            JSONObject retention = plan.getJSONObject("retention");
            Assertions.assertEquals(JSONObject.of("TARGET_CONFIG", 1, "EXISTING_RESOURCE", 0, "SOURCE_CONTEXT", 0), retention.getJSONObject("counts"));
            Assertions.assertEquals(1, retention.getJSONArray("objects").size());
            Assertions.assertEquals(retention, env.manager.get("app", id, env.base.user).getJSONObject("importReport").getJSONObject("retention"));
            JSONObject command = env.write(plan, "full-import"), completed = env.manager.execute("app", id, command, env.base.user);
            Assertions.assertEquals("COMPLETED", completed.getString("state")); Assertions.assertEquals("SUCCEEDED", completed.getJSONObject("operation").getString("state"));
            Assertions.assertFalse(completed.getJSONObject("operation").getBooleanValue("changed"));
            JSONObject operationResult = completed.getJSONObject("operation").getJSONObject("result");
            Assertions.assertEquals(JSONObject.of("counts", retention.getJSONObject("counts")), operationResult.getJSONObject("retention"));
            Assertions.assertEquals(id, operationResult.getString("sessionId"));
            Assertions.assertEquals(retention, completed.getJSONObject("importReport").getJSONObject("retention"));
            Assertions.assertFalse(env.journal.getObjectById(completed.getJSONObject("operation").getString("operationId")).getResultJson().getJSONObject("retention").containsKey("objects"));
            JSONObject replay = env.manager.execute("app", id, command, env.base.user);
            Assertions.assertEquals(completed.getJSONObject("operation").getString("operationId"), replay.getJSONObject("operation").getString("operationId"));
            Assertions.assertEquals(operationResult.getJSONObject("retention"), replay.getJSONObject("operation").getJSONObject("result").getJSONObject("retention"));
            Files.delete(sourcePath(env, id));
            Assertions.assertEquals(retention, env.manager.get("app", id, env.base.user).getJSONObject("importReport").getJSONObject("retention"),
                    "The durable report remains available without rereading the missing source archive");
            Assertions.assertEquals(2, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            env.base.assertCounters(3, 7); Assertions.assertEquals(0, env.base.designCount()); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    @Test
    void confirmingMappingOnlyReprepareInvalidatesOldContentPlanEvenWithoutProjectWrites() throws Exception {
        Environment env = new Environment(storage); env.wireImport();
        ApplicationInfo source = new ApplicationInfo(); source.setApplicationId("source"); source.setTopUnit("tenant"); source.setProjectIdentity("S".repeat(22)); source.setProjectRevision(1L);
        var definitions = List.of(
                new SnapshotDefinition("application", JSONObject.of("applicationId", "source"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "source", "appName", "Source")),
                new SnapshotDefinition("service", JSONObject.of("serviceId", "source-db"), "CURRENT", null, null, "TENANT", JSONObject.of("serviceId", "source-db", "serviceName", "Source database", "serviceType", "D", "topUnit", "tenant")));
        var archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, new JSONObject(), definitions, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.CURRENT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
        Mockito.when(env.exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenReturn(archive);
        DataServiceDao services = Mockito.mock(DataServiceDao.class); ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class);
        var associations = new java.util.ArrayList<ApplicationResources>();
        for (String id : List.of("first-db", "second-db")) {
            DataService service = new DataService(); service.setServiceId(id); service.setServiceType("D"); service.setTopUnit("tenant");
            Mockito.when(services.getObjectById(id)).thenReturn(service);
            ApplicationResources association = new ApplicationResources(); association.setResourceId(id); associations.add(association);
        }
        Mockito.when(permissions.listApplicationResources("app", "1", null)).thenReturn(associations);
        ReflectionTestUtils.setField(env.manager, "services", services); ReflectionTestUtils.setField(env.manager, "resourcePermissions", permissions);
        Object planner = ReflectionTestUtils.getField(env.manager, "plans");
        ProjectImportBindingVerifier verifier = (ProjectImportBindingVerifier) ReflectionTestUtils.getField(planner, "verifier");
        Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenAnswer(call -> {
            ApplicationInfo target = call.getArgument(0);
            Map<net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey, ProjectImportBindingVerifier.BindingProof> proofs = new java.util.LinkedHashMap<>();
            for (var binding : call.<List<net.locode.platform.application.dto.ProjectImportBindingIndex.Binding>>getArgument(3))
                proofs.put(binding.source(), new ProjectImportBindingVerifier.BindingProof(binding.target(), target.getTopUnit(), target.getApplicationId(), target.getProjectIdentity(), true, true, true, true, false, "a".repeat(64), "W"));
            return proofs;
        });
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject session = env.manager.create("app", env.create("mapping-only"), env.base.user); String id = session.getString("sessionId");
            JSONObject command = env.designPlan(session);
            command.put("databaseMappings", JSONArray.of(JSONObject.of("sourceServiceId", "source-db", "targetServiceId", "first-db")));
            JSONObject firstDesign = env.manager.designPlan("app", id, command, env.base.user);
            env.manager.design("app", id, env.write(firstDesign, "first-mapping"), env.base.user);
            JSONObject oldPlan = env.manager.importPlan("app", id, contentPlan(), env.base.user);
            Assertions.assertTrue(oldPlan.getBooleanValue("canExecute"));
            command = env.designPlan(env.manager.get("app", id, env.base.user));
            command.put("databaseMappings", JSONArray.of(JSONObject.of("sourceServiceId", "source-db", "targetServiceId", "second-db")));
            JSONObject secondDesign = env.manager.designPlan("app", id, command, env.base.user);
            ApplicationImportSession previewed = env.sessions.getObjectById(id);
            Assertions.assertEquals("first-db", previewed.getContextJson().getJSONArray("databaseMappings").getJSONObject(0).getString("targetServiceId"));
            Assertions.assertEquals(oldPlan.getString("planId"), previewed.getPlanJson().getJSONObject("import").getString("planId"), "A cancellable design preview has not applied a mapping change");
            JSONObject prepared = env.manager.design("app", id, env.write(secondDesign, "second-mapping"), env.base.user);
            Assertions.assertEquals("METADATA_VERIFIED", prepared.getString("state"));
            Assertions.assertEquals("second-db", prepared.getJSONArray("databaseMappings").getJSONObject(0).getString("targetServiceId"));
            Assertions.assertFalse(env.sessions.getObjectById(id).getPlanJson().containsKey("import"));
            Assertions.assertFalse(prepared.containsKey("importReport"));
            env.base.assertCounters(3, 7);
            Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", id, env.write(oldPlan, "outdated-content"), env.base.user));
            Assertions.assertEquals(2, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class), "No content operation was accepted from the obsolete mapping");
            JSONObject refreshed = env.manager.importPlan("app", id, contentPlan(), env.base.user);
            Assertions.assertTrue(refreshed.getBooleanValue("canExecute"));
            Assertions.assertEquals("second-db", refreshed.getJSONArray("bindings").getJSONObject(0).getJSONObject("target").getJSONObject("key").getString("serviceId"));
            Mockito.verifyNoInteractions(env.drafts, env.metadata); env.base.assertCounters(3, 7);
        }
    }

    @Test
    void noTableDesignReceiptRecoveryDoesNotReplayDomainWritesAndCanBeAbandonedAfterRestart() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject session = env.manager.create("app", env.create("create-key"), env.base.user);
            String id = session.getString("sessionId"); JSONObject plan = env.manager.designPlan("app", id, env.designPlan(session), env.base.user);
            // Lose only success acknowledgement after the domain/session/DB_APPLIED transaction committed.
            Mockito.doThrow(new IllegalStateException("Synthetic receipt interruption"))
                    .doAnswer(call -> env.realOperations.markSucceeded(call.getArgument(0), call.getArgument(1), call.getArgument(2), call.getArgument(3), call.getArgument(4)))
                    .when(env.operations).markSucceeded(Mockito.eq("app"), Mockito.anyString(), Mockito.eq(ApplicationVersionOperation.Phase.DB_APPLIED), Mockito.any(), Mockito.any());
            JSONObject interrupted = env.manager.design("app", id, env.write(plan, "design-key"), env.base.user);
            JSONObject operation = interrupted.getJSONObject("operation"); String operationId = operation.getString("operationId");
            Assertions.assertEquals("METADATA_VERIFIED", interrupted.getString("state")); Assertions.assertEquals("NEEDS_REVIEW", operation.getString("state"));
            Assertions.assertTrue(operation.getBooleanValue("dbApplied")); Assertions.assertFalse(operation.getBooleanValue("changed"));
            Assertions.assertEquals("IMPORT_DESIGN", operation.getString("stage")); Assertions.assertEquals("7", operation.getString("appliedGeneration"));
            String committedSessionRevision = interrupted.getString("sessionRevision");
            env.base.assertCounters(3L, 7L); Assertions.assertEquals(0, env.base.designCount());
            // A new manager has no upload or in-memory plan cache to depend on.
            ProjectImportSessionManagerImpl restarted = env.manager();
            Mockito.when(env.exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenThrow(new IllegalStateException("Upload expired"));
            JSONObject recovered = restarted.retryDesign("app", operationId, env.base.user);
            Assertions.assertEquals("SUCCEEDED", recovered.getJSONObject("operation").getString("state"));
            Assertions.assertEquals(committedSessionRevision, recovered.getString("sessionRevision"));
            Assertions.assertEquals(1, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Mockito.verifyNoInteractions(env.drafts, env.metadata);
            JSONObject verified = restarted.verify("app", id, JSONObject.of("idempotencyKey", "verify-key"), env.base.user);
            Assertions.assertEquals("METADATA_VERIFIED", verified.getString("state"));
            JSONObject abandoned = restarted.abandon("app", id, JSONObject.of("expectedSessionRevision", verified.getString("sessionRevision")), env.base.user);
            Assertions.assertEquals("ABANDONED", abandoned.getString("state")); Assertions.assertTrue(abandoned.getBooleanValue("abandonmentVerified"));
            Assertions.assertEquals(operationId, abandoned.getString("abandonedOperationId"));
            Assertions.assertEquals("ABANDONED", restarted.create("app", env.create("create-key"), env.base.user).getString("state"), "Original creation key is resolved before consulting an expired upload");
            env.base.assertCounters(3L, 7L); Assertions.assertEquals(0, env.base.designCount());
        }
    }

    @Test
    void abandonLocksTheOriginalOperationBeforeRetryCanChangeItsState() throws Exception {
        Environment env = new Environment(storage); String id, operationId, revision;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject session = env.manager.create("app", env.create("race"), env.base.user); id = session.getString("sessionId");
            env.manager.designPlan("app", id, env.designPlan(session), env.base.user);
            operationId = env.base.transaction.execute(status -> {
                var accepted = env.realOperations.beginInTransaction("app", ApplicationVersionOperation.Type.IMPORT, "race-original", "b".repeat(64), "3", "7",
                        JSONObject.of("sessionId", id, "stage", "IMPORT_DESIGN", "designPlan", env.sessions.getObjectById(id).getPlanJson().getJSONObject("design")), env.base.user);
                ApplicationImportSession row = env.sessions.lock(id); row.getContextJson().put("activeOperationId", accepted.operation().getOperationId()); row.getContextJson().put("activeStage", "IMPORT_DESIGN"); env.sessions.advance(row, row.getSessionRevision()); return accepted.operation().getOperationId();
            });
            env.base.jdbc.update("update F_APPLICATION_VERSION_OPERATION set OPERATION_STATE='FAILED' where OPERATION_ID=?", operationId);
            revision = env.manager.get("app", id, env.base.user).getString("sessionRevision");
        }
        CountDownLatch locked = new CountDownLatch(1), retryReached = new CountDownLatch(1), continueAbandon = new CountDownLatch(1); ApplicationVersionOperationDao observed = Mockito.spy(env.journal);
        Mockito.doAnswer(call -> {
            ApplicationVersionOperation original = (ApplicationVersionOperation) call.callRealMethod();
            locked.countDown(); if (!continueAbandon.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("Test latch timed out"); return original;
        }).when(observed).findForUpdate(operationId);
        Mockito.doAnswer(call -> { retryReached.countDown(); return env.realOperations.retry(call.getArgument(0), call.getArgument(1), call.getArgument(2), call.getArgument(3)); })
                .when(env.operations).retry(Mockito.eq("app"), Mockito.eq(operationId), Mockito.eq(ApplicationVersionOperation.Phase.PREPARED), Mockito.any());
        ReflectionTestUtils.setField(env.manager, "operationDao", observed);
        Object operationManager = AopTestUtils.getTargetObject(env.realOperations);
        ReflectionTestUtils.setField(operationManager, "operationDao", observed);
        var workers = Executors.newFixedThreadPool(2);
        try {
            var abandon = workers.submit(() -> { try (var security = Mockito.mockStatic(SecurityMetadata.class)) { return env.manager.abandon("app", id, JSONObject.of("expectedSessionRevision", revision), env.base.user); } });
            Assertions.assertTrue(locked.await(5, TimeUnit.SECONDS));
            var retry = workers.submit(() -> { try (var security = Mockito.mockStatic(SecurityMetadata.class)) { return env.manager.retryDesign("app", operationId, env.base.user); } });
            Assertions.assertTrue(retryReached.await(5, TimeUnit.SECONDS));
            Assertions.assertThrows(TimeoutException.class, () -> retry.get(200, TimeUnit.MILLISECONDS), "Retry must wait for the same original operation row held by abandon");
            continueAbandon.countDown(); Assertions.assertEquals("ABANDONED", abandon.get(5, TimeUnit.SECONDS).getString("state"));
            JSONObject result = retry.get(5, TimeUnit.SECONDS);
            Assertions.assertEquals("ABANDONED", result.getString("state")); Assertions.assertFalse(result.getJSONObject("operation").getBooleanValue("dbApplied"));
            env.base.assertCounters(3, 7); Assertions.assertEquals(0, env.base.designCount()); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        } finally { continueAbandon.countDown(); workers.shutdownNow(); }
    }

    @Test
    void unknownOriginalOperationBlocksAbandonAndNewSessionIntentUntilOriginalRecovery() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject first = env.manager.create("app", env.create("first"), env.base.user), second = env.manager.create("app", env.create("second"), env.base.user);
            JSONObject firstPlan = env.manager.designPlan("app", first.getString("sessionId"), env.designPlan(first), env.base.user);
            JSONObject secondPlan = env.manager.designPlan("app", second.getString("sessionId"), env.designPlan(second), env.base.user);
            String operationId = env.base.transaction.execute(status -> {
                var accepted = env.realOperations.beginInTransaction("app", ApplicationVersionOperation.Type.IMPORT, "unknown-stage", "a".repeat(64), "3", "7",
                        JSONObject.of("sessionId", first.getString("sessionId"), "stage", "IMPORT_DESIGN", "designPlan", env.sessions.getObjectById(first.getString("sessionId")).getPlanJson().getJSONObject("design")), env.base.user);
                ApplicationImportSession row = env.sessions.lock(first.getString("sessionId")); row.getContextJson().put("activeOperationId", accepted.operation().getOperationId()); row.getContextJson().put("activeStage", "IMPORT_DESIGN");
                Assertions.assertEquals(1, env.sessions.advance(row, row.getSessionRevision())); return accepted.operation().getOperationId();
            });
            env.base.jdbc.update("update F_APPLICATION_VERSION_OPERATION set OPERATION_STATE='NEEDS_REVIEW' where OPERATION_ID=?", operationId);
            Path originalSource = sourcePath(env, first.getString("sessionId")); byte[] frozenBytes = Files.readAllBytes(originalSource); Files.delete(originalSource);
            JSONObject pending = env.manager.get("app", first.getString("sessionId"), env.base.user);
            Assertions.assertFalse(pending.getBooleanValue("sourceAvailable"));
            Assertions.assertTrue(pending.getJSONArray("nextActions").contains("query-operation"));
            Assertions.assertFalse(pending.getJSONArray("nextActions").contains("abandon"));
            Assertions.assertEquals(2, env.manager.list("app", null, env.base.user).size());
            Assertions.assertThrows(ObjectException.class, () -> env.manager.abandon("app", first.getString("sessionId"), JSONObject.of("expectedSessionRevision", pending.getString("sessionRevision")), env.base.user));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.design("app", second.getString("sessionId"), env.write(secondPlan, "new-key-bypass"), env.base.user));
            Assertions.assertEquals(1, env.base.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Files.write(originalSource, frozenBytes);
            JSONObject recovered = env.manager.retryDesign("app", operationId, env.base.user);
            Assertions.assertEquals("SUCCEEDED", recovered.getJSONObject("operation").getString("state"));
            Assertions.assertEquals("SOURCE_FROZEN", env.manager.get("app", second.getString("sessionId"), env.base.user).getString("state"));
            env.base.assertCounters(3L, 7L); Mockito.verifyNoInteractions(env.drafts, env.metadata);
        }
    }

    private static final class Environment {
        final ProjectWriteGateManagerH2Test.Environment base = new ProjectWriteGateManagerH2Test.Environment();
        final ApplicationImportSessionDao sessions = new ApplicationImportSessionDao();
        final ApplicationVersionOperationDao journal = new ApplicationVersionOperationDao();
        final ProjectExchangeManager exchange = Mockito.mock(ProjectExchangeManager.class);
        final TableStructDao drafts = Mockito.mock(TableStructDao.class);
        final MetaDataManager metadata = Mockito.mock(MetaDataManager.class);
        final ApplicationVersionOperationManager realOperations, operations;
        final ProjectVersionArtifactManager artifacts;
        final ProjectImportSessionManagerImpl manager;
        Environment(Path storage) throws Exception {
            ProjectWriteGateManagerH2Test.schema(base.jdbc, ApplicationImportSession.class); ProjectWriteGateManagerH2Test.schema(base.jdbc, ApplicationVersionOperation.class);
            base.jdbc.execute("create unique index UK_SESSION_CREATION on F_APPLICATION_IMPORT_SESSION(APPLICATION_ID,PROJECT_IDENTITY,CREATOR,IDEMPOTENCY_KEY)");
            base.jdbc.execute("create unique index UK_JOURNAL_KEY on F_APPLICATION_VERSION_OPERATION(TOP_UNIT,APPLICATION_ID,IDEMPOTENCY_KEY)");
            sessions.setDataSource(base.applications.getDataSource()); journal.setDataSource(base.applications.getDataSource());
            ApplicationVersionOperationManagerImpl journalManager = new ApplicationVersionOperationManagerImpl(); ReflectionTestUtils.setField(journalManager, "applicationInfoDao", base.applications); ReflectionTestUtils.setField(journalManager, "operationDao", journal);
            ProxyFactory proxy = new ProxyFactory(journalManager); proxy.setInterfaces(ApplicationVersionOperationManager.class); proxy.addAdvice(new TransactionInterceptor(base.transactions, new AnnotationTransactionAttributeSource()));
            realOperations = (ApplicationVersionOperationManager) proxy.getProxy(); operations = Mockito.mock(ApplicationVersionOperationManager.class, AdditionalAnswers.delegatesTo(realOperations));
            ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig appConfig = new ApplicationProperties.AppConfig(); appConfig.setRepoDir(storage.toString()); properties.setApp(appConfig); artifacts = new ProjectVersionArtifactManagerImpl(properties);
            ApplicationInfo source = new ApplicationInfo(); source.setApplicationId("source"); source.setTopUnit("tenant"); source.setProjectIdentity("S".repeat(22)); source.setProjectRevision(1L);
            var definition = new SnapshotDefinition("application", JSONObject.of("applicationId", "source"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "source", "appName", "source", "topUnit", "tenant"));
            ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, new JSONObject(), List.of(definition), new JSONArray()), new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.CURRENT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
            Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenReturn(archive); manager = manager();
        }
        ProjectImportSessionManagerImpl manager() {
            ProjectImportSessionManagerImpl value = new ProjectImportSessionManagerImpl();
            ReflectionTestUtils.setField(value, "sessions", sessions); ReflectionTestUtils.setField(value, "operationDao", journal); ReflectionTestUtils.setField(value, "applications", base.applications);
            ReflectionTestUtils.setField(value, "operations", operations); ReflectionTestUtils.setField(value, "transactions", base.transactions); ReflectionTestUtils.setField(value, "gate", base.gate);
            ReflectionTestUtils.setField(value, "workspace", base.workspace); ReflectionTestUtils.setField(value, "artifacts", artifacts); ReflectionTestUtils.setField(value, "exchange", exchange);
            ProjectImportErPreparationManager er = Mockito.mock(ProjectImportErPreparationManager.class);
            Mockito.when(er.plan(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any())).thenReturn(JSONObject.of("identities", new JSONArray(), "documents", new JSONArray()));
            Mockito.when(er.apply(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any())).thenReturn(new JSONArray());
            ReflectionTestUtils.setField(value, "erPreparation", er);
            ProjectImportPublicationRunner publication = new ProjectImportPublicationRunner();
            ReflectionTestUtils.setField(publication, "applications", base.applications); ReflectionTestUtils.setField(publication, "sessions", sessions);
            ReflectionTestUtils.setField(publication, "transactions", base.transactions); ReflectionTestUtils.setField(publication, "mappings", Mockito.mock(ApplicationImportMappingDao.class));
            ReflectionTestUtils.setField(value, "publications", publication);
            ReflectionTestUtils.setField(value, "snapshots", new ProjectSnapshotManagerImpl()); ReflectionTestUtils.setField(value, "drafts", drafts); ReflectionTestUtils.setField(value, "metadata", metadata); return value;
        }
        void wireImport() {
            ProjectImportMappingManager mappings = Mockito.mock(ProjectImportMappingManager.class); ProjectImportNativeTargetLoader targets = Mockito.mock(ProjectImportNativeTargetLoader.class);
            ProjectImportBindingVerifier verifier = Mockito.mock(ProjectImportBindingVerifier.class);
            Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenReturn(Map.of());
            Mockito.when(verifier.lockForImport(Mockito.any(), Mockito.anyList(), Mockito.anyList(), Mockito.anyList())).thenReturn(verifier);
            ProjectImportReferenceManagerImpl references = new ProjectImportReferenceManagerImpl(); ReflectionTestUtils.setField(references, "applicationInfoDao", base.applications);
            ProjectImportPlanManagerImpl plans = new ProjectImportPlanManagerImpl(); ReflectionTestUtils.setField(plans, "applications", base.applications);
            ReflectionTestUtils.setField(plans, "snapshots", new ProjectSnapshotManagerImpl()); ReflectionTestUtils.setField(plans, "mappings", mappings);
            ReflectionTestUtils.setField(plans, "targets", targets);
            ProjectImportIdentityResolver identities = new ProjectImportIdentityResolver(); ReflectionTestUtils.setField(identities, "targets", targets);
            ReflectionTestUtils.setField(plans, "identities", identities); ReflectionTestUtils.setField(plans, "workspace", base.workspace); ReflectionTestUtils.setField(plans, "verifier", verifier); ReflectionTestUtils.setField(plans, "references", references);
            ProjectImportApplyManagerImpl apply = new ProjectImportApplyManagerImpl(); ReflectionTestUtils.setField(apply, "applications", base.applications);
            ReflectionTestUtils.setField(apply, "staticAssets", Mockito.mock(ProjectStaticAssets.class));
            ReflectionTestUtils.setField(apply, "gate", base.gate); ReflectionTestUtils.setField(apply, "operations", operations); ReflectionTestUtils.setField(apply, "references", references);
            ReflectionTestUtils.setField(apply, "verifier", verifier); ReflectionTestUtils.setField(apply, "targets", targets); ReflectionTestUtils.setField(apply, "mappings", mappings);
            ReflectionTestUtils.setField(apply, "drafts", Mockito.mock(ProjectImportDraftWriter.class));
            ProxyFactory proxy = new ProxyFactory(apply); proxy.setInterfaces(ProjectImportApplyManager.class); proxy.addAdvice(new TransactionInterceptor(base.transactions, new AnnotationTransactionAttributeSource()));
            ProjectImportManagerImpl imports = new ProjectImportManagerImpl(); ReflectionTestUtils.setField(imports, "plans", plans); ReflectionTestUtils.setField(imports, "applyManager", proxy.getProxy());
            ReflectionTestUtils.setField(imports, "artifacts", artifacts); ReflectionTestUtils.setField(imports, "operations", operations);
            @SuppressWarnings("unchecked") org.springframework.beans.factory.ObjectProvider<ProjectImportSessionManager> provider = Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
            Mockito.when(provider.getObject()).thenReturn(manager); ReflectionTestUtils.setField(imports, "sessions", provider);
            ReflectionTestUtils.setField(apply, "sessions", provider);
            ReflectionTestUtils.setField(manager, "plans", plans); ReflectionTestUtils.setField(manager, "imports", imports);
        }
        JSONObject create(String key) { return JSONObject.of("uploadId", "upload", "selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()), "targetDirectoryId", null, "idempotencyKey", key); }
        JSONObject designPlan(JSONObject session) { return JSONObject.of("databaseMappings", new JSONArray(), "tableChoices", new JSONArray(), "expectedSessionRevision", session.getString("sessionRevision"), "expectedRevision", "3", "expectedGeneration", "7"); }
        JSONObject write(JSONObject plan, String key) { return JSONObject.of("planId", plan.getString("planId"), "fingerprint", plan.getString("fingerprint"), "expectedRevision", plan.getString("expectedRevision"), "expectedGeneration", plan.getString("expectedGeneration"), "idempotencyKey", key); }
    }
}
