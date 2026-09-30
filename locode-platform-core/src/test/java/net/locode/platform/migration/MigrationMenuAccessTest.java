package net.locode.platform.migration;

import com.centit.support.common.TreeNode;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.system.service.impl.UserAuthManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class MigrationMenuAccessTest {
    @Test void migrationEntryRequiresTenantAdministratorEvenIfBusinessRoleWasGranted() {
        UserAuthManagerImpl manager = new UserAuthManagerImpl();
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "moduleInfoDao", modules);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(MigrationPolicy.APPLICATION); app.setTopUnit(MigrationPolicy.TENANT);
        Mockito.when(applications.getObjectById(MigrationPolicy.APPLICATION)).thenReturn(app);
        ModuleInfo migration = new ModuleInfo(); migration.setModuleId("P5r46zx8-bdm-overview"); migration.setPageCode("migration-page");
        ModuleInfo business = new ModuleInfo(); business.setModuleId("business-menu"); business.setPageCode("business-page");
        Mockito.when(modules.listModulesByApp(MigrationPolicy.APPLICATION, false)).thenReturn(List.of(migration, business));
        Mockito.when(modules.listUserOptModules(Mockito.anyString(), Mockito.any())).thenReturn(List.of(migration, business));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.getUserRolesByTopUnit(MigrationPolicy.TENANT, "user")).thenReturn(List.of("business-role"));
            String normal = TreeNode.toJSONArray(manager.listUserOptModules("user", MigrationPolicy.APPLICATION)).toJSONString();
            Assertions.assertFalse(normal.contains("migration-page")); Assertions.assertTrue(normal.contains("business-page"));
            security.when(() -> SecurityMetadata.isTenantAdmin(MigrationPolicy.TENANT, "user")).thenReturn(true);
            String admin = TreeNode.toJSONArray(manager.listUserOptModules("user", MigrationPolicy.APPLICATION)).toJSONString();
            Assertions.assertTrue(admin.contains("migration-page")); Assertions.assertTrue(admin.contains("business-page"));
        }
    }
}
