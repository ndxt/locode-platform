package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.impl.ApplicationVersionOperationManagerImpl;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

class ApplicationVersionOperationH2Test {
    private final String fingerprint = "a".repeat(64), digest = "b".repeat(64);

    @Test
    void journalSqlCasAndRecoveryPreserveFullFrozenJsonAndEvidence() {
        DriverManagerDataSource platform = database(); JdbcTemplate jdbc = new JdbcTemplate(platform); schema(jdbc, ApplicationVersionOperation.class);
        ApplicationVersionOperationDao dao = new ApplicationVersionOperationDao(); dao.setDataSource(platform);
        ApplicationVersionOperation operation = row(); Assertions.assertEquals(1, dao.insertIntent(operation));
        ApplicationVersionOperation read = dao.getObjectById(operation.getOperationId());
        Assertions.assertEquals("frozen-plan", read.getFrozenInputJson().getString("planId")); Assertions.assertTrue(read.getFrozenInputJson().containsKey("expectedHead"));
        Assertions.assertNull(read.getFrozenInputJson().get("expectedHead"));
        read.setOperationPhase("ARTIFACT_READY"); read.setArtifactKey("ops/" + read.getOperationId() + "/snapshot.zip"); read.setContentDigest(digest);
        read.setCheckpointJson(JSONObject.of("commitId", "c".repeat(40))); read.setLastUpdateTime(new java.util.Date());
        Assertions.assertEquals(1, dao.compareAndSet(read, "RUNNING", "PREPARED")); Assertions.assertEquals(0, dao.compareAndSet(read, "RUNNING", "PREPARED"));
        dao.assertSchemaAvailable(); Assertions.assertEquals(1, dao.markInterruptedRunning(new java.util.Date(), "Synthetic interruption"));
        Assertions.assertEquals(0, dao.markInterruptedRunning(new java.util.Date(), "Repeated startup"));
        ApplicationVersionOperation recovered = dao.getObjectById(operation.getOperationId());
        Assertions.assertEquals("NEEDS_REVIEW", recovered.getOperationState()); Assertions.assertEquals("ARTIFACT_READY", recovered.getOperationPhase());
        Assertions.assertEquals("c".repeat(40), recovered.getCheckpointJson().getString("commitId")); Assertions.assertEquals("frozen-plan", recovered.getFrozenInputJson().getString("planId"));
        Assertions.assertThrows(RuntimeException.class, () -> dao.insertIntent(row()));
        Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
    }

