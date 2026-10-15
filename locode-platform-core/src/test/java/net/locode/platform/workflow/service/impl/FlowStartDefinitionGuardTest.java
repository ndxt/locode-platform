package net.locode.platform.workflow.service.impl;

import com.centit.support.common.ObjectException;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FlowStartDefinitionGuardTest {
    @Test void crossModuleRetryResolvesCommonWithoutMovingAnExistingInstance() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class, Mockito.CALLS_REAL_METHODS);
        var rows = new java.util.ArrayList<ModuleInfo>();
        for (String id : java.util.List.of("a1_db", "a1_files", "a1_flow", "common-native-id")) {
            ModuleInfo row = new ModuleInfo(); row.setModuleId(id);
            row.setApplicationId("a1"); row.setModuleType("C"); rows.add(row);
        }
        Mockito.doReturn(rows).when(modules).listObjectsByProperties(
                java.util.Map.of("applicationId", "a1", "moduleType", "C"));
        ReflectionTestUtils.setField(service, "moduleInfoDao", modules);
        FlowInfo flow = definition("D"); flow.setModuleId("common-native-id");
        Mockito.when(definitions.getFlowDefineById("f1", 1)).thenReturn(flow);
        FlowInstance existing = new FlowInstance(); existing.setApplicationId("a1");
        existing.setTopUnit("t1"); existing.setModuleId("common-native-id"); existing.setFlowVersion(1);
        Mockito.when(instances.getObjectByProperties(ArgumentMatchers.anyMap())).thenReturn(existing);
        Assertions.assertSame(existing, service.createInstance(
                CreateFlowOptions.create().flow("f1").version(1).flowInst("existing"),
                WorkflowExecutionContext.builder().topUnit("t1").applicationId("a1").moduleId("preacceptance").build()));
        Assertions.assertEquals(1, existing.getFlowVersion());
        Assertions.assertEquals("common-native-id", existing.getModuleId());
        Mockito.verify(instances, Mockito.never()).saveNewObject(ArgumentMatchers.any(FlowInstance.class));
        Mockito.verify(definitions, Mockito.never()).getLastVersion(Mockito.anyString());
    }

    private final FlowInfoDao definitions = Mockito.mock(FlowInfoDao.class);
    private final FlowInstanceDao instances = Mockito.mock(FlowInstanceDao.class);
    private final FlowExecutionServiceImpl service = new FlowExecutionServiceImpl();

    FlowStartDefinitionGuardTest() {
        ReflectionTestUtils.setField(service, "flowInfoDao", definitions);
        ReflectionTestUtils.setField(service, "flowInstanceDao", instances);
    }

    private FlowInfo definition(String state) {
        FlowInfo f = new FlowInfo(); f.setFlowCode("f1"); f.setFlowVersion(1);
        f.setFlowState(state); f.setDeleted(false); f.setApplicationId("a1"); f.setTopUnit("t1");
        return f;
    }

    @Test void rejectsDefinitionDisabledAfterPreflightBeforeAnyInstanceWrite() {
        CreateFlowOptions options = CreateFlowOptions.create().flow("f1").version(1);
        options.setTopUnit("t1");
        Mockito.when(definitions.getFlowDefineWithReferencesById("f1", 1)).thenReturn(definition("D"));
        Assertions.assertThrows(ObjectException.class, () -> service.createInstanceInside(options, null));
        var order = Mockito.inOrder(definitions);
        order.verify(definitions).lockFlowDraft("f1");
        order.verify(definitions).getFlowDefineWithReferencesById("f1", 1);
        Mockito.verifyNoInteractions(instances);
    }

    @Test void rejectsOldVersionInvalidatedByConcurrentPublication() {
        CreateFlowOptions options = CreateFlowOptions.create().flow("f1").version(1);
        options.setTopUnit("t1");
        Mockito.when(definitions.getFlowDefineWithReferencesById("f1", 1)).thenReturn(definition("C"));
        Assertions.assertThrows(ObjectException.class, () -> service.createInstanceInside(options, null));
        Mockito.verifyNoInteractions(instances);
    }

    @Test void rejectsDraftEvenWhenEnabledByMistake() {
        FlowInfo f = definition("B"); f.setFlowVersion(0);
        Mockito.when(definitions.getLastVersion("f1")).thenReturn(0);
        Mockito.when(definitions.getFlowDefineWithReferencesById("f1", 0)).thenReturn(f);
        CreateFlowOptions options = CreateFlowOptions.create().flow("f1"); options.setTopUnit("t1");
        Assertions.assertThrows(ObjectException.class, () -> service.createInstanceInside(options, null));
        Mockito.verifyNoInteractions(instances);
    }

    @Test void rejectsCrossApplicationInTrustedContext() {
        Mockito.when(definitions.getFlowDefineById("f1", 1)).thenReturn(definition("B"));
        Assertions.assertThrows(ObjectException.class, () -> service.createInstance(
            CreateFlowOptions.create().flow("f1").version(1),
            WorkflowExecutionContext.builder().topUnit("t1").applicationId("other").build()));
        Mockito.verifyNoInteractions(instances);
    }

    @Test void existingInstanceRecoveryDoesNotRequireDefinitionStillEnabled() {
        Mockito.when(definitions.getFlowDefineById("f1", 1)).thenReturn(definition("D"));
        FlowInstance existing = new FlowInstance(); existing.setApplicationId("a1"); existing.setTopUnit("t1");
        Mockito.when(instances.getObjectByProperties(ArgumentMatchers.anyMap())).thenReturn(existing);
        CreateFlowOptions options = CreateFlowOptions.create().flow("f1").version(1).flowInst("existing");
        Assertions.assertSame(existing, service.createInstance(options,
            WorkflowExecutionContext.builder().topUnit("t1").applicationId("a1").build()));
        Mockito.verify(definitions).lockFlowDraft("f1");
        Mockito.verify(instances, Mockito.never()).saveNewObject(ArgumentMatchers.any(FlowInstance.class));
    }

    @Test void rechecksModuleOwnershipInsideTheDefinitionLock() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ReflectionTestUtils.setField(service, "moduleInfoDao", modules);
        ModuleInfo common = new ModuleInfo(); common.setModuleId("common");
        Mockito.when(modules.getCommonModule("a1")).thenReturn(common);
        FlowInfo f = definition("B"); f.setModuleId("unrelated-module");
        Mockito.when(definitions.getFlowDefineById("f1", 1)).thenReturn(f);
        Assertions.assertThrows(ObjectException.class, () -> service.createInstance(
            CreateFlowOptions.create().flow("f1").version(1),
            WorkflowExecutionContext.builder().topUnit("t1").applicationId("a1").moduleId("api-module").build()));
        var order = Mockito.inOrder(definitions);
        order.verify(definitions).lockFlowDraft("f1");
        order.verify(definitions).getFlowDefineById("f1", 1);
        Mockito.verifyNoInteractions(instances);
    }

    @Test void sameModuleRecoveryDoesNotResolveUnrelatedCommonModules() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        ReflectionTestUtils.setField(service, "moduleInfoDao", modules);
        Mockito.when(modules.getCommonModule("a1")).thenThrow(new ObjectException("ambiguous common modules"));
        FlowInfo f = definition("D");
        f.setModuleId("api-module");
        Mockito.when(definitions.getFlowDefineById("f1", 1)).thenReturn(f);
        FlowInstance existing = new FlowInstance();
        existing.setApplicationId("a1");
        existing.setTopUnit("t1");
        Mockito.when(instances.getObjectByProperties(ArgumentMatchers.anyMap())).thenReturn(existing);
        Assertions.assertSame(existing, service.createInstance(
            CreateFlowOptions.create().flow("f1").version(1).flowInst("existing"),
            WorkflowExecutionContext.builder().topUnit("t1").applicationId("a1").moduleId("api-module").build()));
        Mockito.verifyNoInteractions(modules);
    }
}
