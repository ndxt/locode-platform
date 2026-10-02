package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.impl.ProjectWriteGateManagerImpl;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

/** Actual App/service/table/association rows and one platform transaction, including shared Apps. */
class ProjectResourceWriteManagerH2Test {
    @Test
    void sharedMutationCountsEachActualProjectOnceAndPreservesRuntimeRows() {
        Environment env = new Environment();
        var target = env.target();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.tx.executeWithoutResult(status -> env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> {
                env.jdbc.update("update F_TABLE_STRUCT set METADATA_JSON=? where TABLE_ID='draft'", "{\"columns\":[\"new\"]}");
                env.jdbc.update("update F_META_TABLE set TABLE_LABEL_NAME='new' where TABLE_ID='meta'");
                return null;
            }));
            env.counters("B", 8, 2); env.counters("C", 9, 3);
            Assertions.assertEquals("preserved", env.jdbc.queryForObject("select V from RUNTIME_SENTINEL", String.class));
            Mockito.verify(env.cache).evictAll();
        }
    }

    @Test
    void nativeNoopAndAnyLaterTransactionFailureDoNotAdvanceCounters() {
        Environment env = new Environment(); var target = env.target();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.tx.executeWithoutResult(status -> env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> null));
            env.counters("B", 7, 2); env.counters("C", 8, 3);
            Mockito.verifyNoInteractions(env.cache);
            Assertions.assertThrows(IllegalStateException.class, () -> env.tx.executeWithoutResult(status -> {
                env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> {
                    env.jdbc.update("update F_TABLE_STRUCT set METADATA_JSON='{}' where TABLE_ID='draft'"); return null;
                });
                throw new IllegalStateException("Failure after table and App counter mutation");
            }));
            env.counters("B", 7, 2); env.counters("C", 8, 3);
            Assertions.assertEquals("{\"columns\":[]}", env.jdbc.queryForObject("select METADATA_JSON from F_TABLE_STRUCT where TABLE_ID='draft'", String.class));
            Mockito.verify(env.cache).evictAll();
        }
    }

    @Test
    void staleGenerationMissingSharedAppAndOwnershipDriftNeverEnterMutation() {
        Environment env = new Environment(); var target = env.target();
        var invoked = new java.util.concurrent.atomic.AtomicBoolean();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (Map<String, String> evidence : List.of(Map.of("B", "1", "C", "3"), Map.of("B", "2")))
                Assertions.assertThrows(ObjectException.class, () -> env.tx.executeWithoutResult(status -> env.writes.execute(target, evidence, env.user, () -> { invoked.set(true); return null; })));
            env.jdbc.update("update F_TABLE_STRUCT set SERVICE_ID='other' where TABLE_ID='draft'");
            Assertions.assertThrows(ObjectException.class, () -> env.tx.executeWithoutResult(status -> env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> { invoked.set(true); return null; })));
            Assertions.assertFalse(invoked.get()); env.counters("B", 7, 2); env.counters("C", 8, 3);
        }
    }

    @Test
    void resourceAdminAuthorityAndActualDeveloperAuthorityAreBothEnforced() {
        Environment env = new Environment(); var target = env.target();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "C", "developer"))
                    .thenThrow(new ObjectException(403, "Denied fixture project"));
            Assertions.assertThrows(ObjectException.class, () -> env.tx.executeWithoutResult(status -> env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> null)));
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "developer", "tenant"))
                    .thenReturn(net.locode.platform.framework.dictionary.ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN);
            env.tx.executeWithoutResult(status -> env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> null));
            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant", "developer"), Mockito.atLeast(2));
            Mockito.verify(env.permissions).assertDataServicePower("service", "developer");
        }
    }

    @Test
    void baselineContainsAllActualBindingsAndNewBindingRequiresNewEditorBaseline() {
        Environment env = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(JSONObject.of("B", "2", "C", "3"), env.writes.readState("service", env.user).getJSONObject("expectedGenerations"));
            var target = env.target();
            env.jdbc.update("delete from F_APPLICATION_RESOURCES where APPLICATION_ID='C'");
            Assertions.assertThrows(ObjectException.class, () -> env.tx.executeWithoutResult(status -> env.writes.execute(target, Map.of("B", "2", "C", "3"), env.user, () -> null)));
            env.counters("B", 7, 2); env.counters("C", 8, 3);
        }
    }

    private static class Environment {
        final JdbcTemplate jdbc;
        final TransactionTemplate tx;
        final ProjectResourceWriteManager writes = new ProjectResourceWriteManager();
        final MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        final ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class);
        final UserInfo user = new UserInfo();
        Environment() {
            var data = new DriverManagerDataSource("jdbc:h2:mem:shared_resource_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
            jdbc = new JdbcTemplate(data); tx = new TransactionTemplate(new DataSourceTransactionManager(data));
            List<String> columns = new ArrayList<>();
            for (var field : ApplicationInfo.class.getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class); if (column == null) continue;
                String type = field.getType() == Long.class ? "bigint" : field.getType() == Date.class ? "timestamp" : field.getType() == JSONObject.class ? "clob" : "varchar(2000)";
                columns.add(column.name() + " " + type + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
            }
            jdbc.execute("create table F_APPLICATION_INFO(" + String.join(",", columns) + ")");
            jdbc.execute("create table F_DATA_SERVICE(SERVICE_ID varchar(32) primary key,TOP_UNIT varchar(32))");
            jdbc.execute("create table F_APPLICATION_RESOURCES(APPLICATION_ID varchar(32),RESOURCE_ID varchar(32),RESOURCE_TYPE varchar(1),primary key(APPLICATION_ID,RESOURCE_ID))");
            jdbc.execute("create table F_TABLE_STRUCT(TABLE_ID varchar(32) primary key,SERVICE_ID varchar(32),METADATA_JSON clob)");
            jdbc.execute("create table F_META_TABLE(TABLE_ID varchar(32) primary key,SERVICE_ID varchar(32),TABLE_LABEL_NAME varchar(100))");
            jdbc.execute("create table F_META_COLUMN(TABLE_ID varchar(32),COLUMN_NAME varchar(100),primary key(TABLE_ID,COLUMN_NAME))");
            jdbc.execute("create table F_META_RELATION(RELATION_ID varchar(32) primary key,PARENT_TABLE_ID varchar(32),CHILD_TABLE_ID varchar(32))");
            jdbc.execute("create table RUNTIME_SENTINEL(V varchar(100))");
            jdbc.update("insert into RUNTIME_SENTINEL values('preserved')");
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values('B','tenant','T',?,7,2)", "B".repeat(22));
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values('C','tenant','T',?,8,3)", "C".repeat(22));
            jdbc.update("insert into F_DATA_SERVICE values('service','tenant')");
            jdbc.update("insert into F_APPLICATION_RESOURCES values('B','service','1'),('C','service','1')");
            jdbc.update("insert into F_TABLE_STRUCT values('draft','service','{\"columns\":[]}')");
            jdbc.update("insert into F_META_TABLE values('meta','service','original')");
            ApplicationInfoDao apps = new ApplicationInfoDao(); apps.setDataSource(data);
            DataServiceDao serviceDao = new DataServiceDao(); serviceDao.setDataSource(data);
            ProjectWriteGateManagerImpl gate = new ProjectWriteGateManagerImpl(); ReflectionTestUtils.setField(gate, "applicationInfoDao", apps);
            ReflectionTestUtils.setField(writes, "applications", apps); ReflectionTestUtils.setField(writes, "services", serviceDao);
            ReflectionTestUtils.setField(writes, "gate", gate); ReflectionTestUtils.setField(writes, "resourcePermissions", permissions); ReflectionTestUtils.setField(writes, "cache", cache);
            user.setUserCode("developer");
        }
        ProjectResourceWriteManager.Targets target() { return writes.resolve(Set.of(), List.of("draft"), List.of(), List.of()); }
        void counters(String id, long revision, long generation) {
            Assertions.assertEquals(revision, jdbc.queryForObject("select PROJECT_REVISION from F_APPLICATION_INFO where APPLICATION_ID=?", Long.class, id));
            Assertions.assertEquals(generation, jdbc.queryForObject("select GENERATION from F_APPLICATION_INFO where APPLICATION_ID=?", Long.class, id));
        }
    }
}