    @Test
    void mandatoryDbReceiptRollsBackAndCommitsWithTheRealDomainChanges() {
        DriverManagerDataSource platform = database(); JdbcTemplate jdbc = new JdbcTemplate(platform);
        schema(jdbc, ApplicationInfo.class); schema(jdbc, ApplicationVersionOperation.class);
        jdbc.execute("create table TEST_DEVELOPMENT (OBJECT_ID varchar(32) primary key, CONTENT varchar(2000))");
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values (?,?,?,?,?,?)", "app", "tenant", "T", "ABCDEFGHIJKLMNOPQRSTUV", 3L, 7L);
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(platform);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(platform);
        ApplicationVersionOperationManagerImpl target = new ApplicationVersionOperationManagerImpl(); ReflectionTestUtils.setField(target, "applicationInfoDao", applications); ReflectionTestUtils.setField(target, "operationDao", operations);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(platform);
        ProxyFactory proxy = new ProxyFactory(target); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager manager = (ApplicationVersionOperationManager) proxy.getProxy(); UserInfo user = new UserInfo(); user.setUserCode("creator");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String id = manager.begin("app", ApplicationVersionOperation.Type.IMPORT, "import-key", fingerprint, "3", "7", JSONObject.of("planId", "frozen-plan", "contentDigest", digest), user).operation().getOperationId();
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, "ops/" + id + "/import.zip", null, digest, user);
            JSONObject receipt = JSONObject.of("appliedRevision", "4", "generation", "8", "counts", JSONObject.of("pages", 1));
            Assertions.assertThrows(IllegalTransactionStateException.class, () -> manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user));
            TransactionTemplate domain = new TransactionTemplate(transactions);
            Assertions.assertThrows(IllegalStateException.class, () -> domain.execute(status -> {
                applications.getApplicationForUpdate("app"); jdbc.update("insert into TEST_DEVELOPMENT values (?,?)", "page", "new body");
                jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=4,GENERATION=8 where APPLICATION_ID='app'");
                manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user);
                throw new IllegalStateException("Synthetic failure after the journal and domain writes");
            }));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from TEST_DEVELOPMENT", Integer.class));
            Assertions.assertEquals(3L, applications.getObjectById("app").getProjectRevision());
            Assertions.assertEquals("ARTIFACT_READY", operations.getObjectById(id).getOperationPhase()); Assertions.assertNull(operations.getObjectById(id).getResultJson());
            domain.executeWithoutResult(status -> {
                applications.getApplicationForUpdate("app"); jdbc.update("insert into TEST_DEVELOPMENT values (?,?)", "page", "new body");
                jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=4,GENERATION=8 where APPLICATION_ID='app'");
                manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, receipt, user);
            });
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from TEST_DEVELOPMENT", Integer.class));
            Assertions.assertEquals("DB_APPLIED", operations.getObjectById(id).getOperationPhase());
            Assertions.assertTrue(manager.getOperation("app", id, user).getBooleanValue("dbApplied"));
            manager.markSucceeded("app", id, ApplicationVersionOperation.Phase.DB_APPLIED, receipt, user);
            Assertions.assertFalse(manager.begin("app", ApplicationVersionOperation.Type.IMPORT, "import-key", fingerprint, "3", "7", null, user).created());
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from TEST_DEVELOPMENT", Integer.class)); Assertions.assertEquals("SUCCEEDED", manager.getOperation("app", id, user).getString("state"));
        }
    }

    @Test
    void reconciliationWaitsForActualImportTransactionAndNeverOverwritesItsCommit() throws Exception {
        DriverManagerDataSource platform = database(); JdbcTemplate jdbc = new JdbcTemplate(platform);
        schema(jdbc, ApplicationInfo.class); schema(jdbc, ApplicationVersionOperation.class);
        jdbc.execute("create table TEST_IMPORT_EFFECT (OBJECT_ID varchar(32) primary key)");
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values (?,?,?,?,?,?)",
                "app", "tenant", "T", "ABCDEFGHIJKLMNOPQRSTUV", 3L, 7L);
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(platform);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(platform);
        ApplicationVersionOperationManagerImpl target = new ApplicationVersionOperationManagerImpl();
        ReflectionTestUtils.setField(target, "applicationInfoDao", applications); ReflectionTestUtils.setField(target, "operationDao", operations);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(platform);
        ProxyFactory proxy = new ProxyFactory(target); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager manager = (ApplicationVersionOperationManager) proxy.getProxy();
        UserInfo user = new UserInfo(); user.setUserCode("creator");
        String id;
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            id = manager.begin("app", ApplicationVersionOperation.Type.IMPORT, "live-import", fingerprint, "3", "7", JSONObject.of("contentDigest", digest), user).operation().getOperationId();
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY,
                    null, "ops/" + id + "/import.zip", null, digest, user);
        }
        var holding = new java.util.concurrent.CountDownLatch(1); var commit = new java.util.concurrent.CountDownLatch(1);
        var reviewing = new java.util.concurrent.CountDownLatch(1);
        var workers = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var writer = workers.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    new TransactionTemplate(transactions).executeWithoutResult(status -> {
                        ApplicationVersionOperation locked = manager.getForUpdate("app", id, user);
                        Assertions.assertEquals("RUNNING", locked.getOperationState());
                        jdbc.update("insert into TEST_IMPORT_EFFECT values ('page')"); holding.countDown();
                        try { Assertions.assertTrue(commit.await(10, java.util.concurrent.TimeUnit.SECONDS)); }
                        catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); throw new IllegalStateException(interrupted); }
                        manager.recordDbApplied("app", id, ApplicationVersionOperation.Phase.ARTIFACT_READY, new JSONObject(),
                                JSONObject.of("changed", true, "appliedRevision", "4", "generation", "8"), user);
                    });
                }
            });
            Assertions.assertTrue(holding.await(10, java.util.concurrent.TimeUnit.SECONDS));
            var reviewer = workers.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    reviewing.countDown();
                    // The original displayed state may become stale while waiting: it must be refused, never changed to FAILED.
                    return manager.reconcile("app", id, JSONObject.of("expectedState", "RUNNING", "expectedPhase", "ARTIFACT_READY"), user);
                }
            });
            Assertions.assertTrue(reviewing.await(10, java.util.concurrent.TimeUnit.SECONDS));
            Assertions.assertFalse(reviewer.isDone()); commit.countDown(); writer.get(10, java.util.concurrent.TimeUnit.SECONDS);
            Assertions.assertThrows(java.util.concurrent.ExecutionException.class, () -> reviewer.get(10, java.util.concurrent.TimeUnit.SECONDS));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from TEST_IMPORT_EFFECT", Integer.class));
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                Assertions.assertEquals("DB_APPLIED", manager.getOperation("app", id, user).getString("phase"));
                JSONObject result = manager.reconcile("app", id, JSONObject.of("expectedState", "RUNNING", "expectedPhase", "DB_APPLIED"), user);
                Assertions.assertEquals("SUCCEEDED", result.getString("state")); Assertions.assertTrue(result.getBooleanValue("dbApplied"));
            }
        } finally { commit.countDown(); workers.shutdownNow(); }
    }

    @Test
    void releaseReservationAndFinalReceiptShareRealVersionTransactions() {
        DriverManagerDataSource platform = database(); JdbcTemplate jdbc = new JdbcTemplate(platform);
        schema(jdbc, ApplicationInfo.class); schema(jdbc, ApplicationVersionOperation.class); schema(jdbc, ApplicationVersion.class);
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values (?,?,?,?,?,?)", "app", "tenant", "T", "ABCDEFGHIJKLMNOPQRSTUV", 3L, 7L);
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(platform);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(platform);
        ApplicationVersionDao versions = new ApplicationVersionDao(); versions.setDataSource(platform);
        ApplicationVersionOperationManagerImpl target = new ApplicationVersionOperationManagerImpl(); ReflectionTestUtils.setField(target, "applicationInfoDao", applications); ReflectionTestUtils.setField(target, "operationDao", operations);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(platform);
        ProxyFactory proxy = new ProxyFactory(target); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager manager = (ApplicationVersionOperationManager) proxy.getProxy(); UserInfo user = new UserInfo(); user.setUserCode("creator");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            TransactionTemplate domain = new TransactionTemplate(transactions);
            JSONObject frozen = JSONObject.of("versionId", "version", "contentDigest", digest);
            Assertions.assertThrows(IllegalTransactionStateException.class, () -> manager.beginInTransaction("app", ApplicationVersionOperation.Type.RELEASE, "release-key", fingerprint, "3", "7", frozen, user));
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> manager.begin("app", ApplicationVersionOperation.Type.RELEASE, "release-key", fingerprint, "3", "7", frozen, user));
            Assertions.assertThrows(IllegalStateException.class, () -> domain.execute(status -> {
                String operationId = manager.beginInTransaction("app", ApplicationVersionOperation.Type.RELEASE, "release-key", fingerprint, "3", "7", frozen, user).operation().getOperationId();
                Assertions.assertEquals(1, versions.insertReservation(version("version", operationId, "v1", "v1")));
                throw new IllegalStateException("Synthetic failure after the intent and reservation");
            }));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION", Integer.class));
            String id = domain.execute(status -> {
                String operationId = manager.beginInTransaction("app", ApplicationVersionOperation.Type.RELEASE, "release-key", fingerprint, "3", "7", frozen, user).operation().getOperationId();
                Assertions.assertEquals(1, versions.insertReservation(version("version", operationId, "v1", "v1"))); return operationId;
            });
            // A reserved label or physical-repository tag cannot leave a second durable intent.
            for (boolean labelCollision : List.of(true, false)) {
                Assertions.assertThrows(RuntimeException.class, () -> domain.execute(status -> {
                    String operationId = manager.beginInTransaction("app", ApplicationVersionOperation.Type.RELEASE, labelCollision ? "duplicate-label" : "duplicate-tag", fingerprint, "3", "7", frozen, user).operation().getOperationId();
                    versions.insertReservation(version(labelCollision ? "version-label" : "version-tag", operationId, labelCollision ? "v1" : "v2", labelCollision ? "different-tag" : "v1")); return null;
                }));
            }
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION", Integer.class));
            Boolean reused = domain.execute(status -> manager.beginInTransaction("app", ApplicationVersionOperation.Type.RELEASE, "release-key", fingerprint, "0", "0", null, user).created());
            Assertions.assertEquals(Boolean.FALSE, reused);
            manager.recordPhase("app", id, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY, null, "ops/" + id + "/release.zip", null, digest, user);
            ApplicationVersionOperation.Phase[] phases = { ApplicationVersionOperation.Phase.ARTIFACT_READY, ApplicationVersionOperation.Phase.LOCAL_COMMITTED,
                ApplicationVersionOperation.Phase.TAG_CREATED, ApplicationVersionOperation.Phase.BRANCH_PUSHED, ApplicationVersionOperation.Phase.TAG_PUSHED, ApplicationVersionOperation.Phase.REMOTE_VERIFIED };
            for (int index = 0; index + 1 < phases.length; index++) {
                JSONObject checkpoint = phases[index + 1] == ApplicationVersionOperation.Phase.LOCAL_COMMITTED ? JSONObject.of("commitId", "c".repeat(40))
                    : phases[index + 1] == ApplicationVersionOperation.Phase.TAG_CREATED ? JSONObject.of("tagName", "v1", "tagObjectId", "d".repeat(40))
                    : phases[index + 1] == ApplicationVersionOperation.Phase.REMOTE_VERIFIED ? JSONObject.of("remoteVerified", true) : null;
                manager.recordPhase("app", id, phases[index], phases[index + 1], checkpoint, null, null, null, user);
            }
            JSONObject receipt = JSONObject.of("versionId", "version", "commitId", "c".repeat(40), "tagName", "v1", "tagObjectId", "d".repeat(40), "remoteVerified", true);
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> manager.markSucceeded("app", id, ApplicationVersionOperation.Phase.REMOTE_VERIFIED, receipt, user));
            Assertions.assertThrows(IllegalTransactionStateException.class, () -> manager.markSucceededInTransaction("app", id, ApplicationVersionOperation.Phase.REMOTE_VERIFIED, receipt, user));
            TransactionTemplate finalState = new TransactionTemplate(transactions);
            Assertions.assertThrows(IllegalStateException.class, () -> finalState.execute(status -> {
                ApplicationVersion value = versions.findForUpdate("version"); value.setReleaseState("RELEASED"); value.setReleaseTime(new java.util.Date());
                Assertions.assertEquals(1, versions.compareAndSet(value, "PREPARING"));
                manager.markSucceededInTransaction("app", id, ApplicationVersionOperation.Phase.REMOTE_VERIFIED, receipt, user);
                throw new IllegalStateException("Synthetic failure after both final-state writes");
            }));
            Assertions.assertEquals("PREPARING", versions.getObjectById("version").getReleaseState());
            Assertions.assertEquals("RUNNING", operations.getObjectById(id).getOperationState()); Assertions.assertNull(operations.getObjectById(id).getResultJson());
            finalState.executeWithoutResult(status -> {
                ApplicationVersion value = versions.findForUpdate("version"); value.setReleaseState("RELEASED"); value.setReleaseTime(new java.util.Date());
                Assertions.assertEquals(1, versions.compareAndSet(value, "PREPARING"));
                manager.markSucceededInTransaction("app", id, ApplicationVersionOperation.Phase.REMOTE_VERIFIED, receipt, user);
            });
            Assertions.assertEquals("RELEASED", versions.getObjectById("version").getReleaseState());
            Assertions.assertNotNull(versions.getObjectById("version").getReleaseTime());
            Assertions.assertEquals("SUCCEEDED", manager.getOperation("app", id, user).getString("state"));
        }
    }

    private DriverManagerDataSource database() { return new DriverManagerDataSource("jdbc:h2:mem:operation_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""); }

    private void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == JSONObject.class ? "clob" : field.getType() == java.util.Date.class ? "timestamp" : field.getType() == Long.class ? "bigint" : field.getType() == Integer.class ? "int" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        String table = type.getAnnotation(jakarta.persistence.Table.class).name();
        jdbc.execute("create table " + table + " (" + String.join(",", columns) + ")");
        if (type == ApplicationVersionOperation.class) jdbc.execute("create unique index uk_operation_idempotency on F_APPLICATION_VERSION_OPERATION(TOP_UNIT,APPLICATION_ID,IDEMPOTENCY_KEY)");
        if (type == ApplicationVersion.class) {
            jdbc.execute("create unique index uk_version_label on F_APPLICATION_VERSION(TOP_UNIT,APPLICATION_ID,VERSION_LABEL)");
            jdbc.execute("create unique index uk_version_operation on F_APPLICATION_VERSION(OPERATION_ID)");
            jdbc.execute("create unique index uk_version_tag on F_APPLICATION_VERSION(PROJECT_IDENTITY,TAG_NAME)");
        }
    }

    private ApplicationVersion version(String id, String operationId, String label, String tag) {
        ApplicationVersion value = new ApplicationVersion(); value.setAppVersionId(id); value.setApplicationId("app"); value.setTopUnit("tenant");
        value.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); value.setVersionLabel(label); value.setFormatVersion(2); value.setContentDigest(digest);
        value.setRepositoryKey("e".repeat(64)); value.setTagName(tag); value.setReleaseState("PREPARING"); value.setOperationId(operationId);
        value.setCreator("creator"); value.setCreateTime(new java.util.Date()); return value;
    }

    private ApplicationVersionOperation row() {
        ApplicationVersionOperation value = new ApplicationVersionOperation(); value.setOperationId(com.centit.support.algorithm.UuidOpt.getUuidAsString22());
        value.setTopUnit("tenant"); value.setApplicationId("app"); value.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); value.setOperationType("SNAPSHOT");
        value.setIdempotencyKey("fixed-key"); value.setRequestFingerprint(fingerprint); value.setOperationState("RUNNING"); value.setOperationPhase("PREPARED");
        value.setExpectedRevision(3L); value.setExpectedGeneration(7L); value.setFrozenInputJson(JSONObject.of("planId", "frozen-plan", "expectedHead", null));
        value.setCheckpointJson(new JSONObject()); value.setCreator("creator"); value.setLastOperator("creator"); value.setCreateTime(new java.util.Date()); value.setLastUpdateTime(new java.util.Date()); return value;
    }
}
