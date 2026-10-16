package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class CommonModuleIdentityTest {
    private ModuleInfo module(String id, String applicationId, String type) {
        ModuleInfo module = new ModuleInfo();
        module.setModuleId(id);
        module.setApplicationId(applicationId);
        module.setModuleType(type);
        return module;
    }

    private ModuleInfoDao lookup(List<ModuleInfo> rows) {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class, Mockito.CALLS_REAL_METHODS);
        Mockito.doReturn(rows).when(modules).listObjectsByProperties(
                Map.of("applicationId", "app", "moduleType", "C"));
        return modules;
    }

    @Test
    void retiredContainersDoNotHideEitherPersistedCommonIdentity() {
        for (String id : List.of("app_common", ModuleInfo.commonModuleId("app"))) {
            ModuleInfo common = module(id, "app", "C");
            List<ModuleInfo> rows = List.of(module("app_db", "app", "C"), common,
                    module("app_files", "app", "C"), module("app_flow", "app", "C"));
            ModuleInfoDao modules = lookup(rows);
            Assertions.assertSame(common, modules.getCommonModule("app"));
            Assertions.assertEquals(id, modules.requireCommonModuleId("app"));
            Assertions.assertEquals(4, rows.size());
            Mockito.verify(modules, Mockito.never()).deleteModule(Mockito.anyString());
            Mockito.verify(modules, Mockito.never()).saveModuleInfo(Mockito.any());
            Mockito.verify(modules, Mockito.never()).updateModuleInfo(Mockito.any());
        }
    }

    @Test
    void missingCommonIsNotReplacedByARetiredContainer() {
        ModuleInfoDao modules = lookup(List.of(module("app_db", "app", "C"),
                module("app_files", "app", "C"), module("app_flow", "app", "C")));
        Assertions.assertNull(modules.getCommonModule("app"));
        Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> modules.requireCommonModuleId("app"));
        Assertions.assertNull(lookup(List.of()).getCommonModule("app"));
        Assertions.assertNull(lookup(null).getCommonModule("app"));
    }

    @Test
    void exclusionsAreExactAndDoNotSilenceRealAmbiguity() {
        for (String second : List.of("another-common", "other_flow", "app_flow_extra", "app_FILES")) {
            ModuleInfoDao modules = lookup(List.of(module("app_common", "app", "C"),
                    module(second, "app", "C"), module("app_flow", "app", "C")));
            Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                    () -> modules.getCommonModule("app"));
        }
    }

    @Test
    void ownershipAndTypeGuardsRemainAfterRetiredContainersAreExcluded() {
        for (ModuleInfo invalid : List.of(module("real-common", "other", "C"),
                module("real-common", "app", "O"))) {
            ModuleInfoDao modules = lookup(List.of(module("app_flow", "app", "C"), invalid));
            Assertions.assertNull(modules.getCommonModule("app"));
            Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                    () -> modules.requireCommonModuleId("app"));
        }
    }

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
        Assertions.assertEquals(ModuleInfo.commonModuleId("app"), captured.getValue().getModuleId());
        Assertions.assertEquals(32, captured.getValue().getModuleId().length());
        Assertions.assertEquals("C", captured.getValue().getModuleType());
    }

    @Test
    void lookupPreservesTheNativeCommonIdentityAndChecksOwnershipAndType() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class, Mockito.CALLS_REAL_METHODS);
        ModuleInfo common = new ModuleInfo();
        common.setModuleId("persisted-native-C");
        common.setApplicationId("app");
        common.setModuleType("C");
        Mockito.doReturn(List.of(common)).when(modules).listObjectsByProperties(
                Map.of("applicationId", "app", "moduleType", "C"));
        Assertions.assertSame(common, modules.getCommonModule("app"));
        Assertions.assertEquals("persisted-native-C", modules.requireCommonModuleId("app"));
        common.setModuleType("O");
        Assertions.assertNull(modules.getCommonModule("app"));
    }

    @Test
    void fullLengthApplicationIdsProduceDistinctBoundedDeterministicKeys() {
        String first = "A".repeat(32);
        String second = "A".repeat(31) + "B";
        Assertions.assertEquals(32, ModuleInfo.commonModuleId(first).length());
        Assertions.assertTrue(ModuleInfo.commonModuleId(first).matches("[a-f0-9]{32}"));
        Assertions.assertEquals(ModuleInfo.commonModuleId(first), ModuleInfo.commonModuleId(first));
        Assertions.assertNotEquals(ModuleInfo.commonModuleId(first), ModuleInfo.commonModuleId(second));
    }

    @Test
    void occupiedGeneratedIdentityIsRejectedWithoutAWrite() {
        ApplicationManagerImpl manager = new ApplicationManagerImpl();
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ReflectionTestUtils.setField(manager, "moduleInfoDao", modules);
        Mockito.when(modules.getObjectById(ModuleInfo.commonModuleId("app"))).thenReturn(new ModuleInfo());
        UserInfo user = new UserInfo(); user.setUserCode("user");
        Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> ReflectionTestUtils.invokeMethod(manager, "createDefaultModules", "app", user));
        Mockito.verify(modules, Mockito.never()).saveNewObject(Mockito.any(ModuleInfo.class));
    }

    @Test
    void multipleNativeCommonRowsAreRejectedInsteadOfSelectingOne() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class, Mockito.CALLS_REAL_METHODS);
        Mockito.doReturn(List.of(new ModuleInfo(), new ModuleInfo())).when(modules)
                .listObjectsByProperties(Map.of("applicationId", "app", "moduleType", "C"));
        Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> modules.getCommonModule("app"));
    }

}
