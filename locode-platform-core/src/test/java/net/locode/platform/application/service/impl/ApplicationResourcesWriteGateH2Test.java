package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.impl.BuiltInH2DatabaseLocator;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.List;

/** Real binding/design/counter transaction; mocked resource DAO only provides an observable native write seam. */
class ApplicationResourcesWriteGateH2Test {
    @Test
    void bindingAndGeneratedErDocumentJoinOneContentScopeAndResourceAdminReadKeepsOriginalAuthority() {
        var environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic project permission denial"));
            environment.manager.configureApplicationResources(binding(), "7", environment.platform.user);
            environment.platform.assertCounters(4, 7);
            Assertions.assertEquals(1, environment.platform.designCount());
            Assertions.assertEquals(1, environment.platform.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_TYPE='tableDesign'", Integer.class));
            Assertions.assertEquals("1", environment.platform.workspace.getSnapshot("app").getString("revision"));
            Assertions.assertEquals("7", environment.manager.getResourceConfigurationState("app", environment.platform.user).getString("generation"));
            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant", "author"), Mockito.atLeastOnce());
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"), Mockito.never());
        }
    }

    @Test
    void staleGenerationAndDeniedResourceAuthorityRejectBeforeBindingAndDocumentReads() {
        var environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> environment.manager.configureApplicationResources(binding(), "6", environment.platform.user));
            security.when(() -> SecurityMetadata.assertResourceAdmin("tenant", "author"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic resource permission denial"));
            Assertions.assertThrows(ObjectException.class, () -> environment.manager.configureApplicationResources(binding(), "7", environment.platform.user));
        }
        Mockito.verifyNoInteractions(environment.resources, environment.services); environment.platform.assertCounters(3, 7);
        Assertions.assertEquals(0, environment.platform.designCount());
    }

    @Test
    void failureAfterBindingAndWorkspaceMutationRollsBackAllPlatformRowsAndCounters() {
        var environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(IllegalStateException.class, () -> environment.platform.transaction.execute(status -> {
                environment.manager.configureApplicationResources(binding(), "7", environment.platform.user);
                throw new IllegalStateException("Synthetic failure after generated ER document");
            }));
        }
        environment.platform.assertCounters(3, 7); Assertions.assertEquals(0, environment.platform.designCount());
        Assertions.assertEquals(0, environment.platform.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_TYPE='tableDesign'", Integer.class));
        Assertions.assertEquals("0", environment.platform.workspace.getSnapshot("app").getString("revision"));
    }

    @Test
    void h2RetryAfterPlatformFailureCreatesBindingAndDesignOnceAndRepeatsWithoutCounterChanges() {
        var environment = new Environment(true);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(IllegalStateException.class, () -> environment.platform.transaction.execute(status -> {
                environment.manager.ensureBuiltInH2Resources("app", "7", environment.platform.user);
                throw new IllegalStateException("Synthetic failure after generated ER document");
            }));
            environment.platform.assertCounters(3, 7);
            Assertions.assertEquals(0, environment.platform.designCount());
            Assertions.assertEquals(0, environment.platform.jdbc.queryForObject(
                    "select count(*) from F_APPLICATION_DOCUMENT where DOC_TYPE='tableDesign'", Integer.class));

            environment.manager.ensureBuiltInH2Resources("app", "7", environment.platform.user);
            environment.manager.ensureBuiltInH2Resources("app", "7", environment.platform.user);

            environment.platform.assertCounters(4, 7);
            Assertions.assertEquals(1, environment.platform.designCount());
            Assertions.assertEquals(1, environment.platform.jdbc.queryForObject(
                    "select count(*) from F_APPLICATION_DOCUMENT where DOC_TYPE='tableDesign'", Integer.class));
            Assertions.assertEquals("1", environment.platform.workspace.getSnapshot("app").getString("revision"));
        }
    }

    @Test
    void h2RetryWithOldGenerationCannotReadOrRepairPlatformBinding() {
        var environment = new Environment(true);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class,
                    () -> environment.manager.ensureBuiltInH2Resources("app", "6", environment.platform.user));
        }
        Mockito.verifyNoInteractions(environment.resources, environment.services);
        environment.platform.assertCounters(3, 7);
        Assertions.assertEquals(0, environment.platform.designCount());
    }

    private static ApplicationResources binding() {
        ApplicationResources resource = new ApplicationResources(); resource.setApplicationId("app");
        resource.setTopUnit("forged-tenant"); resource.setResourceId("database"); resource.setResourceType("1"); return resource;
    }
    private static final class Environment {
        final ProjectWriteGateManagerH2Test.Environment platform = new ProjectWriteGateManagerH2Test.Environment();
        final ApplicationResourcesDao resources = Mockito.mock(ApplicationResourcesDao.class);
        final DataServiceDao services = Mockito.mock(DataServiceDao.class);
        final ApplicationResourcesManager manager;
        Environment() { this(false); }
        Environment(boolean builtInH2) {
            Mockito.lenient().when(resources.listObjectsByProperties(Mockito.anyMap())).thenReturn(List.of());
            Mockito.lenient().when(resources.isResourceExist(Mockito.eq("app"), Mockito.anyString()))
                    .thenAnswer(call -> platform.designCount() != 0);
            Mockito.lenient().doAnswer(call -> { platform.jdbc.update("insert into TEST_DESIGN values ('binding','resource')"); return null; }).when(resources).saveNewObject(Mockito.any(ApplicationResources.class));
            DataService service = new DataService(); service.setServiceId(builtInH2 ? "app_H2" : "database"); service.setServiceType(DataService.TYPE_DATABASE);
            service.setServiceName("Database"); service.setTopUnit("tenant"); Mockito.lenient().when(services.getDataServiceById(service.getServiceId())).thenReturn(service);
            service.setServiceUrl("jdbc:h2:file:C:/configured/h2/app");
            BuiltInH2DatabaseLocator locator = Mockito.mock(BuiltInH2DatabaseLocator.class);
            Mockito.lenient().when(locator.buildDatabaseUrl("app")).thenReturn(service.getServiceUrl());
            Mockito.lenient().when(services.listObjectsBySql(Mockito.contains("for update"), Mockito.any(Object[].class))).thenReturn(List.of(service));
            ApplicationDocumentDao documents = new ApplicationDocumentDao(); documents.setDataSource(platform.applications.getDataSource());
            ApplicationResourcesManagerImpl implementation = new ApplicationResourcesManagerImpl();
            ReflectionTestUtils.setField(implementation, "applicationResourcesDao", resources);
            ReflectionTestUtils.setField(implementation, "applicationInfoDao", platform.applications);
            ReflectionTestUtils.setField(implementation, "applicationDocumentDao", documents);
            ReflectionTestUtils.setField(implementation, "dataServiceDao", services);
            ReflectionTestUtils.setField(implementation, "workspaceSyncManager", platform.workspace);
            ReflectionTestUtils.setField(implementation, "projectWriteGateManager", platform.gate);
            ReflectionTestUtils.setField(implementation, "builtInH2DatabaseLocator", locator);
            ProxyFactory factory = new ProxyFactory(implementation); factory.setInterfaces(ApplicationResourcesManager.class);
            factory.addAdvice(new TransactionInterceptor(platform.transactions, new AnnotationTransactionAttributeSource())); manager = (ApplicationResourcesManager) factory.getProxy();
        }
    }
}
