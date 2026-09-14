package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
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

    @Test
    void crossApplicationImportReusesTargetCommonModuleRegardlessOfSourceName() {
        ExchangeManagerImpl manager = new ExchangeManagerImpl();
        ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", apps);
        ReflectionTestUtils.setField(manager, "moduleInfoDao", modules);
        ApplicationInfo app = new ApplicationInfo();
        app.setAppName("Target");
        Mockito.when(apps.getObjectById("target")).thenReturn(app);
        ModuleInfo common = new ModuleInfo();
        common.setApplicationId("target");
        common.setModuleType("C");
        common.setModuleId("target_common");
        Mockito.when(modules.getObjectById("target_common")).thenReturn(common);
        JSONObject source = JSONObject.of("applicationInfo", JSONObject.of("applicationId", "source"),
            "modules", JSONArray.of(JSONObject.of("moduleId", "source_common", "moduleType", "C", "moduleName", "Renamed")));
        Assertions.assertEquals("target_common", manager.importApplicationInfo("tenant", "target", source, "user").get("source_common"));
        Mockito.verify(modules, Mockito.never()).saveNewObject(Mockito.any());
        Mockito.verify(modules).updateObject(Mockito.any(ModuleInfo.class));
    }
}
