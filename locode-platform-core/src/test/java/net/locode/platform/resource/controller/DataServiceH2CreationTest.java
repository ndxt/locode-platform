package net.locode.platform.resource.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.DataServiceManager;
import net.locode.platform.resource.service.impl.BuiltInH2DatabaseLocator;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicReference;

class DataServiceH2CreationTest {
    @Test
    void retriesPlatformCompletionWithoutReconnectingOrResavingExistingH2() throws Exception {
        Environment environment = new Environment();
        Mockito.doThrow(new IllegalStateException("Synthetic failure after resource save"))
                .doNothing().when(environment.resources)
                .ensureBuiltInH2Resources("app", "7", environment.user);

        try (var security = Mockito.mockStatic(SecurityMetadata.class);
             var connections = Mockito.mockStatic(AbstractDBConnectPools.class)) {
            Assertions.assertThrows(IllegalStateException.class,
                    () -> environment.controller.createH2Database("app", environment.request));
            DataService saved = environment.saved.get();
            Assertions.assertNotNull(saved);
            Assertions.assertEquals("jdbc:h2:file:C:/configured/h2/app", saved.getServiceUrl());

            ResponseData retry = environment.controller.createH2Database("app", environment.request);
            ResponseData repeat = environment.controller.createH2Database("app", environment.request);

            Assertions.assertEquals(ResponseData.RESULT_OK, retry.getCode());
            Assertions.assertEquals("app_H2", retry.getData());
            Assertions.assertEquals("app_H2", repeat.getData());
            Assertions.assertSame(saved, environment.saved.get());
            connections.verify(() -> AbstractDBConnectPools.testConnect(saved), Mockito.times(1));
            connections.verifyNoMoreInteractions();
            Mockito.verify(environment.services, Mockito.times(1)).saveNewService(saved);
            Mockito.verify(environment.resources, Mockito.times(3))
                    .ensureBuiltInH2Resources("app", "7", environment.user);
            Mockito.verify(environment.locator, Mockito.times(1)).buildDatabaseUrl("app");
        }
    }

    @Test
    void existingResourceIdentityRejectionDoesNotConnectOrOverwriteResource() {
        Environment environment = new Environment();
        DataService existing = new DataService();
        existing.setServiceId("app_H2");
        existing.setServiceUrl("jdbc:mysql://different-database");
        environment.saved.set(existing);
        Mockito.doThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Identity mismatch"))
                .when(environment.resources).ensureBuiltInH2Resources("app", "7", environment.user);

        try (var security = Mockito.mockStatic(SecurityMetadata.class);
             var connections = Mockito.mockStatic(AbstractDBConnectPools.class)) {
            Assertions.assertThrows(ObjectException.class,
                    () -> environment.controller.createH2Database("app", environment.request));
            Assertions.assertEquals("jdbc:mysql://different-database", existing.getServiceUrl());
            Mockito.verify(environment.services, Mockito.never()).saveNewService(Mockito.any());
            Mockito.verify(environment.services, Mockito.never()).updateService(Mockito.any());
            Mockito.verifyNoInteractions(environment.locator);
            connections.verifyNoInteractions();
        }
    }

    @Test
    void staleGenerationIsRejectedBeforeAnyResourceLookupOrPhysicalConnection() {
        Environment environment = new Environment();
        environment.request.removeHeader(ProjectWriteTargetResolver.GENERATION_HEADER);
        environment.request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, "6");

        try (var security = Mockito.mockStatic(SecurityMetadata.class);
             var connections = Mockito.mockStatic(AbstractDBConnectPools.class)) {
            Assertions.assertThrows(ObjectException.class,
                    () -> environment.controller.createH2Database("app", environment.request));
            Mockito.verifyNoInteractions(environment.services, environment.resources, environment.locator);
            connections.verifyNoInteractions();
        }
    }

    @Test
    void failedInitialConnectionDoesNotSaveOrBindResource() {
        Environment environment = new Environment();
        try (var security = Mockito.mockStatic(SecurityMetadata.class);
             var connections = Mockito.mockStatic(AbstractDBConnectPools.class)) {
            connections.when(() -> AbstractDBConnectPools.testConnect(Mockito.any(DataService.class)))
                    .thenThrow(new SQLException("Synthetic unavailable H2 directory"));

            ResponseData result = environment.controller.createH2Database("app", environment.request);

            Assertions.assertEquals(ResponseData.ERROR_INTERNAL_SERVER_ERROR, result.getCode());
            Assertions.assertNull(environment.saved.get());
            Mockito.verify(environment.services, Mockito.never()).saveNewService(Mockito.any());
            Mockito.verifyNoInteractions(environment.resources);
        }
    }

    private static final class Environment {
        final DataServiceController controller = new DataServiceController();
        final DataServiceManager services = Mockito.mock(DataServiceManager.class);
        final ApplicationResourcesManager resources = Mockito.mock(ApplicationResourcesManager.class);
        final BuiltInH2DatabaseLocator locator = Mockito.mock(BuiltInH2DatabaseLocator.class);
        final AtomicReference<DataService> saved = new AtomicReference<>();
        final MockHttpServletRequest request = new MockHttpServletRequest();
        final UserInfo user = new UserInfo();

        Environment() {
            user.setUserCode("author");
            request.getSession().setAttribute("userInfo", user);
            request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, "7");
            ApplicationInfo application = new ApplicationInfo();
            application.setApplicationId("app");
            application.setAppName("Application");
            application.setTopUnit("tenant");
            application.setAppStatus("T");
            application.setGeneration(7L);
            ApplicationManager applications = Mockito.mock(ApplicationManager.class);
            Mockito.when(applications.getApplicationInfoById("app")).thenReturn(application);
            ApplicationProperties properties = new ApplicationProperties();
            ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
            config.setFileDbDir("C:/configured");
            properties.setApp(config);
            Mockito.when(locator.buildDatabaseUrl("app")).thenReturn("jdbc:h2:file:C:/configured/h2/app");
            Mockito.when(services.getDataService("app_H2")).thenAnswer(call -> saved.get());
            Mockito.doAnswer(call -> { saved.set(call.getArgument(0)); return null; })
                    .when(services).saveNewService(Mockito.any(DataService.class));
            ReflectionTestUtils.setField(controller, "applicationProperties", properties);
            ReflectionTestUtils.setField(controller, "applicationManager", applications);
            ReflectionTestUtils.setField(controller, "dataServiceManager", services);
            ReflectionTestUtils.setField(controller, "applicationResourcesManager", resources);
            ReflectionTestUtils.setField(controller, "builtInH2DatabaseLocator", locator);
        }
    }
}
