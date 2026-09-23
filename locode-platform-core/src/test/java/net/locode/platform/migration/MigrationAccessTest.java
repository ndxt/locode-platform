package net.locode.platform.migration;

import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.migration.service.MigrationAccess;
import net.locode.platform.migration.service.MigrationPolicy;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

class MigrationAccessTest {
    @Test void rejectsDifferentTenantApplicationAndAnonymousCaller() {
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        MigrationAccess access = new MigrationAccess(applications);
        Assertions.assertThrows(RuntimeException.class, () -> access.authorize("other", MigrationPolicy.APPLICATION, "admin"));
        Assertions.assertThrows(RuntimeException.class, () -> access.authorize(MigrationPolicy.TENANT, "other", "admin"));
        Assertions.assertThrows(RuntimeException.class, () -> access.authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, null));
        Mockito.verifyNoInteractions(applications);
    }
    @Test void checksTenantAdministratorOnServerEveryTime() {
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(MigrationPolicy.APPLICATION); app.setTopUnit(MigrationPolicy.TENANT);
        Mockito.when(applications.getApplicationInfoById(MigrationPolicy.APPLICATION)).thenReturn(app);
        MigrationAccess access = new MigrationAccess(applications);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantAdmin(MigrationPolicy.TENANT, "user")).thenReturn(false);
            Assertions.assertThrows(RuntimeException.class, () -> access.authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, "user"));
            security.when(() -> SecurityMetadata.isTenantAdmin(MigrationPolicy.TENANT, "user")).thenReturn(true);
            Assertions.assertDoesNotThrow(() -> access.authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, "user"));
        }
    }
}
