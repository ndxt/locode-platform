package net.locode.platform.dde.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class OptApiDraftModuleCompatibilityTest {
    private OptApiInfoManagerImpl manager;
    private OptApiDraftDao drafts;
    private OptApiDraft existing;

    @BeforeEach
    void setUp() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ModuleInfo common = new ModuleInfo();
        common.setModuleId("app_common");
        common.setApplicationId("app");
        common.setModuleType("C");
        Mockito.when(modules.getCommonModule("app")).thenReturn(common);
        ModuleInfo business = new ModuleInfo();
        business.setModuleId("orders");
        business.setApplicationId("app");
        Mockito.when(modules.getModuleById("orders")).thenReturn(business);
        ArtifactModuleResolver resolver = new ArtifactModuleResolver();
        ReflectionTestUtils.setField(resolver, "moduleInfoDao", modules);
        drafts = Mockito.mock(OptApiDraftDao.class);
        existing = draft("app_files");
        Mockito.when(drafts.getObjectById("api")).thenReturn(existing);
        manager = new OptApiInfoManagerImpl();
        ReflectionTestUtils.setField(manager, "optApiDraftDao", drafts);
        ReflectionTestUtils.setField(manager, "artifactModuleResolver", resolver);
    }

    private OptApiDraft draft(String moduleId) {
        OptApiDraft draft = new OptApiDraft();
        draft.setOptApiId("api");
        draft.setApplicationId("app");
        draft.setModuleId(moduleId);
        return draft;
    }

    @Test
    void omittedModuleOnHistoricalDraftRepairsOnlyOwnershipWhileSavingContent() {
        OptApiDraft incoming = draft(null);
        incoming.setOptName("changed name");
        manager.updateOptApiDraft(incoming);
        Assertions.assertEquals("app_common", incoming.getModuleId());
        Assertions.assertEquals("changed name", incoming.getOptName());
        Mockito.verify(drafts).updateObject(incoming);
    }

    @Test
    void staleOfflineModuleKeepsPreviouslyAssignedBusinessModule() {
        existing.setModuleId("orders");
        OptApiDraft incoming = draft("app_files");
        manager.updateOptApiDraft(incoming);
        Assertions.assertEquals("orders", incoming.getModuleId());
    }

    @Test
    void explicitUnknownModuleDoesNotSilentlyBecomeCommon() {
        OptApiDraft incoming = draft("other_files");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOptApiDraft(incoming));
        Mockito.verify(drafts, Mockito.never()).updateObject(Mockito.any(OptApiDraft.class));
    }
}
