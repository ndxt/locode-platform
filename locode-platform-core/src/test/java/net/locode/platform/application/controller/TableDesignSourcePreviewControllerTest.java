package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.service.TableDesignDocumentWriteGuard;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class TableDesignSourcePreviewControllerTest {
    static class Fixture {
        final ApplicationDocumentController controller = new ApplicationDocumentController();
        final ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        final ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        final ProjectWriteTargetResolver scopes = Mockito.mock(ProjectWriteTargetResolver.class);
        final TableDesignDocumentWriteGuard guard = Mockito.mock(TableDesignDocumentWriteGuard.class);
        final MockHttpServletRequest request = new MockHttpServletRequest("POST", "/app/document/validate-table-design/app");
        final UserInfo user = new UserInfo();
        Fixture() {
            ReflectionTestUtils.setField(controller, "applicationDocumentManager", documents);
            ReflectionTestUtils.setField(controller, "applicationManager", applications);
            ReflectionTestUtils.setField(controller, "projectWriteTargetResolver", scopes);
            ReflectionTestUtils.setField(controller, "tableDesignWriteGuard", guard);
            ApplicationInfo application = new ApplicationInfo(); application.setApplicationId("app"); application.setTopUnit("tenant");
            Mockito.when(applications.getApplicationInfoById("app")).thenReturn(application);
            user.setUserCode("actual-user");
        }
        ApplicationDocument document() {
            ApplicationDocument document = new ApplicationDocument(); document.setApplicationId("app");
            document.setModuleId("module"); document.setDocId("native-doc"); document.setDocType("tableDesign");
            document.setDocContent("{\"nativeOldBody\":true}");
            Mockito.when(documents.getDocumentById("native-doc")).thenReturn(document);
            return document;
        }
    }

    @Test
    void createDoesNotAllocateAFutureDocumentIdAndBindsActualModuleCreationScope() {
        Fixture f = new Fixture();
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(f.request)).thenReturn(f.user);
            f.controller.validateTableDesign("app", JSONObject.of("operation", "create", "moduleId", "module", "content", new JSONObject()), f.request);
            Mockito.verify(f.scopes).assertCreationScope("app", "app", "module");
            Mockito.verify(f.guard).preview(Mockito.argThat(target -> target.getDocId() == null
                    && "app".equals(target.getApplicationId()) && "module".equals(target.getModuleId())
                    && "tableDesign".equals(target.getDocType())), Mockito.eq("{}"), Mockito.eq("actual-user"), Mockito.eq(true));
            Mockito.verifyNoInteractions(f.documents);
        }
    }

    @Test
    void updateLoadsTheActualDocumentAndRetainsItsOriginalBodyAndModule() {
        Fixture f = new Fixture(); ApplicationDocument nativeDocument = f.document();
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(f.request)).thenReturn(f.user);
            f.controller.validateTableDesign("app", JSONObject.of("operation", "update", "docId", "native-doc", "content", JSONObject.of("newBody", true)), f.request);
            Mockito.verify(f.guard).preview(Mockito.same(nativeDocument), Mockito.eq("{\"newBody\":true}"), Mockito.eq("actual-user"), Mockito.eq(false));
            Assertions.assertEquals("{\"nativeOldBody\":true}", nativeDocument.getDocContent());
            Mockito.verify(f.documents).getDocumentById("native-doc");
            Mockito.verifyNoMoreInteractions(f.documents);
            Mockito.verifyNoInteractions(f.scopes);
        }
    }

    @Test
    void updateRequiresExistingNativeIdentityTypeOwnerAndSelectedModule() {
        for (String kind : java.util.List.of("missing", "owner", "type", "module", "deleted")) {
            Fixture f = new Fixture(); ApplicationDocument nativeDocument = f.document();
            JSONObject input = JSONObject.of("operation", "update", "docId", "native-doc", "content", new JSONObject());
            switch (kind) {
                case "missing" -> Mockito.when(f.documents.getDocumentById("native-doc")).thenReturn(null);
                case "owner" -> nativeDocument.setApplicationId("foreign");
                case "type" -> nativeDocument.setDocType("requirement");
                case "module" -> input.put("moduleId", "foreign-module");
                case "deleted" -> nativeDocument.setDeleted(true);
            }
            try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
                session.when(() -> SessionDataUtils.assertGetSessionUser(f.request)).thenReturn(f.user);
                Assertions.assertThrows(RuntimeException.class, () -> f.controller.validateTableDesign("app", input, f.request), kind);
                Mockito.verifyNoInteractions(f.guard);
            }
        }
    }

    @Test
    void authorizationRunsBeforeSourceValidationAndTheBodyCannotSupplyAUserOrApplication() {
        Fixture f = new Fixture();
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(f.request)).thenReturn(f.user);
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "actual-user"))
                    .thenThrow(new IllegalStateException("denied"));
            Assertions.assertThrows(RuntimeException.class, () -> f.controller.validateTableDesign("app", JSONObject.of("operation", "create", "content", new JSONObject()), f.request));
            Mockito.verifyNoInteractions(f.guard, f.documents, f.scopes);
        }
        for (String extra : java.util.List.of("applicationId", "userCode", "confirmWrite", "expectedFingerprint")) {
            Fixture denied = new Fixture();
            try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
                session.when(() -> SessionDataUtils.assertGetSessionUser(denied.request)).thenReturn(denied.user);
                Assertions.assertThrows(RuntimeException.class, () -> denied.controller.validateTableDesign("app", JSONObject.of("operation", "create", "content", new JSONObject(), extra, "forged"), denied.request));
                Mockito.verifyNoInteractions(denied.guard, denied.documents, denied.scopes);
            }
        }
    }
}
