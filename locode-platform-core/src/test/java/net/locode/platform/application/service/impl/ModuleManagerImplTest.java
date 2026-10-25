package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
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
    private PageDefineManager pages;

    @BeforeEach
    void setUp() {
        manager = new ModuleManagerImpl();
        pages = Mockito.mock(PageDefineManager.class);
        ReflectionTestUtils.setField(manager, "pageDefineManager", pages);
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
                module("app_files", "O"), module("app_flow", "O")}) {
            Assertions.assertThrows(ObjectException.class, () -> manager.createModule(input, new UserInfo()));
        }
        Mockito.verifyNoInteractions(moduleDao);
    }
    @Test
    void nativeCommonIdentityCannotBeDeletedOrRecreatedWithAnIncorrectCallerType() {
        Mockito.when(moduleDao.getModuleById("persisted-native-common")).thenReturn(module("persisted-native-common", "C"));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteModule(module("persisted-native-common", "O")));
        Assertions.assertThrows(ObjectException.class, () -> manager.createModule(module("persisted-native-common", "O"), new UserInfo()));
        Mockito.verify(moduleDao, Mockito.never()).deleteModule(Mockito.anyString());
        Mockito.verify(moduleDao, Mockito.never()).saveModuleInfo(Mockito.any());
        Mockito.verifyNoInteractions(powerDao);
    }


    @Test
    void acceptsArtifactIdForDraftAndPublishedOnlyPages() {
        PageDraft draft = new PageDraft();
        draft.setApplicationId("app");
        Mockito.when(pages.getPageDraft("artifact-page")).thenReturn(draft);
        ModuleInfo input = module("menu", "O");
        input.setPageCode(" artifact-page ");
        manager.createModule(input, new UserInfo());
        Assertions.assertEquals("artifact-page", input.getPageCode());
        Mockito.verify(moduleDao).saveModuleInfo(input);
        PageDefine published = new PageDefine();
        published.setApplicationId("app");
        Mockito.when(pages.getPageDefine("published-page")).thenReturn(published);
        input.setPageCode("published-page");
        ModuleInfo existing = module("menu", "O");
        manager.updateModuleInfo(existing, input, new UserInfo());
        Assertions.assertEquals("published-page", existing.getPageCode());
    }

    @Test
    void rejectsNodeIdsAndPathsBeforeAnyWriteOrMutation() {
        for (String invalid : new String[]{"node-page", "/Page.page.json", "Page"}) {
            ModuleInfo input = module("menu", "O");
            input.setPageCode(invalid);
            ModuleInfo existing = module("menu", "O");
            existing.setPageCode("original-artifact");
            existing.setModuleName("original");
            Assertions.assertThrows(ObjectException.class, () -> manager.createModule(input, new UserInfo()));
            Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleInfo(existing, input, new UserInfo()));
            Assertions.assertEquals("original-artifact", existing.getPageCode());
            Assertions.assertEquals("original", existing.getModuleName());
        }
        Mockito.verifyNoInteractions(moduleDao, powerDao);
    }

    @Test
    void rejectsCrossApplicationAndRecycledPagesWithoutPublishedFallback() {
        for (boolean deleted : new boolean[]{false, true}) {
            PageDraft draft = new PageDraft();
            draft.setApplicationId(deleted ? "app" : "another-app");
            draft.setDeleted(deleted);
            Mockito.when(pages.getPageDraft("artifact-page")).thenReturn(draft);
            ModuleInfo input = module("menu", "O");
            input.setPageCode("artifact-page");
            Assertions.assertThrows(ObjectException.class, () -> manager.createModule(input, new UserInfo()));
            Assertions.assertThrows(ObjectException.class,
                () -> manager.updateModuleInfo(module("menu", "O"), input, new UserInfo()));
        }
        Mockito.verify(pages, Mockito.never()).getPageDefine(Mockito.anyString());
        Mockito.verifyNoInteractions(moduleDao, powerDao);
    }

    @Test
    void allowsRemovingAnInvalidBindingWithoutLoadingPages() {
        ModuleInfo existing = module("menu", "O");
        existing.setPageCode("old-node");
        ModuleInfo input = module("menu", "O");
        input.setPageCode("  ");
        manager.updateModuleInfo(existing, input, new UserInfo());
        Assertions.assertNull(existing.getPageCode());
        Mockito.verify(moduleDao).updateModuleInfo(existing);
        Mockito.verifyNoInteractions(pages);
    }
    @Test
    void moduleIdentityIsNormalizedBeforeLookupPersistenceAndOwnerComparison() {
        String boundary = "M".repeat(32);
        ModuleInfo input = module("  " + boundary + "  ", "O");
        input.setApplicationId(" app ");
        input.setPreModuleId(" parent ");
        manager.createModule(input, new UserInfo());
        Assertions.assertEquals(boundary, input.getModuleId());
        Assertions.assertEquals("app", input.getApplicationId());
        Assertions.assertEquals("parent", input.getPreModuleId());
        Mockito.verify(moduleDao).getModuleById(boundary);
        Mockito.verify(moduleDao).saveModuleInfo(input);
        manager.getModuleById(" " + boundary + " ");
        Mockito.verify(moduleDao, Mockito.times(2)).getModuleById(boundary);
        ModuleInfo existing = module(boundary, "O");
        input.setApplicationId(" app ");
        input.setPreModuleId(" new-parent ");
        manager.updateModuleInfo(existing, input, new UserInfo());
        Assertions.assertEquals("new-parent", existing.getPreModuleId());
        Assertions.assertEquals("app", input.getApplicationId());
        ModuleInfo foreign = module(boundary, "O"); foreign.setApplicationId(" other ");
        Assertions.assertThrows(ObjectException.class,
            () -> manager.updateModuleInfo(existing, foreign, new UserInfo()));
    }

    @Test
    void overlongIdentityAndPaddedCommonIdentityCannotBypassNativeProtection() {
        for (String field : new String[]{"module", "parent", "page"}) {
            ModuleInfo input = module("new", "O");
            if ("module".equals(field)) input.setModuleId(" " + "M".repeat(33) + " ");
            if ("parent".equals(field)) input.setPreModuleId("M".repeat(33));
            if ("page".equals(field)) input.setPageCode("M".repeat(33));
            Assertions.assertThrows(ObjectException.class, () -> manager.createModule(input, new UserInfo()));
        }
        Mockito.when(moduleDao.getModuleById("common")).thenReturn(module("common", "C"));
        Assertions.assertThrows(ObjectException.class,
            () -> manager.createModule(module(" common ", "O"), new UserInfo()));
        Mockito.verify(moduleDao, Mockito.never()).saveModuleInfo(Mockito.any());
    }

}
