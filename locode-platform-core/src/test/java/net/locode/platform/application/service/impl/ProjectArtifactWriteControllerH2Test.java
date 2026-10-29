package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.controller.ApplicationDocumentController;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.dde.controller.OptApiInfoController;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.controller.PageController;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.workflow.controller.FlowDefineController;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Actual HTTP header consumers plus real App locks/counter transactions. Domain publishing remains a seam. */
class ProjectArtifactWriteControllerH2Test {
    @Test
    void missingAndMalformedHeaderRejectEveryArtifactFamilyBeforeAnyOwnershipOrDomainRead() {
        var gate = Mockito.mock(ProjectWriteGateManager.class);
        var resolver = Mockito.mock(ProjectWriteTargetResolver.class);
        var workspace = Mockito.mock(WorkspaceSyncManager.class);
        PageController pages = controller(new PageController(), gate, resolver, workspace);
        OptApiInfoController apis = controller(new OptApiInfoController(), gate, resolver, workspace);
        FlowDefineController flows = controller(new FlowDefineController(), gate, resolver, workspace);
        ApplicationDocumentController documents = controller(new ApplicationDocumentController(), gate, resolver, workspace);
        for (String generation : new String[]{null, "", "07", "-1", "7.0", "9223372036854775808"}) {
            MockHttpServletRequest request = request(generation);
            for (Runnable call : java.util.List.<Runnable>of(
                    () -> pages.createPageDraft(new PageDraft(), null, "page", request),
                    () -> apis.createOptApiDraft(new OptApiDraft(), null, request),
                    () -> flows.createFlowDefine(new FlowInfo(), null, request),
                    () -> documents.createDocument(null, null, request))) {
                ObjectException error = Assertions.assertThrows(ObjectException.class, call::run);
                Assertions.assertEquals(generation == null ? "PROJECT_GENERATION_REQUIRED" : "PROJECT_WRITE_REQUEST_INVALID",
                        ((JSONObject) error.getObjectData()).getString("code"));
            }
        }
        Mockito.verifyNoInteractions(gate, resolver, workspace);
    }

