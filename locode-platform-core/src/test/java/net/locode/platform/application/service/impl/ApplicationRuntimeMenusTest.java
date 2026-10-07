package net.locode.platform.application.service.impl;

import com.centit.support.common.TreeNode;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.service.impl.UserAuthManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class ApplicationRuntimeMenusTest {
    @Test void anonymousMenusUseOnlyAnonymousGrantsAndDoNotExposeParentPageOrPublicRolePages() {
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        UserAuthManagerImpl manager = new UserAuthManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "moduleInfoDao", modules);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("A"); app.setTopUnit("tenant"); app.setAppStatus("T");
        Mockito.when(applications.getObjectById("A")).thenReturn(app);
        ModuleInfo parent = menu("directory", null, "private-parent-page");
        ModuleInfo anonymous = menu("anonymous-entry", "directory", "anonymous-page");
        ModuleInfo publicEntry = menu("public-entry", null, "public-user-page");
        Mockito.when(modules.listUserOptModules("A", List.of(ConstValueRepo.ROLE_CODE_ANONYMOUS))).thenReturn(List.of(anonymous));
        Mockito.when(modules.listModulesByApp("A", false)).thenReturn(List.of(parent, anonymous, publicEntry));
        String result = TreeNode.toJSONArray(manager.listAnonymousOptModules("A")).toJSONString();
        Assertions.assertTrue(result.contains("directory")); Assertions.assertTrue(result.contains("anonymous-page"));
        Assertions.assertFalse(result.contains("private-parent-page")); Assertions.assertFalse(result.contains("public-user-page"));
        Mockito.verify(modules).listUserOptModules("A", List.of(ConstValueRepo.ROLE_CODE_ANONYMOUS));
        Mockito.when(modules.listUserOptModules("A", List.of(ConstValueRepo.ROLE_CODE_ANONYMOUS))).thenReturn(List.of());
        Assertions.assertTrue(manager.listAnonymousOptModules("A").isEmpty());
        app.setAppStatus("F"); Assertions.assertThrows(ObjectException.class, () -> manager.listAnonymousOptModules("A"));
    }

    private static ModuleInfo menu(String id, String parent, String page) {
        ModuleInfo result = new ModuleInfo(); result.setModuleId(id); result.setPreModuleId(parent); result.setPageCode(page); result.setApplicationId("A"); return result;
    }
}
