package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.WorkspaceReconciliationDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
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
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

/** Real platform JDBC transactions, counters, workspace receipts and row locks; no server or external database. */
class ProjectWriteGateManagerH2Test {
    @Test
    void resourceConfigurationUsesActualResourceAuthorityWithoutWideningOrdinaryWritesOrVersionScopes() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic project permission denial"));
            environment.transaction.executeWithoutResult(status -> environment.gate.executeResourceConfiguration("app", "7", environment.user, () -> {
                environment.jdbc.update("insert into TEST_DESIGN values ('resource','binding')");
                environment.gate.requireScope("app", ProjectWriteGateManager.WriteMode.CONTENT);
                environment.gate.markChanged("app");
                return null;
            }));
            environment.assertCounters(4, 7);
            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant", "author"));
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status ->
                    environment.gate.executeResourceConfiguration("app", "7", environment.user, () ->
                            environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> null))));
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.CONTENT, () -> { environment.jdbc.update("delete from TEST_DESIGN"); return null; })));
            environment.assertCounters(4, 7); Assertions.assertEquals(1, environment.designCount());
        }
    }

    @Test
    void internalArtifactRequiresOuterProjectScopeBeforeReadingWorkspaceOrDomainContent() {
        Environment environment = new Environment();
        ApplicationDocument document = new ApplicationDocument(); document.setDocType(ApplicationDocument.DOC_TYPE_DEVELOP_PLAN);
        WorkspaceSyncOperation operation = WorkspaceSyncOperation.document("create", document, null);
        Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commitArtifact("app", operation, environment.user));
        environment.assertCounters(3, 7); Assertions.assertEquals("0", environment.workspace.getSnapshot("app").getString("revision"));
    }
    @Test
    void nestedContentWritesBumpOnceAndNoChangePreservesAllCounters() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject predicted = environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                        environment.jdbc.update("insert into TEST_DESIGN values ('page','body')");
                        environment.gate.markChanged("app");
                        environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                            environment.jdbc.update("insert into TEST_DESIGN values ('api','body')");
                            environment.gate.markChanged("app"); return null;
                        });
                        return environment.gate.projectState("app");
                    }));
            Assertions.assertEquals("4", predicted.getString("projectRevision")); Assertions.assertEquals("7", predicted.getString("generation"));
            environment.assertCounters(4, 7);
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.VERSION, () -> environment.gate.projectState("app")));
            environment.assertCounters(4, 7);
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"), Mockito.times(3));
        }
    }

    @Test
    void versionScopeJoinsWorkspaceContentAndBumpsBothCountersOnce() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject result = environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.VERSION, () -> environment.workspace.commit("app", command("op-1", "0", "7"), environment.user)));
            Assertions.assertEquals("1", result.getString("revision")); Assertions.assertEquals("4", result.getString("projectRevision"));
            Assertions.assertEquals("8", result.getString("generation")); environment.assertCounters(4, 8);
            Assertions.assertEquals("8", environment.workspace.getOperationReceipt("app", "op-1").getJSONObject("result").getString("generation"));
            Assertions.assertEquals("8", environment.workspace.getSnapshot("app").getString("generation"));
            Assertions.assertEquals("4", environment.workspace.getChanges("app", "0").getString("projectRevision"));
        }
    }

    @Test
    void domainFailureAndPostScopeFailureRollBackCountersWorkspaceAndClearScope() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(IllegalStateException.class, () -> environment.transaction.execute(status -> {
                environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                    environment.jdbc.update("insert into TEST_DESIGN values ('failed','body')"); environment.gate.markChanged("app");
                    throw new IllegalStateException("Synthetic domain failure");
                });
                return null;
            }));
            environment.assertCounters(3, 7); Assertions.assertEquals(0, environment.designCount());
            Assertions.assertThrows(IllegalStateException.class, () -> environment.transaction.execute(status -> {
                environment.workspace.commit("app", command("rolled-back", "0", "7"), environment.user);
                throw new IllegalStateException("Synthetic failure after the gate returned");
            }));
            environment.assertCounters(3, 7); Assertions.assertEquals("0", environment.workspace.getSnapshot("app").getString("revision"));
            Assertions.assertEquals("unknown", environment.workspace.getOperationReceipt("app", "rolled-back").getString("status"));
            environment.workspace.commit("app", command("succeeds", "0", "7"), environment.user);
            environment.assertCounters(4, 7);
        }
    }

    @Test
    void workspaceReplayDoesNotBumpAndChangedGenerationRejectsOldCommitBeforeWriting() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            WorkspaceSyncCommitCommand original = command("op-1", "0", "7");
            JSONObject first = environment.workspace.commit("app", original, environment.user);
            JSONObject replay = environment.workspace.commit("app", original, environment.user);
            Assertions.assertTrue(replay.getBooleanValue("idempotentReplay"));
            Assertions.assertEquals(first.getString("projectRevision"), replay.getString("projectRevision")); environment.assertCounters(4, 7);
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.VERSION, () -> { environment.gate.markChanged("app"); return null; }));
            ObjectException error = Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commit("app", original, environment.user));
            Assertions.assertEquals("PROJECT_GENERATION_CHANGED", ((JSONObject) error.getObjectData()).getString("code"));
            environment.assertCounters(5, 8); Assertions.assertEquals("1", environment.workspace.getSnapshot("app").getString("revision"));
            Assertions.assertEquals("7", environment.workspace.getOperationReceipt("app", "op-1").getJSONObject("result").getString("generation"));
        }
    }

    @Test
    void missingMalformedNumericUnavailableAndUnauthorizedRequestsCannotWrite() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String value : new String[]{null, "01", "+7", "-1", "7.0", "9223372036854775808"}) {
                Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commit("app", command("invalid", "0", value), environment.user));
            }
            Assertions.assertThrows(ObjectException.class, () -> WorkspaceSyncCommitCommand.fromJson(JSONObject.of("expectedGeneration", 7)));
            Assertions.assertThrows(ObjectException.class, () -> environment.workspace.reconcile("app", JSONObject.of("expectedGeneration", 7), environment.user));
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic permission denial"));
            Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commit("app", command("denied", "0", "7"), environment.user));
            environment.assertCounters(3, 7); Assertions.assertEquals("0", environment.workspace.getSnapshot("app").getString("revision"));
        }
        environment.jdbc.update("update F_APPLICATION_INFO set APP_STATUS='F' where APPLICATION_ID='app'");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commit("app", command("deleted", "0", "7"), environment.user));
            security.verifyNoInteractions();
        }
    }

    @Test
    void mandatoryTransactionScopeRejectsCrossProjectModeUpgradeAndNewTransaction() {
        Environment environment = new Environment();
        Assertions.assertThrows(IllegalTransactionStateException.class, () -> environment.gate.execute("app", "7", environment.user,
                ProjectWriteGateManager.WriteMode.CONTENT, () -> null));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.CONTENT, () -> environment.gate.execute("other", "7", environment.user,
                            ProjectWriteGateManager.WriteMode.CONTENT, () -> null))));
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.CONTENT, () -> environment.gate.execute("app", "7", environment.user,
                            ProjectWriteGateManager.WriteMode.VERSION, () -> null))));
            TransactionTemplate separate = new TransactionTemplate(environment.transactions); separate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.CONTENT, () -> separate.execute(inner -> environment.gate.execute("app", "7", environment.user,
                            ProjectWriteGateManager.WriteMode.CONTENT, () -> null)))));
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.CONTENT, () -> { environment.gate.markChanged("app"); return null; }));
            environment.assertCounters(4, 7);
        }
    }

    @Test
    void actualReconciliationRecordsTheSameProjectCountersAndReplayDoesNotBump() {
        Environment environment = new Environment();
        environment.jdbc.execute("create table F_PAGE_DRAFT (PAGE_ID varchar, APPLICATION_ID varchar, PAGE_NAME varchar, IS_DELETED char, PAGE_DEFINITION longtext, APP_PAGE_DEFINITION longtext, LAST_UPDATE_TIME timestamp)");
        environment.jdbc.execute("create table F_PAGE_DEFINE (PAGE_ID varchar, APPLICATION_ID varchar, PAGE_NAME varchar, IS_DELETED char)");
        environment.jdbc.execute("create table F_OPT_API_DRAFT (OPT_API_ID varchar, APPLICATION_ID varchar, OPT_NAME varchar, IS_DELETED char, DATA_OPT_DESC_JSON longtext, SCHEMA_PROPS longtext, TASK_TYPE varchar, LAST_UPDATE_TIME timestamp)");
        environment.jdbc.execute("create table F_OPT_API_INFO (OPT_API_ID varchar, APPLICATION_ID varchar, OPT_NAME varchar, IS_DELETED char)");
        environment.jdbc.execute("create table F_FLOW_DEFINE (FLOW_CODE varchar, FLOW_VERSION int, APPLICATION_ID varchar, FLOW_NAME varchar, IS_DELETED char, FLOW_JSON_DESC longtext, LAST_UPDATE_TIME timestamp)");
        environment.jdbc.update("insert into F_APPLICATION_DOCUMENT (DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_NAME,DOC_CONTENT,IS_DELETED) values ('0123456789abcdef0123456789abcdef','app','requirement','Design','# native source','F')");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = environment.workspace.previewReconciliation("app", null);
            Assertions.assertEquals("7", preview.getString("generation"));
            JSONObject item = preview.getJSONArray("items").getJSONObject(0);
            JSONObject request = JSONObject.of("operationId", "reconcile-1", "clientId", "test", "baseRevision", "0", "expectedGeneration", "7", "items",
                    List.of(JSONObject.of("identity", item.get("identity"), "fingerprint", item.get("fingerprint"))));
            JSONObject result = environment.workspace.reconcile("app", request, environment.user);
            Assertions.assertEquals("4", result.getString("projectRevision")); Assertions.assertEquals("7", result.getString("generation"));
            environment.assertCounters(4, 7);
            Assertions.assertTrue(environment.workspace.reconcile("app", request, environment.user).getBooleanValue("idempotentReplay"));
            environment.assertCounters(4, 7); Assertions.assertEquals("4", environment.workspace.getOperationReceipt("app", "reconcile-1").getJSONObject("result").getString("projectRevision"));
            Assertions.assertEquals("# native source", environment.jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_TYPE='requirement'", String.class));
        }
    }

    @Test
    void applicationRowLockSerializesActualContentAndRejectsAnOldWaitingGeneration() throws Exception {
        Environment environment = new Environment();
        var executor = Executors.newFixedThreadPool(2); CountDownLatch locked = new CountDownLatch(1), release = new CountDownLatch(1), started = new CountDownLatch(1);
        AtomicBoolean staleMutationEntered = new AtomicBoolean();
        try {
            var replacing = executor.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user,
                            ProjectWriteGateManager.WriteMode.VERSION, () -> {
                                locked.countDown(); await(release); environment.jdbc.update("insert into TEST_DESIGN values ('replacement','body')");
                                environment.gate.markChanged("app"); return null;
                            }));
                }
            });
            Assertions.assertTrue(locked.await(5, TimeUnit.SECONDS));
            var stale = executor.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    started.countDown();
                    return Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user,
                            ProjectWriteGateManager.WriteMode.CONTENT, () -> { staleMutationEntered.set(true); environment.jdbc.update("delete from TEST_DESIGN"); environment.gate.markChanged("app"); return null; })));
                }
            });
            Assertions.assertTrue(started.await(5, TimeUnit.SECONDS)); Assertions.assertFalse(staleMutationEntered.get());
            Assertions.assertThrows(TimeoutException.class, () -> stale.get(100, TimeUnit.MILLISECONDS));
            release.countDown(); replacing.get(5, TimeUnit.SECONDS);
            Assertions.assertEquals("PROJECT_GENERATION_CHANGED", ((JSONObject) stale.get(5, TimeUnit.SECONDS).getObjectData()).getString("code"));
            Assertions.assertFalse(staleMutationEntered.get()); environment.assertCounters(4, 8); Assertions.assertEquals(1, environment.designCount());
        } finally { release.countDown(); executor.shutdownNow(); }
    }

    @Test
    void exhaustedCountersRollBackNativeContentAndScopeDoesNotLeak() {
        Environment environment = new Environment(); environment.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=?", Long.MAX_VALUE);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.workspace.commit("app", command("overflow", "0", "7"), environment.user));
            Assertions.assertEquals("0", environment.workspace.getSnapshot("app").getString("revision")); environment.assertCounters(Long.MAX_VALUE, 7);
            environment.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=3");
            environment.workspace.commit("app", command("after-overflow", "0", "7"), environment.user); environment.assertCounters(4, 7);
        }
    }

    private static void await(CountDownLatch latch) {
        try { if (!latch.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("Synthetic lock timeout"); }
        catch (InterruptedException error) { Thread.currentThread().interrupt(); throw new IllegalStateException(error); }
    }

    private static WorkspaceSyncCommitCommand command(String id, String baseRevision, String generation) {
        WorkspaceSyncOperation operation = new WorkspaceSyncOperation(); operation.setKind("metadata"); operation.setNodeId("directory");
        operation.setNode(JSONObject.of("id", "directory", "type", "directory", "name", "Design", "createdAt", 1, "updatedAt", 1));
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand(); command.setOperationId(id); command.setTransactionId(id);
        command.setClientId("test"); command.setBaseRevision(baseRevision); command.setExpectedGeneration(generation); command.setOperations(List.of(operation)); return command;
    }

    private static <T> T proxy(Object target, Class<T> contract, DataSourceTransactionManager transactions) {
        ProxyFactory factory = new ProxyFactory(target); factory.setInterfaces(contract);
        factory.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource())); return contract.cast(factory.getProxy());
    }

    @Test
    void containedNestedScopeStillAuthorizesTheRequestedResourceOrProjectPermissionBeforeMutation() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertResourceAdmin("tenant", "author")).thenThrow(new IllegalStateException("Resource administrator required"));
            Assertions.assertThrows(IllegalStateException.class, () -> environment.transaction.execute(status ->
                    environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () ->
                            environment.gate.executeSharedResourceConfiguration(Map.of("app", "7"), environment.user, () -> {
                                environment.jdbc.update("insert into TEST_DESIGN values ('forbidden-resource','body')"); return null;
                            }))));
            security.reset();
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author")).thenThrow(new IllegalStateException("Project developer required"));
            Assertions.assertThrows(IllegalStateException.class, () -> environment.transaction.execute(status ->
                    environment.gate.executeSharedResourceConfiguration(Map.of("app", "7"), environment.user, () ->
                            environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                                environment.jdbc.update("insert into TEST_DESIGN values ('forbidden-project','body')"); return null;
                            }))));
        }
        Assertions.assertEquals(0, environment.jdbc.queryForObject("select count(*) from TEST_DESIGN", Integer.class));
        environment.assertCounters(3, 7);
    }

    static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == JSONObject.class ? "clob" : field.getType() == java.util.Date.class ? "timestamp"
                    : field.getType() == Long.class ? "bigint" : field.getType() == Integer.class ? "int"
                    : "DOC_CONTENT".equals(column.name()) ? "clob" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        jdbc.execute("create table " + type.getAnnotation(jakarta.persistence.Table.class).name() + " (" + String.join(",", columns) + ")");
    }

    @Test
    void sharedContentLocksAllProjectsAndCountsOnlyMarkedProjectsWithContainedNestedScopes() {
        Environment environment = new Environment();
        environment.jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('other','tenant','T','ZYXWVUTSRQPONMLKJIHGFE',11,9)");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.executeWithoutResult(status -> environment.gate.executeShared(Map.of("other", "9", "app", "7"), environment.user, () -> {
                environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                    environment.jdbc.update("insert into TEST_DESIGN values ('shared','body')"); environment.gate.markChanged("app"); return null;
                });
                environment.gate.markChanged("app");
                Assertions.assertEquals("4", environment.gate.projectState("app").getString("projectRevision"));
                Assertions.assertEquals("11", environment.gate.projectState("other").getString("projectRevision"));
                return null;
            }));
        }
        environment.assertCounters(4, 7);
        Assertions.assertEquals(11L, environment.applications.getObjectById("other").getProjectRevision());
        Assertions.assertEquals(9L, environment.applications.getObjectById("other").getGeneration());
    }

    @Test
    void sharedStaleGenerationScopeExpansionAndCounterFailureRollBackEveryProjectAndBody() {
        Environment environment = new Environment();
        environment.jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('other','tenant','T','ZYXWVUTSRQPONMLKJIHGFE',11,9)");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.executeShared(Map.of("app", "7", "other", "8"), environment.user, () -> {
                Assertions.fail("All project generations must be checked before any mutation"); return null;
            })));
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () ->
                environment.gate.executeShared(Map.of("app", "7", "other", "9"), environment.user, () -> null))));
            environment.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=? where APPLICATION_ID='other'", Long.MAX_VALUE);
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.executeShared(Map.of("app", "7", "other", "9"), environment.user, () -> {
                environment.jdbc.update("insert into TEST_DESIGN values ('shared','body')");
                environment.gate.markChanged("app"); environment.gate.markChanged("other"); return null;
            })));
        }
        environment.assertCounters(3, 7); Assertions.assertEquals(0, environment.designCount());
        Assertions.assertEquals(Long.MAX_VALUE, environment.applications.getObjectById("other").getProjectRevision());
    }

    @Test
    void sharedResourceConfigurationAuthorizesActualTenantsAndAllowsIndependentEmptyScope() {
        Environment environment = new Environment();
        environment.jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('other','other-tenant','T','ZYXWVUTSRQPONMLKJIHGFE',11,9)");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.executeWithoutResult(status -> environment.gate.executeSharedResourceConfiguration(Map.of("app", "7", "other", "9"), environment.user, () -> {
                environment.gate.markChanged("app"); environment.gate.markChanged("other"); return null;
            }));
            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant", "author"));
            security.verify(() -> SecurityMetadata.assertResourceAdmin("other-tenant", "author"));
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper(Mockito.anyString(), Mockito.anyString(), Mockito.anyString()), Mockito.never());
            environment.transaction.executeWithoutResult(status -> environment.gate.executeShared(Map.of(), environment.user, () -> null));
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status ->
                    environment.gate.executeShared(Map.of(), environment.user, () -> { environment.gate.markChanged("app"); return null; })));
        }
        environment.assertCounters(4, 7);
        Assertions.assertEquals(12L, environment.applications.getObjectById("other").getProjectRevision());
    }

    @Test
    void sharedAndNestedScopesCompareExactBigintValuesBeyondTheBoxedLongCache() {
        Environment environment = new Environment(); long generation = 9007199254740993L;
        environment.jdbc.update("update F_APPLICATION_INFO set GENERATION=?", generation);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.executeWithoutResult(status -> environment.gate.executeShared(Map.of("app", Long.toString(generation)), environment.user, () -> {
                environment.gate.execute("app", Long.toString(generation), environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                    environment.jdbc.update("insert into TEST_DESIGN values ('bigint','body')"); environment.gate.markChanged("app"); return null;
                }); return null;
            }));
        }
        environment.assertCounters(4, generation); Assertions.assertEquals(1, environment.designCount());
    }

    static final class Environment {
        final JdbcTemplate jdbc;
        final ApplicationInfoDao applications;
        final DataSourceTransactionManager transactions;
        final TransactionTemplate transaction;
        final ProjectWriteGateManager gate;
        final WorkspaceSyncManager workspace;
        final UserInfo user = new UserInfo();
        Environment() {
            var source = new DriverManagerDataSource("jdbc:h2:mem:project_write_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000", "sa", "");
            jdbc = new JdbcTemplate(source); schema(jdbc, ApplicationInfo.class); schema(jdbc, ApplicationDocument.class);
            jdbc.execute("create table TEST_DESIGN (OBJECT_ID varchar(32) primary key, CONTENT varchar(2000))");
            jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('app','tenant','T','ABCDEFGHIJKLMNOPQRSTUV',3,7)");
            applications = new ApplicationInfoDao(); applications.setDataSource(source); transactions = new DataSourceTransactionManager(source); transaction = new TransactionTemplate(transactions);
            ProjectWriteGateManagerImpl implementation = new ProjectWriteGateManagerImpl(); ReflectionTestUtils.setField(implementation, "applicationInfoDao", applications);
            gate = proxy(implementation, ProjectWriteGateManager.class, transactions);
            ApplicationDocumentDao documents = new ApplicationDocumentDao(); documents.setDataSource(source);
            ApplicationDocumentManagerImpl documentManager = new ApplicationDocumentManagerImpl(); ReflectionTestUtils.setField(documentManager, "applicationDocumentDao", documents);
            ApplicationDocumentManager documentService = proxy(documentManager, ApplicationDocumentManager.class, transactions);
            WorkspaceSyncManagerImpl workspaceManager = new WorkspaceSyncManagerImpl(); ReflectionTestUtils.setField(workspaceManager, "applicationDocumentManager", documentService);
            ReflectionTestUtils.setField(workspaceManager, "applicationInfoDao", applications); ReflectionTestUtils.setField(workspaceManager, "projectWriteGateManager", gate);
            WorkspaceReconciliationDao inventory = new WorkspaceReconciliationDao(); ReflectionTestUtils.setField(inventory, "documents", documents);
            ReflectionTestUtils.setField(workspaceManager, "reconciliationDao", inventory);
            workspace = proxy(workspaceManager, WorkspaceSyncManager.class, transactions); user.setUserCode("author");
            transaction.executeWithoutResult(status -> documentService.saveSingletonDocument("app", "workspace",
                    "{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},\"fileTree\":{\"nodes\":[],\"tombstones\":[]}}", "author"));
        }
        void assertCounters(long revision, long generation) {
            ApplicationInfo application = applications.getObjectById("app"); Assertions.assertEquals(revision, application.getProjectRevision()); Assertions.assertEquals(generation, application.getGeneration());
        }
        int designCount() { return jdbc.queryForObject("select count(*) from TEST_DESIGN", Integer.class); }
    }
}
