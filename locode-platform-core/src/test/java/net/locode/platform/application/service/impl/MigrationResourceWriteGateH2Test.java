package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.migration.service.MigrationNativeAdapter;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.service.UserInfoManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class MigrationResourceWriteGateH2Test {
    @Test
    void taskCreationFreezesGenerationAndTwoBindingsJoinOneOriginalGenerationScope() {
        var environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String frozen = environment.platform.transaction.execute(status -> environment.adapter.captureTargetProjectGeneration("author"));
            Assertions.assertEquals("7", frozen);
            environment.platform.transaction.executeWithoutResult(status -> environment.adapter.withResourceConfiguration(frozen, "author", () -> {
                environment.adapter.associateCatalog("one", "author", frozen);
                environment.adapter.associateCatalog("two", "author", frozen); return null;
            }));
            Assertions.assertEquals(2, environment.platform.designCount());
            Assertions.assertEquals(4L, environment.platform.jdbc.queryForObject("select PROJECT_REVISION from F_APPLICATION_INFO", Long.class));
            Assertions.assertEquals(7L, environment.platform.jdbc.queryForObject("select GENERATION from F_APPLICATION_INFO", Long.class));
            Mockito.verify(environment.resources).configureApplicationResources(Mockito.argThat(resource -> "one".equals(resource.getResourceId())), Mockito.eq("7"), Mockito.eq(environment.platform.user));
            Mockito.verify(environment.resources).configureApplicationResources(Mockito.argThat(resource -> "two".equals(resource.getResourceId())), Mockito.eq("7"), Mockito.eq(environment.platform.user));
        }
    }

    @Test
    void oldFrozenTaskGenerationNeverGetsReplacedWithTheCurrentServerValue() {
        var environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String frozen = environment.platform.transaction.execute(status -> environment.adapter.captureTargetProjectGeneration("author"));
            environment.platform.transaction.executeWithoutResult(status -> environment.platform.gate.execute(MigrationPolicy.APPLICATION, frozen,
                    environment.platform.user, ProjectWriteGateManager.WriteMode.VERSION, () -> { environment.platform.gate.markChanged(MigrationPolicy.APPLICATION); return null; }));
            Assertions.assertThrows(ObjectException.class, () -> environment.platform.transaction.execute(status ->
                    environment.adapter.withResourceConfiguration(frozen, "author", () -> { environment.adapter.associateCatalog("one", "author", frozen); return null; })));
            Assertions.assertThrows(ObjectException.class, () -> environment.platform.transaction.execute(status ->
                    environment.adapter.withResourceConfiguration(null, "author", () -> { environment.adapter.associateCatalog("one", "author", null); return null; })));
            Mockito.verifyNoInteractions(environment.resources, environment.dictionaries); Assertions.assertEquals(0, environment.platform.designCount());
            Assertions.assertEquals(8L, environment.platform.jdbc.queryForObject("select GENERATION from F_APPLICATION_INFO", Long.class));
        }
        Assertions.assertThrows(ObjectException.class, () -> environment.adapter.captureTargetProjectGeneration("author"));
    }

    private static final class Environment {
        final ProjectWriteGateManagerH2Test.Environment platform = new ProjectWriteGateManagerH2Test.Environment();
        final ApplicationResourcesManager resources = Mockito.mock(ApplicationResourcesManager.class);
        final DictionaryManager dictionaries = Mockito.mock(DictionaryManager.class);
        final MigrationNativeAdapter adapter;
        Environment() {
            platform.jdbc.update("update F_APPLICATION_INFO set APPLICATION_ID=?,TOP_UNIT=?", MigrationPolicy.APPLICATION, MigrationPolicy.TENANT);
            UserInfoManager users = Mockito.mock(UserInfoManager.class); Mockito.when(users.getUserByCode("author")).thenReturn(platform.user);
            for (String key : List.of("one", "two")) {
                DataCatalog catalog = new DataCatalog(); catalog.setCatalogCode(key); catalog.setTopUnit(MigrationPolicy.TENANT);
                Mockito.lenient().when(dictionaries.getDataCatalog(key)).thenReturn(catalog);
            }
            Mockito.lenient().when(resources.listApplicationResources(MigrationPolicy.APPLICATION, "2", null)).thenReturn(List.of());
            Mockito.lenient().doAnswer(call -> {
                ApplicationResources resource = call.getArgument(0);
                platform.gate.requireScope(MigrationPolicy.APPLICATION, ProjectWriteGateManager.WriteMode.CONTENT);
                platform.jdbc.update("insert into TEST_DESIGN values (?, 'binding')", resource.getResourceId());
                platform.gate.markChanged(MigrationPolicy.APPLICATION); return null;
            }).when(resources).configureApplicationResources(Mockito.any(), Mockito.anyString(), Mockito.any());
            adapter = new MigrationNativeAdapter(users, null, null, dictionaries, null, resources, platform.applications.getDataSource());
            ReflectionTestUtils.setField(adapter, "applications", platform.applications);
            ReflectionTestUtils.setField(adapter, "projectWriteGateManager", platform.gate);
        }
    }
}
