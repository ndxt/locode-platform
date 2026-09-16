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
        return module;
    }

    @Test
    void newApiDefaultsToRealCommonModuleWithoutCreatingAnything() {
        when(modules.getCommonModule("app")).thenReturn(module("common-uuid", "app"));
        assertEquals("common-uuid", resolver.resolveApiModule("app", null));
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
    void retiredInternalModuleCannotBeUsedAsBusinessOwnership() {
        when(modules.getModuleById("app_files")).thenReturn(module("app_files", "app"));
        when(modules.getModuleById("app_flow")).thenReturn(module("app_flow", "app"));
        assertThrows(ObjectException.class, () -> resolver.resolveApiModule("app", "app_files"));
        assertThrows(ObjectException.class, () -> resolver.requireFlowModule("app", "app_flow"));
    }
}
