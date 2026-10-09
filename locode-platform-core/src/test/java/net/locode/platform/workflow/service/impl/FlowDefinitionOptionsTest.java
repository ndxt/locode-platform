package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Set;

class FlowDefinitionOptionsTest {
    private FlowDefineImpl service;
    private ModuleInfoDao modules;
    private FlowInfoDao flows;

    @BeforeEach
    void setUp() {
        service = new FlowDefineImpl();
        modules = Mockito.mock(ModuleInfoDao.class);
        flows = Mockito.mock(FlowInfoDao.class);
        ReflectionTestUtils.setField(service, "moduleInfoDao", modules);
        ReflectionTestUtils.setField(service, "flowInfoDao", flows);
    }

    @Test
    void explicitCommonModuleListsOnlyItsOwnFlowsEvenWhenOtherCommonRowsExist() {
        Mockito.when(modules.getModuleById("persisted-common"))
                .thenReturn(module("persisted-common", "C"));
        Mockito.when(modules.getCommonModule("app"))
                .thenThrow(new ObjectException("ambiguous common modules"));
        JSONArray options = new JSONArray();
        options.add(JSONObject.of("flowCode", "approval", "flowName", "审批流程"));
        Mockito.when(flows.listFlowMapByModules(Set.of("persisted-common"))).thenReturn(options);

        Assertions.assertSame(options, service.listFlowForSelectedByModule("persisted-common"));
        Mockito.verify(modules, Mockito.never()).getCommonModule(Mockito.anyString());
        Mockito.verify(flows).listFlowMapByModules(Set.of("persisted-common"));
        Mockito.verifyNoMoreInteractions(flows);
    }

    @Test
    void businessModuleIncludesItsOwnAndTheUniqueCommonModuleFlows() {
        Mockito.when(modules.getModuleById("business")).thenReturn(module("business", "O"));
        Mockito.when(modules.getCommonModule("app")).thenReturn(module("persisted-common", "C"));
        service.listFlowForSelectedByModule("business");
        Mockito.verify(flows).listFlowMapByModules(Set.of("business", "persisted-common"));
    }

    @Test
    void businessModuleDoesNotGuessWhichAmbiguousCommonModuleToInclude() {
        Mockito.when(modules.getModuleById("business")).thenReturn(module("business", "O"));
        Mockito.when(modules.getCommonModule("app"))
                .thenThrow(new ObjectException("ambiguous common modules"));
        Assertions.assertThrows(ObjectException.class,
                () -> service.listFlowForSelectedByModule("business"));
        Mockito.verifyNoInteractions(flows);
    }

    @Test
    void missingModuleDoesNotQueryFlowOptions() {
        Assertions.assertNull(service.listFlowForSelectedByModule("missing"));
        Mockito.verifyNoInteractions(flows);
    }

    private ModuleInfo module(String id, String type) {
        ModuleInfo module = new ModuleInfo();
        module.setModuleId(id);
        module.setApplicationId("app");
        module.setModuleType(type);
        return module;
    }
}
