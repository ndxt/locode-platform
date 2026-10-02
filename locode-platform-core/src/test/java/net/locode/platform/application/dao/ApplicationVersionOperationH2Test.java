package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.po.ApplicationInfo;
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
    void releaseFinalStateAndSuccessReceiptShareOneRealTransaction() {
        DriverManagerDataSource platform = database(); JdbcTemplate jdbc = new JdbcTemplate(platform);
        schema(jdbc, ApplicationInfo.class); schema(jdbc, ApplicationVersionOperation.class);
        jdbc.execute("create table TEST_RELEASE (VERSION_ID varchar(32) primary key, RELEASE_STATE varchar(16))");
        jdbc.update("insert into TEST_RELEASE values ('version','SYNC_PENDING')");
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values (?,?,?,?,?,?)", "app", "tenant", "T", "ABCDEFGHIJKLMNOPQRSTUV", 3L, 7L);
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(platform);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(platform);
        ApplicationVersionOperationManagerImpl target = new ApplicationVersionOperationManagerImpl(); ReflectionTestUtils.setField(target, "applicationInfoDao", applications); ReflectionTestUtils.setField(target, "operationDao", operations);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(platform);
        ProxyFactory proxy = new ProxyFactory(target); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager manager = (ApplicationVersionOperationManager) proxy.getProxy(); UserInfo user = new UserInfo(); user.setUserCode("creator");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String id = manager.begin("app", ApplicationVersionOperation.Type.RELEASE, "release-key", fingerprint, "3", "7", JSONObject.of("versionId", "version", "contentDigest", digest), user).operation().getOperationId();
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
                jdbc.update("update TEST_RELEASE set RELEASE_STATE='RELEASED' where VERSION_ID='version'");
                manager.markSucceededInTransaction("app", id, ApplicationVersionOperation.Phase.REMOTE_VERIFIED, receipt, user);
                throw new IllegalStateException("Synthetic failure after both final-state writes");
            }));
            Assertions.assertEquals("SYNC_PENDING", jdbc.queryForObject("select RELEASE_STATE from TEST_RELEASE", String.class));
            Assertions.assertEquals("RUNNING", operations.getObjectById(id).getOperationState()); Assertions.assertNull(operations.getObjectById(id).getResultJson());
            finalState.executeWithoutResult(status -> {
                jdbc.update("update TEST_RELEASE set RELEASE_STATE='RELEASED' where VERSION_ID='version'");
                manager.markSucceededInTransaction("app", id, ApplicationVersionOperation.Phase.REMOTE_VERIFIED, receipt, user);
            });
            Assertions.assertEquals("RELEASED", jdbc.queryForObject("select RELEASE_STATE from TEST_RELEASE", String.class));
            Assertions.assertEquals("SUCCEEDED", manager.getOperation("app", id, user).getString("state"));
        }
    }

    private DriverManagerDataSource database() { return new DriverManagerDataSource("jdbc:h2:mem:operation_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", ""); }

    private void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == JSONObject.class ? "clob" : field.getType() == java.util.Date.class ? "timestamp" : field.getType() == Long.class ? "bigint" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        String table = type.getAnnotation(jakarta.persistence.Table.class).name();
        jdbc.execute("create table " + table + " (" + String.join(",", columns) + ")");
        if (type == ApplicationVersionOperation.class) jdbc.execute("create unique index uk_operation_idempotency on F_APPLICATION_VERSION_OPERATION(TOP_UNIT,APPLICATION_ID,IDEMPOTENCY_KEY)");
    }

    private ApplicationVersionOperation row() {
        ApplicationVersionOperation value = new ApplicationVersionOperation(); value.setOperationId(com.centit.support.algorithm.UuidOpt.getUuidAsString22());
        value.setTopUnit("tenant"); value.setApplicationId("app"); value.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); value.setOperationType("SNAPSHOT");
        value.setIdempotencyKey("fixed-key"); value.setRequestFingerprint(fingerprint); value.setOperationState("RUNNING"); value.setOperationPhase("PREPARED");
        value.setExpectedRevision(3L); value.setExpectedGeneration(7L); value.setFrozenInputJson(JSONObject.of("planId", "frozen-plan", "expectedHead", null));
        value.setCheckpointJson(new JSONObject()); value.setCreator("creator"); value.setLastOperator("creator"); value.setCreateTime(new java.util.Date()); value.setLastUpdateTime(new java.util.Date()); return value;
    }
}
