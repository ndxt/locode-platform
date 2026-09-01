package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ApplicationResourcesManagerImplTest {

    @Mock
    private ApplicationInfoDao applicationInfoDao;

    @Mock
    private ApplicationResourcesDao applicationResourcesDao;

    private ApplicationResourcesManagerImpl manager;

    @BeforeEach
    void setUp() {
        manager = new ApplicationResourcesManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applicationInfoDao);
        ReflectionTestUtils.setField(manager, "applicationResourcesDao", applicationResourcesDao);
    }

    @Test
    void authorizesAgainstTheApplicationsRealTenantAndOverwritesRequestTenant() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = resources("app-1", "tenant-forged");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, currentUser);

            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant-real", "user-1"));
            assertEquals("tenant-real", resources.getTopUnit());
            assertEquals("user-1", resources.getAllotUser());
            assertTrue(resources.getAllotTime() != null);
            verify(applicationResourcesDao).saveNewObject(resources);
        }
    }

    @Test
    void doesNotSaveWhenUserIsNotResourceAdminOfTheApplicationsTenant() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = resources("app-1", "tenant-forged");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertResourceAdmin("tenant-real", "user-1"))
                    .thenThrow(new SecurityException("forbidden"));

            assertThrows(SecurityException.class,
                    () -> manager.configureApplicationResources(resources, currentUser));

            verify(applicationResourcesDao, never()).saveNewObject(resources);
        }
    }

    private static ApplicationInfo application(String applicationId, String topUnit) {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(applicationId);
        application.setTopUnit(topUnit);
        return application;
    }

    private static ApplicationResources resources(String applicationId, String topUnit) {
        ApplicationResources resources = new ApplicationResources();
        resources.setApplicationId(applicationId);
        resources.setResourceId("DICT-1");
        resources.setResourceType("2");
        resources.setAssociationType("W");
        resources.setTopUnit(topUnit);
        return resources;
    }

    private static UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }
}
