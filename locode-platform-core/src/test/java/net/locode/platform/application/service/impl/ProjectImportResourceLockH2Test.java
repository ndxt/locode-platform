package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.ProjectResourceWriteManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.util.AopTestUtils;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

/** Actual H2 transactions prove related row locks and rollback; these do not prove MySQL gap locks or optimizer plans. */
class ProjectImportResourceLockH2Test {
    @Test
    void staleUnassociatedResourceWriteAndImportUseServiceBeforeAssociationWithoutADeadlock() throws Exception {
        Environment environment = new Environment();
        environment.jdbc.update("delete from F_APPLICATION_RESOURCES where RESOURCE_ID='target-db'");
        ProjectResourceWriteManager sharedWrites = new ProjectResourceWriteManager();
        DataServiceDao originalServices = new DataServiceDao(); originalServices.setDataSource(environment.source);
        DataServiceDao sharedServices = Mockito.spy(originalServices), importServices = Mockito.spy(originalServices);
        ReflectionTestUtils.setField(sharedWrites, "applications", environment.applications); ReflectionTestUtils.setField(sharedWrites, "services", sharedServices);
        ReflectionTestUtils.setField(sharedWrites, "resourcePermissions", Mockito.mock(ApplicationResourcesManager.class)); ReflectionTestUtils.setField(sharedWrites, "gate", environment.gate); ReflectionTestUtils.setField(sharedWrites, "cache", Mockito.mock(MetaDataCache.class));
        var staleTargets = sharedWrites.resolve(java.util.Set.of("target-db"), List.of(), List.of(), List.of());
        // The preview was made while unassociated, then a normal binding became visible before execution.
        environment.jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values ('B','tenant','target-db','1','W')");
        Object verifier = AopTestUtils.getTargetObject(environment.verifier); ReflectionTestUtils.setField(verifier, "services", importServices);
        CountDownLatch serviceHeld = new CountDownLatch(1), importerRequestsService = new CountDownLatch(1);
        Mockito.doAnswer(call -> {
            Object rows = call.callRealMethod(); serviceHeld.countDown();
            if (!importerRequestsService.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("Importer did not reach the service lock"); return rows;
        }).when(sharedServices).listObjectsBySql(Mockito.argThat(sql -> sql != null && sql.contains("for update")), Mockito.any(Object[].class));
        Mockito.doAnswer(call -> { importerRequestsService.countDown(); return call.callRealMethod(); })
                .when(importServices).listObjectsBySql(Mockito.argThat(sql -> sql != null && sql.contains("for update")), Mockito.any(Object[].class));
        var mutationReached = new java.util.concurrent.atomic.AtomicBoolean(); var workers = Executors.newFixedThreadPool(2);
        try {
            var staleWrite = workers.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "author", "tenant")).thenReturn(ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN);
                    return Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status ->
                            sharedWrites.execute(staleTargets, Map.of(), environment.user, () -> { mutationReached.set(true); return null; })));
                }
            });
            Assertions.assertTrue(serviceHeld.await(5, TimeUnit.SECONDS));
            var imported = workers.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    return environment.transaction.execute(status -> environment.gate.execute("B", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                        var definitions = List.of(environment.definitions.get(0)); var bindings = List.of(environment.bindings.get(0));
                        var proof = environment.verifier.lockForImport(environment.application(), definitions, bindings, List.of());
                        return proof.proveBindings(environment.application(), environment.user, definitions, bindings).get(bindings.get(0).source());
                    }));
                }
            });
            ObjectException rejected = staleWrite.get(5, TimeUnit.SECONDS);
            Assertions.assertEquals("PROJECT_SHARED_RESOURCE_CHANGED", ((JSONObject) rejected.getObjectData()).getString("code"));
            var proof = imported.get(5, TimeUnit.SECONDS);
            Assertions.assertTrue(proof.authorized()); Assertions.assertTrue(proof.compatible()); Assertions.assertEquals("W", proof.allowedAccess());
            Assertions.assertFalse(mutationReached.get()); Assertions.assertEquals(0, environment.jdbc.queryForObject("select count(*) from TEST_IMPORT_WRITE", Integer.class));
            Assertions.assertEquals(3L, environment.applications.getObjectById("B").getProjectRevision()); Assertions.assertEquals(7L, environment.applications.getObjectById("B").getGeneration());
        } finally { workers.shutdownNow(); }
    }

    @Test
    void currentProofHoldsActualAuthorityServiceAndDictionaryChildRowsUntilCommit() throws Exception {
        Environment environment = new Environment(); var executor = Executors.newFixedThreadPool(3);
        List<Future<Integer>> updates = new ArrayList<>(); CountDownLatch attempted = new CountDownLatch(3);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("B", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                ProjectImportBindingVerifier current = environment.verifier.lockForImport(environment.application(), environment.definitions, environment.bindings, List.of());
                for (String sql : List.of("update F_APPLICATION_RESOURCES set ASSOCIATION_TYPE='R' where APPLICATION_ID='B' and RESOURCE_ID='target-db'",
                        "update F_DATA_SERVICE set SERVICE_TYPE='R' where SERVICE_ID='target-db'",
                        "update F_DATA_DICTIONARY set DATA_VALUE='changed' where CATALOG_CODE='target-cat' and DATA_CODE='one'")) {
                    updates.add(executor.submit(() -> { attempted.countDown(); return environment.jdbc.update(sql); }));
                }
                try {
                    Assertions.assertTrue(attempted.await(2, TimeUnit.SECONDS));
                    for (Future<Integer> update : updates) Assertions.assertThrows(TimeoutException.class, () -> update.get(100, TimeUnit.MILLISECONDS));
                } catch (InterruptedException error) { throw new AssertionError(error); }
                var proofs = current.proveBindings(environment.application(), environment.user, environment.definitions, environment.bindings);
                Assertions.assertTrue(proofs.values().stream().allMatch(value -> value.authorized() && value.compatible()));
                Assertions.assertEquals("W", proofs.get(environment.bindings.get(0).source()).allowedAccess());
                return null;
            }));
            for (Future<Integer> update : updates) Assertions.assertEquals(1, update.get(5, TimeUnit.SECONDS));
            var after = environment.verifier.proveBindings(environment.application(), environment.user, environment.definitions, environment.bindings);
            Assertions.assertEquals("R", after.get(environment.bindings.get(0).source()).allowedAccess());
            Assertions.assertFalse(after.get(environment.bindings.get(0).source()).compatible());
            Assertions.assertFalse(after.get(environment.bindings.get(1).source()).compatible());
            Assertions.assertEquals(3L, environment.applications.getObjectById("B").getProjectRevision());
        } finally { executor.shutdownNow(); }
    }

    @Test
    void revokedActualAuthorityFailsCurrentProofAndRollsBackDomainAndVersionCounters() {
        Environment environment = new Environment(); environment.jdbc.update("update F_APPLICATION_RESOURCES set TOP_UNIT='foreign' where APPLICATION_ID='B'");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("B", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                ProjectImportBindingVerifier current = environment.verifier.lockForImport(environment.application(), environment.definitions, environment.bindings, List.of());
                environment.jdbc.update("insert into TEST_IMPORT_WRITE values ('domain-change')"); environment.gate.markChanged("B");
                var proof = current.proveBindings(environment.application(), environment.user, environment.definitions, environment.bindings).get(environment.bindings.get(0).source());
                Assertions.assertFalse(proof.authorized());
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic import rejects the actual revoked authority");
            })));
        }
        Assertions.assertEquals(0, environment.jdbc.queryForObject("select count(*) from TEST_IMPORT_WRITE", Integer.class));
        Assertions.assertEquals(3L, environment.applications.getObjectById("B").getProjectRevision());
        Assertions.assertEquals(7L, environment.applications.getObjectById("B").getGeneration());
    }

    @Test
    void mandatoryVersionScopeAndExactFrozenEvidencePreventReusingAnUnlockedProof() {
        Environment environment = new Environment(); AtomicReference<ProjectImportBindingVerifier> retained = new AtomicReference<>();
        Assertions.assertThrows(IllegalTransactionStateException.class, () -> environment.verifier.lockForImport(environment.application(), environment.definitions, environment.bindings, List.of()));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("B", "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> environment.verifier.lockForImport(environment.application(), environment.definitions, environment.bindings, List.of()))));
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("B", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                var current = environment.verifier.lockForImport(environment.application(), environment.definitions, environment.bindings, List.of()); retained.set(current);
                Assertions.assertThrows(ObjectException.class, () -> current.proveBindings(environment.application(), environment.user, List.of(), environment.bindings));
                Assertions.assertThrows(ObjectException.class, () -> current.proveBindings(environment.application(), environment.user, environment.definitions, List.of())); return null;
            }));
            Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.execute("B", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION,
                    () -> retained.get().proveBindings(environment.application(), environment.user, environment.definitions, environment.bindings))));
        }
    }

    private static final class Environment {
        final DriverManagerDataSource source = new DriverManagerDataSource("jdbc:h2:mem:import_resource_lock_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000", "sa", "");
        final JdbcTemplate jdbc = new JdbcTemplate(source);
        final DataSourceTransactionManager transactions = new DataSourceTransactionManager(source);
        final TransactionTemplate transaction = new TransactionTemplate(transactions);
        final ApplicationInfoDao applications = new ApplicationInfoDao();
        final ProjectWriteGateManager gate;
        final ProjectImportBindingVerifier verifier;
        final UserInfo user = new UserInfo();
        final List<Binding> bindings = List.of(binding("service", "serviceId", "source-db", "target-db"), binding("catalog", "catalogCode", "source-cat", "target-cat"));
        final List<ProjectImportDefinition> definitions;
        Environment() {
            for (Class<?> type : List.of(ApplicationInfo.class, ApplicationResources.class, DataService.class, DataCatalog.class, DataDictionary.class)) schema(type);
            jdbc.execute("create table TEST_IMPORT_WRITE (OBJECT_ID varchar(64) primary key)");
            jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('B','tenant','T',?,3,7)", "B".repeat(22));
            jdbc.update("insert into F_DATA_SERVICE (SERVICE_ID,TOP_UNIT,SERVICE_TYPE) values ('target-db','tenant','D')");
            jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values ('B','tenant','target-db','1','W')");
            jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE,FIELD_DESC) values ('target-cat','tenant','L','D','{}')");
            DataDictionary row = new DataDictionary(); row.setCatalogCode("source-cat"); row.setDataCode("one"); row.setDataValue("value");
            JSONObject dictionary = ProjectSnapshotDatabaseLoader.entity(row);
            // Actual source PO defaults participate in the dictionary value contract.
            var catalog = JSONObject.of("catalogType", "L", "fieldDesc", new JSONObject(), "dataDictionaries", List.of(dictionary));
            definitions = List.of(ProjectImportDefinition.of("service", JSONObject.of("serviceId", "source-db"), "CURRENT", null, "TENANT", null, JSONObject.of("serviceId", "source-db", "serviceType", "D")),
                    ProjectImportDefinition.of("catalog", JSONObject.of("catalogCode", "source-cat"), "CURRENT", null, "TENANT", null, catalog));
            jdbc.update("insert into F_DATA_DICTIONARY (CATALOG_CODE,DATA_CODE,DATA_VALUE,DATA_STATUS,DATA_STYLE,DATA_ORDER) values ('target-cat','one','value',?,?,?)", row.getDataStatus(), row.getDataStyle(), row.getDataOrder());
            applications.setDataSource(source); user.setUserCode("author");
            ProjectWriteGateManagerImpl gateImpl = new ProjectWriteGateManagerImpl(); ReflectionTestUtils.setField(gateImpl, "applicationInfoDao", applications); gate = proxy(gateImpl, ProjectWriteGateManager.class);
            ProjectImportBindingVerifierImpl implementation = new ProjectImportBindingVerifierImpl(); ReflectionTestUtils.setField(implementation, "applications", applications); ReflectionTestUtils.setField(implementation, "writeGate", gate);
            ProjectImportNativeTargetLoader nativeTargets = new ProjectImportNativeTargetLoader(); ReflectionTestUtils.setField(nativeTargets, "applications", applications);
            ReflectionTestUtils.setField(implementation, "nativeTargets", nativeTargets);
            inject(implementation, "resources", new ApplicationResourcesDao()); inject(implementation, "services", new DataServiceDao());
            inject(implementation, "catalogs", new DataCatalogDao()); inject(implementation, "dictionaries", new DataDictionaryDao()); verifier = proxy(implementation, ProjectImportBindingVerifier.class);
        }
        ApplicationInfo application() { return applications.getObjectById("B"); }
        private <T> T proxy(Object target, Class<T> contract) { ProxyFactory factory = new ProxyFactory(target); factory.setInterfaces(contract); factory.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource())); return contract.cast(factory.getProxy()); }
        private void inject(Object owner, String field, BaseDaoImpl<?, ?> dao) { dao.setDataSource(source); ReflectionTestUtils.setField(owner, field, dao); }
        private void schema(Class<?> type) {
            List<String> columns = new ArrayList<>(), keys = new ArrayList<>();
            for (Field field : type.getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class); if (column == null) continue;
                String sqlType = field.getType() == JSONObject.class ? "clob" : java.util.Date.class.isAssignableFrom(field.getType()) ? "timestamp"
                        : field.getType() == Long.class ? "bigint" : field.getType() == Integer.class ? "int" : "varchar(2000)";
                columns.add(column.name() + " " + sqlType); if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
            }
            if (!keys.isEmpty()) columns.add("primary key (" + String.join(",", keys) + ")");
            jdbc.execute("create table " + type.getAnnotation(jakarta.persistence.Table.class).name() + " (" + String.join(",", columns) + ")");
        }
    }
    private static Binding binding(String kind, String field, String from, String to) { return new Binding(TypedKey.of(kind, JSONObject.of(field, from)), TypedKey.of(kind, JSONObject.of(field, to)), "RESOURCE", "R", "a".repeat(64)); }
}
