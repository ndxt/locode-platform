package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.ontology.controller.OntologyDefineController;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyCandidateManager;
import net.locode.platform.ontology.service.OntologyManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.List;

class OntologyWriteControllerH2Test {
    @Test
    void allSixWriteEntrypointsRejectMissingMalformedAndStaleGenerationsBeforeOntologyReadsOrMutations() {
        Fixture fixture = new Fixture();
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String generation : new String[]{null, "07", "6"}) {
                MockHttpServletRequest request = request(generation);
                session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
                for (Runnable call : fixture.mutations(request)) Assertions.assertThrows(ObjectException.class, call::run);
            }
        }
        Mockito.verifyNoInteractions(fixture.manager, fixture.candidates, fixture.access); fixture.environment.assertCounters(3, 7);
    }

    @Test
    void draftCandidateDecisionReviewAndPublicationMutationsCommitAndRollBackWithOneProjectRevisionEach() {
        Fixture fixture = new Fixture(); MockHttpServletRequest request = request("7");
        Mockito.doAnswer(call -> { fixture.write("draft"); return null; }).when(fixture.manager).saveDraft(Mockito.anyString(), Mockito.anyString(), Mockito.nullable(String.class), Mockito.any(), Mockito.anyLong(), Mockito.anyString());
        Mockito.when(fixture.manager.getMergedDraft("app", "module")).thenReturn(JSONObject.of("ontologyId", "model"));
        Mockito.when(fixture.manager.stageDraft(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenAnswer(call -> fixture.result("stage"));
        Mockito.when(fixture.manager.approveDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> fixture.result("approve"));
        Mockito.when(fixture.candidates.save(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyLong(), Mockito.anyString(), Mockito.any(), Mockito.any())).thenAnswer(call -> fixture.result("candidate"));
        Mockito.when(fixture.candidates.decide(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyLong(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> fixture.result("decision"));
        Mockito.when(fixture.manager.publishOntology(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyBoolean())).thenAnswer(call -> { fixture.write("formal"); return new OntologyDefine(); });
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class); var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            long revision = 3;
            for (Runnable call : fixture.mutations(request)) {
                Assertions.assertThrows(IllegalStateException.class, () -> fixture.environment.transaction.execute(status -> { call.run(); throw new IllegalStateException("Synthetic failure after ontology mutation"); }));
                fixture.environment.assertCounters(revision, 7); Assertions.assertEquals(0, fixture.environment.designCount());
                call.run(); fixture.environment.assertCounters(++revision, 7); Assertions.assertEquals(1, fixture.environment.designCount());
                fixture.environment.jdbc.update("delete from TEST_DESIGN");
            }
        }
    }

    @Test
    void forgedModuleApplicationRejectsAndReadOnlyDraftDoesNotRequireOrIncrementGeneration() {
        Fixture fixture = new Fixture(); MockHttpServletRequest request = request("7");
        Mockito.when(fixture.manager.getMergedDraft("app", "module")).thenReturn(JSONObject.of("ontologyId", "model"));
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.saveDraft("forged", "module", fixture.body(), request));
            MockHttpServletRequest read = request(null); session.when(() -> SessionDataUtils.assertGetSessionUser(read)).thenReturn(fixture.environment.user);
            Assertions.assertEquals("model", fixture.controller.getDraft("app", "module", read).getString("ontologyId"));
        }
        Mockito.verify(fixture.manager, Mockito.never()).saveDraft(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.anyLong(), Mockito.anyString());
        fixture.environment.assertCounters(3, 7);
    }

    private static final class Fixture {
        final ProjectWriteGateManagerH2Test.Environment environment = new ProjectWriteGateManagerH2Test.Environment();
        final OntologyManager manager = Mockito.mock(OntologyManager.class);
        final OntologyCandidateManager candidates = Mockito.mock(OntologyCandidateManager.class);
        final OntologyAccess access = Mockito.mock(OntologyAccess.class);
        final OntologyDefineController controller;
        Fixture() {
            environment.jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar,APPLICATION_ID varchar)"); environment.jdbc.update("insert into F_MODULE_INFO values ('module','app')");
            ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver(); ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications); ReflectionTestUtils.setField(resolver, "resourceIdentityManager", Mockito.mock(ResourceIdentityManager.class));
            OntologyDefineController raw = new OntologyDefineController(); ReflectionTestUtils.setField(raw, "projectWriteGateManager", environment.gate); ReflectionTestUtils.setField(raw, "projectWriteTargetResolver", proxy(resolver, environment));
            ReflectionTestUtils.setField(raw, "ontologyManager", manager); ReflectionTestUtils.setField(raw, "candidates", candidates); ReflectionTestUtils.setField(raw, "access", access);
            ApplicationManager applications = Mockito.mock(ApplicationManager.class); Mockito.when(applications.getApplicationInfoById("app")).thenAnswer(call -> environment.applications.getObjectById("app")); ReflectionTestUtils.setField(raw, "applicationManager", applications);
            controller = proxy(raw, environment);
        }
        void write(String id) { environment.jdbc.update("insert into TEST_DESIGN values (?, 'native ontology')", id); }
        JSONObject result(String id) { write(id); return JSONObject.of("reviewId", "review"); }
        JSONObject body() { return JSONObject.of("baseVersion", 0, "category", "objects", "definition", JSONObject.of("ontologyId", "model"), "content", JSONObject.of("id", "object"), "evidence", JSONObject.of("source", "draft"), "expectedRevisions", JSONObject.of("", 1), "reviewId", "review", "contentHash", "hash", "decision", "accepted", "reason", "checked", "comment", "checked"); }
        List<Runnable> mutations(MockHttpServletRequest request) { return List.of(() -> controller.saveCandidate("app", "module", "candidate", body(), request), () -> controller.decideCandidate("app", "module", "candidate", body(), request), () -> controller.stageDraft("app", "module", body(), request), () -> controller.approveDraft("app", "module", body(), request), () -> controller.saveDraft("app", "module", body(), request), () -> controller.publishOntology("app", "module", body(), request)); }
    }
    private static MockHttpServletRequest request(String generation) { MockHttpServletRequest request = new MockHttpServletRequest(); if (generation != null) request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, generation); return request; }
    @SuppressWarnings("unchecked") private static <T> T proxy(T target, ProjectWriteGateManagerH2Test.Environment environment) { ProxyFactory factory = new ProxyFactory(target); factory.setProxyTargetClass(true); factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource())); return (T) factory.getProxy(); }
}
