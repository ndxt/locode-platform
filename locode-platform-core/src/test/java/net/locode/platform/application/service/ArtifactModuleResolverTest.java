package net.locode.platform.application.service;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class ArtifactModuleResolverTest {
    private ModuleInfoDao modules;
    private ArtifactModuleResolver resolver;

    @BeforeEach
    void setUp() {
        modules = mock(ModuleInfoDao.class);
        resolver = new ArtifactModuleResolver();
        ReflectionTestUtils.setField(resolver, "moduleInfoDao", modules);
    }

    private ModuleInfo module(String id, String appId) {
        ModuleInfo module = new ModuleInfo();
        module.setModuleId(id);
        module.setApplicationId(appId);
        module.setModuleType("C");
        return module;
    }

    @Test
    void newApiDefaultsToRealCommonModuleWithoutCreatingAnything() {
        when(modules.getCommonModule("app")).thenReturn(module("persisted-native-C", "app"));
        assertEquals("persisted-native-C", resolver.resolveApiModule("app", null));
        verify(modules, never()).saveModuleInfo(any());
    }

    @Test
    void explicitApiModuleDoesNotFallBackWhenInvalid() {
        when(modules.getModuleById("foreign")).thenReturn(module("foreign", "other-app"));
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "foreign"));
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "missing"));
        verify(modules, never()).getCommonModule(any());
    }

    @Test
    void flowRequiresAnExplicitBusinessContext() {
        assertThrows(ObjectException.class, () -> resolver.requireFlowModule("app", null));
        when(modules.getModuleById("orders")).thenReturn(module("orders", "app"));
        assertEquals("orders", resolver.requireFlowModule("app", "orders"));
    }

    @Test
    void retiredAliasesResolveAfterTheirModuleRowsHaveAlreadyBeenRemoved() {
        when(modules.getCommonModule("app")).thenReturn(module("app_common", "app"));
        assertEquals("app_common", resolver.resolveApiModule("app", "app_files"));
        assertEquals("app_common", resolver.requireFlowModule("app", "app_flow"));
        assertEquals("app_common", resolver.resolveApiModule("app", null, "app_files"));
        verify(modules, never()).getModuleById("app_files");
        verify(modules, never()).saveModuleInfo(any());
    }

    @Test
    void staleOfflineAliasNeverOverwritesCurrentBusinessOwnership() {
        when(modules.getModuleById("orders")).thenReturn(module("orders", "app"));
        assertEquals("orders", resolver.resolveApiModule("app", "app_files", "orders"));
        assertEquals("orders", resolver.requireFlowModule("app", "app_flow", "orders"));
        assertEquals("orders", resolver.resolveApiModule("app", null, "orders"));
        verify(modules, never()).getCommonModule(any());
    }

    @Test
    void otherApplicationsAliasesAndInvalidExplicitModulesRemainRejected() {
        when(modules.getModuleById("other_files")).thenReturn(module("other_files", "other"));
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "other_files", "orders"));
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "missing", "orders"));
        verify(modules, never()).getCommonModule(any());
    }

    @Test
    void commonModuleMustExistWithTheCorrectIdentityApplicationAndType() {
        ObjectException missing = assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "app_files"));
        assertEquals("ARTIFACT_COMMON_MODULE_MISSING", ((com.alibaba.fastjson2.JSONObject) missing.getObjectData()).getString("code"));
        when(modules.getCommonModule("app")).thenReturn(module("app_common", "other"));
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "app_files"));
        ModuleInfo wrongType = module("app_common", "app");
        wrongType.setModuleType("O");
        when(modules.getCommonModule("app")).thenReturn(wrongType);
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "app_files"));
        verify(modules, never()).saveModuleInfo(any());
    }
}