    @Test
    void staleActualModuleGenerationRejectsAllCreateRequestsBeforeDomainMutation() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        environment.jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar(64), APPLICATION_ID varchar(32))");
        environment.jdbc.update("insert into F_MODULE_INFO values ('module','app')");
        ProjectWriteTargetResolver resolver = resolver(environment);
        WorkspaceSyncManager workspace = Mockito.mock(WorkspaceSyncManager.class);
        var pages = proxy(controller(new PageController(), environment.gate, resolver, workspace), environment);
        var apis = proxy(controller(new OptApiInfoController(), environment.gate, resolver, workspace), environment);
        var flows = proxy(controller(new FlowDefineController(), environment.gate, resolver, workspace), environment);
        var documents = proxy(controller(new ApplicationDocumentController(), environment.gate, resolver, workspace), environment);
        MockHttpServletRequest request = request("6");
        PageDraft page = new PageDraft(); page.setModuleId("module");
        OptApiDraft api = new OptApiDraft(); api.setModuleId("module");
        FlowInfo flow = new FlowInfo(); flow.setModuleId("module");
        var document = new net.locode.platform.application.po.ApplicationDocument(); document.setModuleId("module");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(environment.user);
            for (Runnable call : java.util.List.<Runnable>of(() -> pages.createPageDraft(page, null, "page", request),
                    () -> apis.createOptApiDraft(api, null, request), () -> flows.createFlowDefine(flow, null, request),
                    () -> documents.createDocument(document, null, request))) {
                ObjectException error = Assertions.assertThrows(ObjectException.class, call::run);
                Assertions.assertEquals("PROJECT_GENERATION_CHANGED", ((JSONObject) error.getObjectData()).getString("code"));
            }
        }
        Mockito.verifyNoInteractions(workspace); environment.assertCounters(3, 7);
        Assertions.assertThrows(ObjectException.class, () -> resolver.creationApplication("forged-app", "module"));
    }

    @Test
    void pagePublicationUsesActualOwnerAndCommitsCounterWithDomainWriteOrRollsBothBack() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        environment.jdbc.execute("create table F_PAGE_DRAFT (PAGE_ID varchar(64), APPLICATION_ID varchar(64))");
        environment.jdbc.update("insert into F_PAGE_DRAFT values ('page','app')");
        var pageManager = Mockito.mock(PageDefineManager.class);
        var controller = controller(new PageController(), environment.gate, resolver(environment), Mockito.mock(WorkspaceSyncManager.class));
        ReflectionTestUtils.setField(controller, "pageDefineManager", pageManager);
        ReflectionTestUtils.setField(controller, "applicationManager", Mockito.mock(net.locode.platform.application.service.ApplicationManager.class));
        PageController pages = proxy(controller, environment);
        PageDraft draft = new PageDraft(); draft.setPageId("page"); draft.setApplicationId("app"); draft.setTopUnit("tenant");
        Mockito.when(pageManager.getPageDraft("page")).thenReturn(draft);
        Mockito.when(pageManager.publishPageDraft("page", "author", "digest")).thenAnswer(call -> {
            environment.jdbc.update("insert into TEST_DESIGN values ('published','native formal')"); return new PageDefine();
        });
        MockHttpServletRequest request = request("7");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class);
             var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(environment.user);
            pages.publishPageDraft("page", JSONObject.of("expectedDraftDigest", "digest"), request);
            environment.assertCounters(4, 7); Assertions.assertEquals(1, environment.designCount());
            environment.jdbc.update("delete from TEST_DESIGN");
            environment.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=?", Long.MAX_VALUE);
            Assertions.assertThrows(ObjectException.class, () -> pages.publishPageDraft("page", JSONObject.of("expectedDraftDigest", "digest"), request));
            environment.assertCounters(Long.MAX_VALUE, 7); Assertions.assertEquals(0, environment.designCount());
            request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "another-app");
            Assertions.assertThrows(ObjectException.class, () -> pages.publishPageDraft("page", JSONObject.of("expectedDraftDigest", "digest"), request));
        }
        Mockito.verify(pageManager, Mockito.times(2)).getPageDraft("page");
    }

    @Test
    void scalarOwnerLookupSuspendsOuterTransactionAndIsRevalidatedAfterTheAppLock() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        environment.jdbc.execute("create table F_PAGE_DRAFT (PAGE_ID varchar(64), APPLICATION_ID varchar(64))");
        environment.jdbc.update("insert into F_PAGE_DRAFT values ('page','app')");
        ProjectWriteTargetResolver target = new ProjectWriteTargetResolver();
        ReflectionTestUtils.setField(target, "applicationInfoDao", environment.applications);
        ReflectionTestUtils.setField(target, "resourceIdentityManager", Mockito.mock(ResourceIdentityManager.class));
        ProxyFactory factory = new ProxyFactory(target); factory.setProxyTargetClass(true);
        factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource()));
        factory.addAdvice((org.aopalliance.intercept.MethodInterceptor) invocation -> {
            if ("resourceApplication".equals(invocation.getMethod().getName()))
                Assertions.assertFalse(TransactionSynchronizationManager.isActualTransactionActive());
            return invocation.proceed();
        });
        var resolver = (ProjectWriteTargetResolver) factory.getProxy();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.executeWithoutResult(status -> {
                Assertions.assertTrue(TransactionSynchronizationManager.isActualTransactionActive());
                String application = resolver.resourceApplication("page", "page", request("7"));
                Assertions.assertTrue(TransactionSynchronizationManager.isActualTransactionActive());
                environment.gate.execute(application, "7", environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                    environment.jdbc.update("update F_PAGE_DRAFT set APPLICATION_ID='different' where PAGE_ID='page'");
                    resolver.assertResourceScope("app", "page", "page", request("7")); return null;
                });
            });
        } catch (ObjectException expected) {
            Assertions.assertEquals("app", environment.jdbc.queryForObject("select APPLICATION_ID from F_PAGE_DRAFT", String.class));
            environment.assertCounters(3, 7); return;
        }
        Assertions.fail("Changed native ownership must reject and roll back the transaction");
    }

    private static MockHttpServletRequest request(String generation) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        if (generation != null) request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, generation); return request;
    }
    private static ProjectWriteTargetResolver resolver(ProjectWriteGateManagerH2Test.Environment environment) {
        ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
        ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications);
        ReflectionTestUtils.setField(resolver, "resourceIdentityManager", Mockito.mock(ResourceIdentityManager.class));
        return proxy(resolver, environment);
    }
    private static <T> T controller(T controller, ProjectWriteGateManager gate, ProjectWriteTargetResolver resolver, WorkspaceSyncManager workspace) {
        ReflectionTestUtils.setField(controller, "projectWriteGateManager", gate);
        ReflectionTestUtils.setField(controller, "projectWriteTargetResolver", resolver);
        ReflectionTestUtils.setField(controller, "workspaceSyncManager", workspace);
        if (controller instanceof PageController || controller instanceof OptApiInfoController)
            ReflectionTestUtils.setField(controller, "resourceIdentityManager", Mockito.mock(ResourceIdentityManager.class));
        return controller;
    }
    @SuppressWarnings("unchecked")
    private static <T> T proxy(T target, ProjectWriteGateManagerH2Test.Environment environment) {
        ProxyFactory factory = new ProxyFactory(target); factory.setProxyTargetClass(true);
        factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource())); return (T) factory.getProxy();
    }
}
