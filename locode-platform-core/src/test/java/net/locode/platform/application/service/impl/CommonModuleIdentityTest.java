package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class CommonModuleIdentityTest {
    @Test
    void applicationInitializationUsesFixedCommonId() {
        ApplicationManagerImpl manager = new ApplicationManagerImpl();
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ReflectionTestUtils.setField(manager, "moduleInfoDao", modules);
        UserInfo user = new UserInfo();
        user.setUserCode("user");
        ReflectionTestUtils.invokeMethod(manager, "createDefaultModules", "app", user);
        ArgumentCaptor<ModuleInfo> captured = ArgumentCaptor.forClass(ModuleInfo.class);
        Mockito.verify(modules).saveNewObject(captured.capture());
        Assertions.assertEquals("app_common", captured.getValue().getModuleId());
        Assertions.assertEquals("C", captured.getValue().getModuleType());
    }

    @Test
    void lookupUsesFixedPrimaryKeyAndChecksOwnershipAndType() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class, Mockito.CALLS_REAL_METHODS);
        ModuleInfo common = new ModuleInfo();
        common.setModuleId("app_common");
        common.setApplicationId("app");
        common.setModuleType("C");
        Mockito.doReturn(common).when(modules).getObjectById("app_common");
        Assertions.assertSame(common, modules.getCommonModule("app"));
        common.setModuleType("O");
        Assertions.assertNull(modules.getCommonModule("app"));
    }

}
