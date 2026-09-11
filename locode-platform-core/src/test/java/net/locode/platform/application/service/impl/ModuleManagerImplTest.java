package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class ModuleManagerImplTest {
    private ModuleManagerImpl manager;
    private ModuleInfoDao moduleDao;
    private RolePowerDao powerDao;

    @BeforeEach
    void setUp() {
        manager = new ModuleManagerImpl();
        moduleDao = Mockito.mock(ModuleInfoDao.class);
        powerDao = Mockito.mock(RolePowerDao.class);
        ReflectionTestUtils.setField(manager, "moduleInfoDao", moduleDao);
        ReflectionTestUtils.setField(manager, "rolePowerDao", powerDao);
    }

    private ModuleInfo module(String id, String type) {
        ModuleInfo module = new ModuleInfo();
        module.setApplicationId("app");
        module.setModuleId(id);
        module.setModuleType(type);
        return module;
    }

    @Test
    void businessDependenciesPreventDeletingModuleAndItsGrants() {
        Mockito.when(moduleDao.hasBusinessDependencies("module")).thenReturn(true);
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteModule(module("module", "O")));
        Mockito.verify(moduleDao, Mockito.never()).deleteModule(Mockito.anyString());
        Mockito.verifyNoInteractions(powerDao);
    }

    @Test
    void commonModuleCannotBeDeletedOrRetyped() {
        ModuleInfo common = module("common", "C");
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteModule(common));
        Assertions.assertThrows(ObjectException.class,
            () -> manager.updateModuleInfo(common, module("common", "O"), new UserInfo()));
        Mockito.verifyNoInteractions(moduleDao, powerDao);
    }

    @Test
    void updatingCommonModuleWithoutTypePreservesItsIdentity() {
        ModuleInfo common = module("common", "C");
        ModuleInfo patch = module("common", null);
        patch.setModuleName("通用模块");
        manager.updateModuleInfo(common, patch, new UserInfo());
        Assertions.assertEquals("C", common.getModuleType());
        Mockito.verify(moduleDao).updateModuleInfo(common);
    }

    @Test
    void ordinaryModuleCreationCannotReintroduceInternalModules() {
        for (ModuleInfo input : new ModuleInfo[]{module("entry", "A"), module("common", "C"),
                module("app_common", "O"), module("app_files", "O"), module("app_flow", "O")}) {
            Assertions.assertThrows(ObjectException.class, () -> manager.createModule(input, new UserInfo()));
        }
        Mockito.verifyNoInteractions(moduleDao);
    }
    @Test
    void fixedCommonIdCannotBeDeletedEvenWhenItsTypeIsIncorrect() {
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteModule(module("app_common", "O")));
        Mockito.verifyNoInteractions(moduleDao, powerDao);
    }

}
