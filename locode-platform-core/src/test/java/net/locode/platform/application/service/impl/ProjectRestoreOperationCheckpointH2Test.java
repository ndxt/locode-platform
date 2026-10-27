package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

/** Actual journal CLOB/SQL CAS and platform rollback with compact immutable native evidence. */
class ProjectRestoreOperationCheckpointH2Test {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void releaseProofCannotReplaceTheAppliedProjectionReceiptAndOriginalOperationCanCompleteOnRetry(boolean remote) {
        DriverManagerDataSource data = new DriverManagerDataSource("jdbc:h2:mem:restore_release_receipt_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        JdbcTemplate jdbc = new JdbcTemplate(data);
        ProjectWriteGateManagerH2Test.schema(jdbc, ApplicationInfo.class); ProjectWriteGateManagerH2Test.schema(jdbc, ApplicationVersionOperation.class);
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('app','tenant','T','ABCDEFGHIJKLMNOPQRSTUV',3,7)");
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(data);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(data);
        ApplicationVersionOperationManagerImpl journal = new ApplicationVersionOperationManagerImpl();
        ReflectionTestUtils.setField(journal, "applicationInfoDao", applications); ReflectionTestUtils.setField(journal, "operationDao", operations);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(data); TransactionTemplate transaction = new TransactionTemplate(transactions);
        ProxyFactory proxy = new ProxyFactory(journal); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager manager = (ApplicationVersionOperationManager) proxy.getProxy();
        UserInfo user = new UserInfo(); user.setUserCode("original-author");
        ProjectArchivePackage releaseBody = ProjectRestoreAppliedArchiveSupportTest.archive("app", "tenant", "ABCDEFGHIJKLMNOPQRSTUV", 1, "Original RELEASE body");
        JSONObject releaseManifest = releaseBody.manifest(); releaseManifest.put("snapshotType", "RELEASE");
        ProjectArchivePackage release = ProjectArchiveIO.prepare(new ProjectArchivePackage(releaseManifest, releaseBody.files()));
        ProjectArchivePackage projected = ProjectRestoreAppliedArchiveSupportTest.archive("app", "tenant", "ABCDEFGHIJKLMNOPQRSTUV", 3, "Projected DRAFT body");
        ProjectArchivePackage actualApplied = ProjectRestoreAppliedArchiveSupportTest.archive("app", "tenant", "ABCDEFGHIJKLMNOPQRSTUV", 4, "Committed DRAFT body");
        String releaseDigest = release.manifest().getString("contentDigest"), projectedDigest = projected.manifest().getString("contentDigest"),
                appliedDigest = actualApplied.manifest().getString("contentDigest"), commit = "c".repeat(40);
        Assertions.assertNotEquals(releaseDigest, projectedDigest); Assertions.assertNotEquals(projectedDigest, appliedDigest); Assertions.assertNotEquals(releaseDigest, appliedDigest);
        JSONObject frozen = JSONObject.of("sourceType", "RELEASE", "enabled", remote, "contentDigest", projectedDigest,
                "sourceContentDigest", releaseDigest, "projectedContentDigest", projectedDigest);
        JSONObject receipt = JSONObject.of("changed", true, "appliedRevision", "4", "appliedGeneration", "8", "generation", "8",
                "sourceContentDigest", projectedDigest, "restoreContentDigest", appliedDigest, "counts", JSONObject.of("UPDATE", 1));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String id = manager.begin("app", ApplicationVersionOperation.Type.RESTORE, "release-receipt", "b".repeat(64), "3", "7", frozen, user).operation().getOperationId();
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY, null,
                    "ops/" + id + "/restore-source.zip", "ops/" + id + "/protection.zip", projectedDigest, user);
            transaction.executeWithoutResult(status -> {
                applications.getApplicationForUpdate("app"); jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=4,GENERATION=8 where APPLICATION_ID='app'");
                JSONObject checkpoint = ProjectRestoreAppliedArchiveSupport.checkpoint(actualApplied); checkpoint.put("sourceContentDigest", projectedDigest);
                manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, checkpoint, receipt, user);
            });
            ApplicationVersionOperation applied = operations.getObjectById(id);
            byte[] originalInput = ProjectArchiveSupport.canonicalBytes(applied.getFrozenInputJson()), originalReceipt = ProjectArchiveSupport.canonicalBytes(applied.getResultJson()),
                    originalArchive = ProjectArchiveSupport.canonicalBytes(applied.getCheckpointJson().get(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD));
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED,
                    JSONObject.of("commitId", commit), null, null, null, user);
            if (remote) {
                manager.recordPhase("app", id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                        JSONObject.of("remoteCommitId", commit), null, null, null, user);
                manager.recordPhase("app", id, ApplicationVersionOperation.Phase.BRANCH_PUSHED, ApplicationVersionOperation.Phase.REMOTE_VERIFIED,
                        JSONObject.of("remoteVerified", true), null, null, null, user);
            }
            ApplicationVersionOperation.Phase phase = remote ? ApplicationVersionOperation.Phase.REMOTE_VERIFIED : ApplicationVersionOperation.Phase.LOCAL_COMMITTED;
            JSONObject completion = JSONObject.of("commitId", commit, "sourceType", "RELEASE", "sourceContentDigest", releaseDigest,
                    "projectedContentDigest", projectedDigest, "restoreContentDigest", appliedDigest, "syncStatus", remote ? "REMOTE_VERIFIED" : "LOCAL_ONLY");
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> manager.markSucceeded("app", id, phase, completion, user));
            ApplicationVersionOperation rejected = operations.getObjectById(id);
            Assertions.assertEquals(ApplicationVersionOperation.State.RUNNING, rejected.getState()); Assertions.assertEquals(phase, rejected.getPhase());
            Assertions.assertArrayEquals(originalReceipt, ProjectArchiveSupport.canonicalBytes(rejected.getResultJson()));
            manager.markNeedsReview("app", id, phase, "DB_APPLIED_GIT_PENDING", "Completion evidence needs review", user);
            Assertions.assertEquals(id, manager.retry("app", id, phase, user).getOperationId());
            completion.put("sourceContentDigest", projectedDigest); completion.put("releaseSourceContentDigest", releaseDigest);
            manager.markSucceeded("app", id, phase, completion, user);
            ApplicationVersionOperation completed = operations.getObjectById(id);
            Assertions.assertEquals(id, completed.getOperationId()); Assertions.assertEquals(ApplicationVersionOperation.State.SUCCEEDED, completed.getState());
            Assertions.assertEquals(ApplicationVersionOperation.Phase.COMPLETED, completed.getPhase());
            Assertions.assertArrayEquals(originalInput, ProjectArchiveSupport.canonicalBytes(completed.getFrozenInputJson()));
            Assertions.assertArrayEquals(originalArchive, ProjectArchiveSupport.canonicalBytes(completed.getCheckpointJson().get(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD)));
            for (String field : receipt.keySet()) Assertions.assertArrayEquals(ProjectArchiveSupport.canonicalBytes(receipt.get(field)), ProjectArchiveSupport.canonicalBytes(completed.getResultJson().get(field)), field);
            Assertions.assertTrue(completed.getCheckpointJson().getBooleanValue("dbApplied"));
            Assertions.assertEquals(projectedDigest, completed.getCheckpointJson().getString("sourceContentDigest"));
            Assertions.assertEquals(commit, completed.getCheckpointJson().getString("commitId"));
            Assertions.assertEquals(appliedDigest, ProjectRestoreAppliedArchiveSupport.read(completed).manifest().getString("contentDigest"));
            Assertions.assertEquals(projectedDigest, completed.getContentDigest()); Assertions.assertEquals(applied.getArtifactKey(), completed.getArtifactKey());
            Assertions.assertEquals(applied.getProtectionArtifactKey(), completed.getProtectionArtifactKey());
            Assertions.assertEquals(4L, applications.getObjectById("app").getProjectRevision()); Assertions.assertEquals(8L, applications.getObjectById("app").getGeneration());
            JSONObject publicReceipt = manager.getOperation("app", id, user);
            Assertions.assertTrue(publicReceipt.getBooleanValue("dbApplied"));
            Assertions.assertEquals(projectedDigest, publicReceipt.getJSONObject("result").getString("sourceContentDigest"));
            Assertions.assertEquals(projectedDigest, publicReceipt.getJSONObject("result").getString("projectedContentDigest"));
            Assertions.assertEquals(releaseDigest, publicReceipt.getJSONObject("result").getString("releaseSourceContentDigest"));
            Assertions.assertEquals(releaseDigest, publicReceipt.getString("releaseSourceContentDigest"));
            Assertions.assertEquals(appliedDigest, publicReceipt.getJSONObject("result").getString("restoreContentDigest"));
            Assertions.assertEquals(remote ? "REMOTE_VERIFIED" : "LOCAL_ONLY", publicReceipt.getString("syncStatus"));
        }
    }

    @Test
    void largeCompressedRestoreArchiveCommitsAndRollsBackWithTheRealJournalThenSurvivesPhaseAppend() {
        DriverManagerDataSource data = new DriverManagerDataSource("jdbc:h2:mem:restore_checkpoint_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        JdbcTemplate jdbc = new JdbcTemplate(data);
        ProjectWriteGateManagerH2Test.schema(jdbc, ApplicationInfo.class); ProjectWriteGateManagerH2Test.schema(jdbc, ApplicationVersionOperation.class);
        jdbc.execute("alter table F_APPLICATION_VERSION_OPERATION add constraint ck_operation_state check (OPERATION_STATE in ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED'))");
        jdbc.execute("create table TEST_NATIVE_DOMAIN (OBJECT_ID varchar primary key, CONTENT clob)");
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('app','tenant','T','ABCDEFGHIJKLMNOPQRSTUV',3,7)");
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(data);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(data);
        ApplicationVersionOperationManagerImpl journal = new ApplicationVersionOperationManagerImpl();
        ReflectionTestUtils.setField(journal, "applicationInfoDao", applications); ReflectionTestUtils.setField(journal, "operationDao", operations);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(data); TransactionTemplate transaction = new TransactionTemplate(transactions);
        ProxyFactory proxy = new ProxyFactory(journal); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager manager = (ApplicationVersionOperationManager) proxy.getProxy();
        UserInfo user = new UserInfo(); user.setUserCode("original-author");
        ProjectArchivePackage archive = ProjectRestoreAppliedArchiveSupportTest.archive("app", "tenant", "ABCDEFGHIJKLMNOPQRSTUV", 4, "持久原生正文" + "x".repeat(300000));
        JSONObject checkpoint = ProjectRestoreAppliedArchiveSupport.checkpoint(archive);
        JSONObject receipt = JSONObject.of("changed", true, "appliedRevision", "4", "appliedGeneration", "8", "generation", "8",
                "counts", JSONObject.of("UPDATE", 1), "restoreContentDigest", archive.manifest().getString("contentDigest"));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String sourceDigest = "a".repeat(64);
            String id = manager.begin("app", ApplicationVersionOperation.Type.RESTORE, "restore", "b".repeat(64), "3", "7", JSONObject.of("contentDigest", sourceDigest), user).operation().getOperationId();
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, "ops/" + id + "/restore-source.zip", "ops/" + id + "/protection.zip", sourceDigest, user);
            Assertions.assertThrows(IllegalStateException.class, () -> transaction.execute(status -> {
                applications.getApplicationForUpdate("app"); jdbc.update("insert into TEST_NATIVE_DOMAIN values ('restored','native write')");
                jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=4,GENERATION=8 where APPLICATION_ID='app'");
                manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, checkpoint, receipt, user);
                throw new IllegalStateException("Explicit failure after journal SQL and native mutation");
            }));
            ApplicationVersionOperation rolledBack = operations.getObjectById(id);
            Assertions.assertEquals(ApplicationVersionOperation.Phase.ARTIFACT_READY, rolledBack.getPhase());
            Assertions.assertFalse(rolledBack.getCheckpointJson().containsKey(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD));
            Assertions.assertNull(rolledBack.getResultJson()); Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from TEST_NATIVE_DOMAIN", Integer.class));
            Assertions.assertEquals(3L, applications.getObjectById("app").getProjectRevision());
            transaction.executeWithoutResult(status -> {
                applications.getApplicationForUpdate("app"); jdbc.update("insert into TEST_NATIVE_DOMAIN values ('restored','native write')");
                jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=4,GENERATION=8 where APPLICATION_ID='app'");
                manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, checkpoint, receipt, user);
            });
            ApplicationVersionOperation applied = operations.getObjectById(id);
            Assertions.assertEquals(sourceDigest, applied.getContentDigest()); Assertions.assertEquals("ops/" + id + "/restore-source.zip", applied.getArtifactKey());
            Assertions.assertEquals(archive.manifest().getString("contentDigest"), ProjectRestoreAppliedArchiveSupport.read(applied).manifest().getString("contentDigest"));
            long nativeBytes = ProjectArchiveIO.treeFiles(archive).values().stream().mapToLong(value -> value.length).sum();
            Assertions.assertTrue(nativeBytes > 256 << 10);
            Assertions.assertTrue(jdbc.queryForObject("select length(CHECKPOINT_JSON) from F_APPLICATION_VERSION_OPERATION where OPERATION_ID=?", Integer.class, id) < nativeBytes / 5);
            Assertions.assertEquals(java.util.Set.of("zipBase64", "treeDigest"), applied.getCheckpointJson()
                    .getJSONObject(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD).keySet());
            byte[] frozenInput = ProjectArchiveSupport.canonicalBytes(applied.getFrozenInputJson());
            byte[] durableArchive = ProjectArchiveSupport.canonicalBytes(applied.getCheckpointJson().get(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD));
            byte[] appliedReceipt = ProjectArchiveSupport.canonicalBytes(applied.getResultJson());
            String restoreKey = "operations/" + id + "/restore.zip";
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.DB_APPLIED,
                    JSONObject.of("restoreArtifactKey", restoreKey, "restoreContentDigest", archive.manifest().getString("contentDigest")), null, null, null, user);
            ApplicationVersionOperation materialized = operations.getObjectById(id);
            Assertions.assertEquals(ApplicationVersionOperation.Phase.DB_APPLIED, materialized.getPhase());
            Assertions.assertEquals(ApplicationVersionOperation.State.RUNNING, materialized.getState());
            Assertions.assertEquals(restoreKey, materialized.getCheckpointJson().getString("restoreArtifactKey"));
            Assertions.assertArrayEquals(frozenInput, ProjectArchiveSupport.canonicalBytes(materialized.getFrozenInputJson()));
            Assertions.assertArrayEquals(durableArchive, ProjectArchiveSupport.canonicalBytes(materialized.getCheckpointJson().get(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD)));
            Assertions.assertArrayEquals(appliedReceipt, ProjectArchiveSupport.canonicalBytes(materialized.getResultJson()));
            Assertions.assertEquals(3L, materialized.getExpectedRevision()); Assertions.assertEquals(7L, materialized.getExpectedGeneration());
            Assertions.assertEquals("4", materialized.getCheckpointJson().getString("appliedRevision")); Assertions.assertEquals("8", materialized.getCheckpointJson().getString("generation"));
            Assertions.assertEquals(sourceDigest, materialized.getContentDigest());
            Assertions.assertEquals(applied.getArtifactKey(), materialized.getArtifactKey()); Assertions.assertEquals(applied.getProtectionArtifactKey(), materialized.getProtectionArtifactKey());
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from TEST_NATIVE_DOMAIN", Integer.class));
            Assertions.assertEquals("native write", jdbc.queryForObject("select CONTENT from TEST_NATIVE_DOMAIN where OBJECT_ID='restored'", String.class));
            Assertions.assertEquals(4L, applications.getObjectById("app").getProjectRevision()); Assertions.assertEquals(8L, applications.getObjectById("app").getGeneration());
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, JSONObject.of("commitId", "c".repeat(40)), null, null, null, user);
            ApplicationVersionOperation appended = operations.getObjectById(id);
            Assertions.assertEquals(archive.manifest().getString("contentDigest"), ProjectRestoreAppliedArchiveSupport.read(appended).manifest().getString("contentDigest"));
            JSONObject publicReceipt = manager.getOperation("app", id, user);
            Assertions.assertEquals("DB_APPLIED_GIT_PENDING", publicReceipt.getString("syncStatus"));
            Assertions.assertFalse(publicReceipt.toJSONString().contains("持久原生正文")); Assertions.assertFalse(publicReceipt.toJSONString().contains("restore-source.zip"));
            JSONObject stop = JSONObject.of("expectedState", "NEEDS_REVIEW", "expectedPhase", "LOCAL_COMMITTED", "confirmStopGitSync", true);
            manager.markNeedsReview("app", id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, "GIT_PENDING", "Git needs review", user);
            // A competing retry that owns RUNNING must finish before a stale stop can be accepted.
            manager.retry("app", id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, user);
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> manager.abandonGitSync("app", id, stop, user));
            manager.markNeedsReview("app", id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, "GIT_PENDING", "Git needs review", user);
            JSONObject abandoned = manager.abandonGitSync("app", id, stop, user);
            Assertions.assertEquals("ABANDONED", abandoned.getString("state")); Assertions.assertEquals("GIT_SYNC_ABANDONED", abandoned.getString("syncStatus"));
            Assertions.assertTrue(abandoned.getBooleanValue("dbApplied")); Assertions.assertTrue(abandoned.getJSONObject("checkpoint").getBooleanValue("gitSyncAbandoned"));
            Assertions.assertFalse(abandoned.getBooleanValue("canRetry"));
            Assertions.assertEquals(abandoned, manager.abandonGitSync("app", id, stop, user));
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> manager.retry("app", id, ApplicationVersionOperation.Phase.LOCAL_COMMITTED, user));
            ApplicationVersionOperation stopped = operations.getObjectById(id);
            Assertions.assertArrayEquals(frozenInput, ProjectArchiveSupport.canonicalBytes(stopped.getFrozenInputJson()));
            Assertions.assertArrayEquals(durableArchive, ProjectArchiveSupport.canonicalBytes(stopped.getCheckpointJson().get(ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD)));
            Assertions.assertArrayEquals(appliedReceipt, ProjectArchiveSupport.canonicalBytes(stopped.getResultJson()));
            Assertions.assertEquals("c".repeat(40), stopped.getCheckpointJson().getString("commitId"));
            Assertions.assertEquals(restoreKey, stopped.getCheckpointJson().getString("restoreArtifactKey"));
            Assertions.assertEquals("native write", jdbc.queryForObject("select CONTENT from TEST_NATIVE_DOMAIN where OBJECT_ID='restored'", String.class));
            Assertions.assertEquals(4L, applications.getObjectById("app").getProjectRevision()); Assertions.assertEquals(8L, applications.getObjectById("app").getGeneration());
        }
    }
}
