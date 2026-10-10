package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.controller.ModuleController;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.dde.controller.OptScopeController;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.dde.service.OptDataScopeManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.controller.I18nController;
import net.locode.platform.resource.po.I18nMessage;
import net.locode.platform.resource.service.I18nMessageManager;
import net.locode.platform.workflow.controller.FlowModuleController;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowModuleManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.List;

/** 每组活动 Controller 用真实项目 gate/SQL，领域 seam 的数据库写与计数必须一并提交或回滚。 */
class ProjectStructuralWriteControllerH2Test {
    @Test
    void allTwentyOneStructuralEntrypointsRejectMissingMalformedAndStaleGenerationsBeforeDomainWrites() {
        Fixture fixture = new Fixture();
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String generation : new String[]{null, "07", "6"}) {
                MockHttpServletRequest request = request(generation);
                session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
                for (Runnable call : fixture.mutations(request)) Assertions.assertThrows(ObjectException.class, call::run);
            }
        }
        Mockito.verifyNoInteractions(fixture.flowManager, fixture.scopeManager, fixture.i18nManager);
        Mockito.verify(fixture.moduleManager, Mockito.never()).createModule(Mockito.any(), Mockito.any());
        Mockito.verify(fixture.moduleManager, Mockito.never()).updateModuleInfo(Mockito.any(), Mockito.any(), Mockito.any());
        Mockito.verify(fixture.moduleManager, Mockito.never()).deleteModule(Mockito.any());
        fixture.environment.assertCounters(3, 7);
    }

    @Test
    void eachStructuralFamilyCountsWithItsNativeWriteAndRollsBackWithTheOuterTransaction() {
        Fixture fixture = new Fixture();
        Mockito.when(fixture.moduleManager.createModule(Mockito.any(), Mockito.any())).thenAnswer(call -> { fixture.write("module"); return call.getArgument(0); });
        Mockito.doAnswer(call -> { fixture.write("flow-context"); return null; }).when(fixture.flowManager).saveFlowRoleDefine(Mockito.any());
        Mockito.when(fixture.scopeManager.createOptDataScope(Mockito.any())).thenAnswer(call -> { fixture.write("scope"); return call.getArgument(0); });
        Mockito.doAnswer(call -> { fixture.write("i18n"); return null; }).when(fixture.i18nManager).saveNewI18nMessage(Mockito.any());
        MockHttpServletRequest request = request("7");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class); var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            List<Runnable> calls = List.of(() -> fixture.modules.createModule(fixture.module(), request),
                    () -> fixture.flows.saveFlowRoleDefine(fixture.role(), request),
                    () -> fixture.scopes.createOptDataScope(fixture.scope(), request),
                    () -> fixture.i18n.createI18nMessage(fixture.message(), request));
            long revision = 3;
            for (Runnable call : calls) {
                Assertions.assertThrows(IllegalStateException.class, () -> fixture.environment.transaction.execute(status -> {
                    call.run(); throw new IllegalStateException("Synthetic failure after native controller mutation");
                }));
                fixture.environment.assertCounters(revision, 7); Assertions.assertEquals(0, fixture.environment.designCount());
                call.run(); fixture.environment.assertCounters(++revision, 7); Assertions.assertEquals(1, fixture.environment.designCount());
                fixture.environment.jdbc.update("delete from TEST_DESIGN");
            }
        }
    }

    @Test
    void nativeModuleAndScopeOwnershipAreRecheckedAndI18nMissingRowsDoNotCount() {
        Fixture fixture = new Fixture(); MockHttpServletRequest request = request("7");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class); var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            ModuleInfo patch = fixture.module(); patch.setModuleId("missing");
            Assertions.assertThrows(ObjectException.class, () -> fixture.modules.updateModule(patch, request));
            OptDataScope scope = fixture.scope(); scope.setModuleId("foreign");
            Assertions.assertThrows(ObjectException.class, () -> fixture.scopes.updateOptDataScope(scope, request));
            fixture.i18n.updateI18nMessage(fixture.message(), request); fixture.i18n.deleteI18nMessage("app", "missing", request);
        }
        Mockito.verify(fixture.moduleManager, Mockito.never()).updateModuleInfo(Mockito.any(), Mockito.any(), Mockito.any());
        Mockito.verify(fixture.scopeManager, Mockito.never()).updateOptDataScope(Mockito.any());
        Mockito.verify(fixture.i18nManager, Mockito.never()).updateI18nMessage(Mockito.any());
        Mockito.verify(fixture.i18nManager, Mockito.never()).deleteI18nMessage(Mockito.anyString(), Mockito.anyString());
        fixture.environment.assertCounters(3, 7);
    }

    @Test
    void moduleParentPointerIsLenientDataAndDoesNotGateCreationOrUpdate() {
        Fixture fixture = new Fixture();
        Mockito.when(fixture.moduleManager.createModule(Mockito.any(), Mockito.any())).thenAnswer(call -> call.getArgument(0));
        MockHttpServletRequest request = request("7");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class); var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            ModuleInfo root = fixture.module(); root.setPreModuleId("app");
            Assertions.assertEquals("app", fixture.modules.createModule(root, request).getApplicationId());
            ModuleInfo dangling = fixture.module(); dangling.setPreModuleId("no-such-parent");
            Assertions.assertNotNull(fixture.modules.createModule(dangling, request));
            ModuleInfo moved = fixture.module(); moved.setPreModuleId("no-such-parent");
            fixture.modules.updateModule(moved, request);
        }
        Mockito.verify(fixture.moduleManager, Mockito.times(2)).createModule(Mockito.any(), Mockito.any());
        Mockito.verify(fixture.moduleManager).updateModuleInfo(Mockito.any(), Mockito.any(), Mockito.any());
        fixture.environment.assertCounters(6, 7);
    }

    private static final class Fixture {
        final ProjectWriteGateManagerH2Test.Environment environment = new ProjectWriteGateManagerH2Test.Environment();
        final ModuleManager moduleManager = Mockito.mock(ModuleManager.class);
        final ApplicationManager applicationManager = Mockito.mock(ApplicationManager.class);
        final FlowModuleManager flowManager = Mockito.mock(FlowModuleManager.class);
        final OptDataScopeManager scopeManager = Mockito.mock(OptDataScopeManager.class);
        final I18nMessageManager i18nManager = Mockito.mock(I18nMessageManager.class);
        final ModuleController modules;
        final FlowModuleController flows;
        final OptScopeController scopes;
        final I18nController i18n;
        Fixture() {
            environment.jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar(64),APPLICATION_ID varchar(32))");
            environment.jdbc.execute("create table F_OPT_DATA_SCOPE (OPT_SCOPE_CODE varchar(64),MODULE_ID varchar(64))");
            environment.jdbc.update("insert into F_MODULE_INFO values ('module','app'),('foreign','other-app')");
            environment.jdbc.update("insert into F_OPT_DATA_SCOPE values ('scope','module')");
            ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
            ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications);
            ReflectionTestUtils.setField(resolver, "resourceIdentityManager", Mockito.mock(ResourceIdentityManager.class));
            resolver = proxy(resolver, environment);
            Mockito.when(moduleManager.getModuleById("module")).thenAnswer(call -> module());
            Mockito.when(applicationManager.getApplicationInfoById("app")).thenAnswer(call -> environment.applications.getObjectById("app"));
            modules = controller(new ModuleController(), resolver);
            flows = controller(new FlowModuleController(), resolver); ReflectionTestUtils.setField(flows, "flowModuleManager", flowManager);
            scopes = controller(new OptScopeController(), resolver); ReflectionTestUtils.setField(scopes, "optDataScopeManager", scopeManager);
            i18n = controller(new I18nController(), resolver); ReflectionTestUtils.setField(i18n, "i18nMessageManager", i18nManager);
        }
        <T> T controller(T target, ProjectWriteTargetResolver resolver) {
            ReflectionTestUtils.setField(target, "projectWriteGateManager", environment.gate);
            ReflectionTestUtils.setField(target, "projectWriteTargetResolver", resolver);
            ReflectionTestUtils.setField(target, "applicationManager", applicationManager);
            if (!(target instanceof I18nController)) ReflectionTestUtils.setField(target, "moduleManager", moduleManager);
            return proxy(target, environment);
        }
        void write(String id) { environment.jdbc.update("insert into TEST_DESIGN values (?, 'native')", id); }
        ModuleInfo module() { ModuleInfo value = new ModuleInfo(); value.setModuleId("module"); value.setApplicationId("app"); return value; }
        FlowRoleDefine role() { FlowRoleDefine value = new FlowRoleDefine(); value.setModuleId("module"); value.setRoleCode("role"); return value; }
        FlowVariableDefine variable() { FlowVariableDefine value = new FlowVariableDefine(); value.setModuleId("module"); return value; }
        FlowStageDefine stage() { FlowStageDefine value = new FlowStageDefine(); value.setModuleId("module"); return value; }
        FlowOrganizeDefine organize() { FlowOrganizeDefine value = new FlowOrganizeDefine(); value.setModuleId("module"); return value; }
        OptDataScope scope() { OptDataScope value = new OptDataScope(); value.setOptScopeCode("scope"); value.setModuleId("module"); return value; }
        I18nMessage message() { I18nMessage value = new I18nMessage(); value.setApplicationId("app"); value.setMsgKey("label"); return value; }
        List<Runnable> mutations(MockHttpServletRequest request) {
            return List.of(() -> modules.createModule(module(), request), () -> modules.updateModule(module(), request), () -> modules.deleteModule("module", request),
                    () -> flows.saveFlowRoleDefine(role(), request), () -> flows.updateFlowRoleDefine(role(), request), () -> flows.deleteFlowRoleDefine("module", "role", request),
                    () -> flows.saveFlowVariableDefine(variable(), request), () -> flows.updateFlowVariableDefine(variable(), request), () -> flows.deleteFlowVariableDefine("module", "variable", request),
                    () -> flows.saveFlowStageDefine(stage(), request), () -> flows.updateFlowStageDefine(stage(), request), () -> flows.deleteFlowStageDefine("module", "stage", request),
                    () -> flows.saveFlowOrganizeDefine(organize(), request), () -> flows.updateFlowOrganizeDefine(organize(), request), () -> flows.deleteFlowOrganizeDefine("module", "organize", request),
                    () -> scopes.createOptDataScope(scope(), request), () -> scopes.updateOptDataScope(scope(), request), () -> scopes.deleteOptDataScope("scope", request),
                    () -> i18n.createI18nMessage(message(), request), () -> i18n.updateI18nMessage(message(), request), () -> i18n.deleteI18nMessage("app", "label", request));
        }
    }
    private static MockHttpServletRequest request(String generation) { MockHttpServletRequest request = new MockHttpServletRequest(); if (generation != null) request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, generation); return request; }
    @SuppressWarnings("unchecked")
    private static <T> T proxy(T target, ProjectWriteGateManagerH2Test.Environment environment) {
        ProxyFactory factory = new ProxyFactory(target); factory.setProxyTargetClass(true);
        factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource())); return (T) factory.getProxy();
    }
}
