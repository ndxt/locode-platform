package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.controller.OntologyDefineController;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDocumentStore;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** Actual controller -> ontology store -> workspace -> nested project gate, using only H2 memory. */
class OntologyWorkspaceGenerationH2Test {
    @ParameterizedTest
    @ValueSource(strings = {"0", "9007199254740993"})
    void saveStageApproveAndPublishKeepTheOriginalGenerationAndOneRevisionPerTransaction(String generation) throws Exception {
        Fixture fixture = new Fixture(generation);
        MockHttpServletRequest request = fixture.request(generation);
        try (var session = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class);
             var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            fixture.controller.saveDraft("app", "module", JSONObject.of("baseVersion", 0, "definition", definition()), request);
            fixture.assertState(4, generation, "1", "draft");
            JSONObject stage = fixture.controller.stageDraft("app", "module", JSONObject.of("expectedRevisions", JSONObject.of("", 1)), request);
            fixture.assertState(5, generation, "2", "staged");
            fixture.controller.approveDraft("app", "module", JSONObject.of("reviewId", stage.getString("reviewId"),
                    "contentHash", stage.getString("contentHash"), "comment", "Reviewed isolated fixture"), request);
            fixture.assertState(6, generation, "3", "approved");
            fixture.controller.publishOntology("app", "module", JSONObject.of("confirmWarnings", true), request);
            fixture.assertState(7, generation, "4", "published");
            Assertions.assertEquals(1, fixture.environment.jdbc.queryForObject("select count(*) from F_ONTOLOGY_DEFINE", Integer.class));
            Assertions.assertThrows(IllegalStateException.class, () -> fixture.environment.transaction.execute(status -> {
                fixture.controller.saveDraft("app", "module", JSONObject.of("baseVersion", 1, "definition", definition()), request);
                throw new IllegalStateException("Synthetic failure after native ontology and workspace writes");
            }));
            fixture.assertState(7, generation, "4", "published");
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "9007199254740993"})
    void missingStaleForgedScopeAndUnauthorizedRequestsCannotWriteNativeDocuments(String generation) throws Exception {
        Fixture fixture = new Fixture(generation);
        try (var session = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String value : new String[]{null, "00", Long.toString(Long.parseLong(generation) + 1)}) {
                MockHttpServletRequest request = fixture.request(value);
                session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
                Assertions.assertThrows(ObjectException.class, () -> fixture.controller.saveDraft("app", "module",
                        JSONObject.of("baseVersion", 0, "definition", definition()), request));
            }
            MockHttpServletRequest request = fixture.request(generation);
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.saveDraft("forged", "module",
                    JSONObject.of("baseVersion", 0, "definition", definition()), request));
            for (String field : List.of("topUnit", "applicationId", "moduleId")) {
                JSONObject forged = definition(); forged.getJSONObject("scope").put(field, "forged");
                Assertions.assertThrows(ObjectException.class, () -> fixture.controller.saveDraft("app", "module",
                        JSONObject.of("baseVersion", 0, "definition", forged), request));
            }
            Assertions.assertThrows(ObjectException.class, () -> fixture.environment.transaction.execute(status -> fixture.environment.gate.execute("app", generation,
                    fixture.environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                        ApplicationDocument crossApp = fixture.document("other");
                        fixture.documents.updateLockedDocument(crossApp, definition().toJSONString(), "author", null);
                        return null;
                    })));
            Assertions.assertThrows(ObjectException.class, () -> fixture.environment.transaction.execute(status -> fixture.environment.gate.execute("app", generation,
                    fixture.environment.user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                        fixture.documents.updateLockedDocument(fixture.document("app"), definition().toJSONString(), "forged-user", null);
                        return null;
                    })));
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic tenant/project permission denial"));
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.saveDraft("app", "module",
                    JSONObject.of("baseVersion", 0, "definition", definition()), request));
        }
        Assertions.assertThrows(ObjectException.class, () -> fixture.environment.transaction.execute(status -> {
            fixture.documents.updateLockedDocument(fixture.document("app"), definition().toJSONString(), "author", null);
            return null;
        }));
        fixture.environment.assertCounters(3, Long.parseLong(generation));
        Assertions.assertEquals(0, fixture.environment.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where DOC_TYPE='ontology'", Integer.class));
        Assertions.assertEquals("0", fixture.environment.workspace.getSnapshot("app").getString("revision"));
    }

    @Test
    void scopeGenerationRequiresTheOriginalTransactionAndNeverReturnsPredictedVersionGeneration() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        Assertions.assertThrows(RuntimeException.class, () -> environment.gate.scopeGeneration("app"));
        Assertions.assertThrows(ObjectException.class, () -> environment.transaction.execute(status -> environment.gate.scopeGeneration("app")));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user,
                    ProjectWriteGateManager.WriteMode.VERSION, () -> {
                        environment.gate.markChanged("app");
                        Assertions.assertEquals("8", environment.gate.projectState("app").getString("generation"));
                        Assertions.assertEquals("7", environment.gate.scopeGeneration("app"));
                        return null;
                    }));
        }
        environment.assertCounters(4, 8);
    }

    private static JSONObject definition() {
        return JSONObject.of("$schema", "locode.business-ontology/v1", "ontologyId", "model",
                "scope", JSONObject.of("topUnit", "tenant", "applicationId", "app", "moduleId", "module"),
                "version", JSONObject.of("number", 0, "state", "draft"), "objects", JSONArray.of(JSONObject.of("id", "order")));
    }

    private static final class Fixture {
        final ProjectWriteGateManagerH2Test.Environment environment = new ProjectWriteGateManagerH2Test.Environment();
        final OntologyDocumentStore documents = new OntologyDocumentStore();
        final ApplicationDocumentDao documentDao = new ApplicationDocumentDao();
        final OntologyDraftStore drafts = new OntologyDraftStore();
        final OntologyDefineController controller;

        Fixture(String generation) throws Exception {
            environment.jdbc.update("update F_APPLICATION_INFO set GENERATION=?", Long.parseLong(generation));
            environment.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
            environment.jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar primary key,APPLICATION_ID varchar)");
            environment.jdbc.update("insert into F_MODULE_INFO values ('module','app')");
            String ddl = Files.readString(Path.of("../locode-background-apis/deploy/sql/p10_create_f_ontology.sql")).replaceAll("(?m)^--.*$", "");
            for (String statement : ddl.split(";")) if (!statement.isBlank()) environment.jdbc.execute(statement);
            documentDao.setDataSource(environment.applications.getDataSource());
            var beans = new DefaultListableBeanFactory(); beans.registerSingleton("workspace", environment.workspace);
            ReflectionTestUtils.setField(documents, "documents", documentDao);
            ReflectionTestUtils.setField(documents, "workspace", beans.getBeanProvider(WorkspaceSyncManager.class));
            ReflectionTestUtils.setField(documents, "projectWriteGate", environment.gate);
            ReflectionTestUtils.setField(drafts, "documentManager", documents);
            OntologyAccess access = Mockito.mock(OntologyAccess.class);
            Mockito.when(access.requireModule("app", "module", true)).thenAnswer(call -> environment.applications.getObjectById("app"));
            Mockito.doCallRealMethod().when(access).requireScope(Mockito.any(), Mockito.any(), Mockito.anyString());
            Mockito.when(access.currentUser()).thenReturn("author");
            OntologyManagerImpl manager = new OntologyManagerImpl();
            ReflectionTestUtils.setField(manager, "draftStore", drafts); ReflectionTestUtils.setField(manager, "access", access);
            OntologyValidationService validation = Mockito.mock(OntologyValidationService.class);
            Mockito.when(validation.validate(Mockito.any())).thenAnswer(call -> new ArrayList<>());
            ReflectionTestUtils.setField(manager, "ontologyValidationService", validation);
            OntologyDriftDetector drift = Mockito.mock(OntologyDriftDetector.class);
            Mockito.when(drift.detectSnapshot(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenReturn(List.of());
            ReflectionTestUtils.setField(manager, "driftDetector", drift);
            OntologyDefineDao definitions = new OntologyDefineDao(); definitions.setDataSource(documentDao.getDataSource());
            OntologyDependencyDao dependencies = new OntologyDependencyDao(); dependencies.setDataSource(documentDao.getDataSource());
            ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions); ReflectionTestUtils.setField(manager, "dependencyDao", dependencies);
            ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
            ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications);
            OntologyDefineController raw = new OntologyDefineController();
            ReflectionTestUtils.setField(raw, "projectWriteGateManager", environment.gate);
            ReflectionTestUtils.setField(raw, "projectWriteTargetResolver", resolver);
            ReflectionTestUtils.setField(raw, "ontologyManager", manager); ReflectionTestUtils.setField(raw, "access", access);
            ApplicationManager applications = Mockito.mock(ApplicationManager.class);
            Mockito.when(applications.getApplicationInfoById("app")).thenAnswer(call -> environment.applications.getObjectById("app"));
            ReflectionTestUtils.setField(raw, "applicationManager", applications);
            ProxyFactory factory = new ProxyFactory(raw); factory.setProxyTargetClass(true);
            factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource()));
            controller = (OntologyDefineController) factory.getProxy();
        }

        MockHttpServletRequest request(String generation) {
            MockHttpServletRequest request = new MockHttpServletRequest();
            if (generation != null) request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, generation);
            return request;
        }

        ApplicationDocument document(String applicationId) {
            ApplicationDocument row = new ApplicationDocument(); row.setDocId("isolated-ontology");
            row.setApplicationId(applicationId); row.setModuleId("module"); row.setDocType("ontology");
            row.setDocName("Model"); row.setDocContent(definition().toJSONString()); return row;
        }

        void assertState(long revision, String generation, String workspaceRevision, String state) {
            environment.assertCounters(revision, Long.parseLong(generation));
            JSONObject snapshot = environment.workspace.getSnapshot("app");
            Assertions.assertEquals(workspaceRevision, snapshot.getString("revision"));
            Assertions.assertEquals(generation, snapshot.getString("generation"));
            Assertions.assertEquals(Long.toString(revision), snapshot.getString("projectRevision"));
            Assertions.assertEquals(state, drafts.getDefaultDraft("app", "module").getJSONObject("version").getString("state"));
        }
    }
}
