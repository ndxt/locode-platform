package net.locode.platform.pm.controller;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.HelpDocContentRequest;
import net.locode.platform.pm.po.HelpDoc;
import net.locode.platform.pm.service.HelpDocManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class HelpDocControllerTest {
    private final HelpDocManager docs = Mockito.mock(HelpDocManager.class);
    private final ApplicationManager applications = Mockito.mock(ApplicationManager.class);
    private final HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
    private HelpDocController controller;
    private MockedStatic<SessionDataUtils> session;
    private MockedStatic<SecurityMetadata> security;
    private MockedStatic<OperationLogCenter> logs;

    @BeforeEach
    void setUp() {
        controller = new HelpDocController();
        ReflectionTestUtils.setField(controller, "helpDocManager", docs);
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-a");
        application.setTopUnit("tenant-a");
        Mockito.when(applications.getApplicationInfoById("app-a")).thenReturn(application);
        UserInfo user = new UserInfo();
        user.setUserCode("user-a");
        session = Mockito.mockStatic(SessionDataUtils.class);
        session.when(() -> SessionDataUtils.assertGetSessionUser(Mockito.any())).thenReturn(user);
        security = Mockito.mockStatic(SecurityMetadata.class, Mockito.CALLS_REAL_METHODS);
        security.when(() -> SecurityMetadata.getUserGroupRoleCode(Mockito.anyString(), Mockito.anyString(), Mockito.anyString()))
                .thenReturn(null);
        logs = Mockito.mockStatic(OperationLogCenter.class);
    }

    @AfterEach
    void tearDown() {
        logs.close();
        security.close();
        session.close();
    }

    @Test
    void tenantOwnerWithoutProjectRoleCanCreateAndRenameInTheRealTenant() {
        tenantRole(ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
        HelpDoc created = doc();
        created.setTopUnit(null);
        Assertions.assertSame(created, controller.createHelpDoc(created, request));
        Assertions.assertEquals("tenant-a", created.getTopUnit());
        Assertions.assertEquals("user-a", created.getLastUpdator());
        Mockito.verify(docs).createHelpDoc(created);

        Mockito.when(docs.getHelpDoc("doc-a")).thenReturn(doc());
        HelpDoc renamed = doc();
        renamed.setDocTitle("Renamed");
        controller.updateHelpDoc(renamed, request);
        Mockito.verify(docs).updateHelpDoc(renamed);
    }

    @Test
    void projectDeveloperCanCreateWithoutBeingTenantAdmin() {
        security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "user-a", "app-a"))
                .thenReturn(ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP);
        controller.createHelpDoc(doc(), request);
        Mockito.verify(docs).createHelpDoc(Mockito.any());
    }

    @Test
    void ordinaryUserCannotCreateRenameOrSaveContentButCanRead() {
        HelpDoc existing = doc();
        Mockito.when(docs.getHelpDoc("doc-a")).thenReturn(existing);
        Assertions.assertSame(existing, controller.getHelpDoc("doc-a"));
        Assertions.assertThrows(ObjectException.class, () -> controller.createHelpDoc(doc(), request));
        Assertions.assertThrows(ObjectException.class, () -> controller.updateHelpDoc(doc(), request));
        HelpDocContentRequest content = new HelpDocContentRequest();
        content.setDocFile("Changed");
        Assertions.assertThrows(ObjectException.class, () -> controller.updateHelpDocContent("doc-a", content, request));
        Mockito.verify(docs, Mockito.never()).createHelpDoc(Mockito.any());
        Mockito.verify(docs, Mockito.never()).updateHelpDoc(Mockito.any());
        Mockito.verify(docs, Mockito.never()).updateHelpDocContent(Mockito.anyString(), Mockito.anyString());
    }

    @Test
    void createRejectsForgedTenantAndRenameUsesPersistedDocumentScope() {
        tenantRole(ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
        HelpDoc forged = doc();
        forged.setTopUnit("system");
        Assertions.assertThrows(ObjectException.class, () -> controller.createHelpDoc(forged, request));
        Mockito.when(docs.getHelpDoc("doc-a")).thenReturn(doc());
        forged.setApplicationId("other-app");
        Assertions.assertThrows(ObjectException.class, () -> controller.updateHelpDoc(forged, request));
        Mockito.verify(docs, Mockito.never()).createHelpDoc(Mockito.any());
        Mockito.verify(docs, Mockito.never()).updateHelpDoc(Mockito.any());
    }

    @Test
    void contentJsonPreservesMarkdownQuotesNewlinesAndCanBeCleared() throws Exception {
        tenantRole(ConstValueRepo.GROUP_ROLE_TENANT_ADMIN);
        Mockito.when(docs.getHelpDoc("doc-a")).thenReturn(doc());
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();
        int status = mvc.perform(MockMvcRequestBuilders.put("/pm/help/content")
                .param("docId", "doc-a")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"docFile\":\"# Title\\n\\\"quoted\\\" and \\\\ path\"}"))
                .andReturn().getResponse().getStatus();
        Assertions.assertEquals(200, status);
        Mockito.verify(docs).updateHelpDocContent("doc-a", "# Title\n\"quoted\" and \\ path");
        HelpDocContentRequest clear = new HelpDocContentRequest();
        clear.setDocFile("");
        controller.updateHelpDocContent("doc-a", clear, request);
        Mockito.verify(docs).updateHelpDocContent("doc-a", "");
        Assertions.assertThrows(ObjectException.class,
                () -> controller.updateHelpDocContent("doc-a", new HelpDocContentRequest(), request));
    }

    private void tenantRole(String role) {
        security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "user-a", "tenant-a")).thenReturn(role);
    }

    private HelpDoc doc() {
        HelpDoc doc = new HelpDoc();
        doc.setDocId("doc-a");
        doc.setApplicationId("app-a");
        doc.setTopUnit("tenant-a");
        doc.setDocTitle("Document");
        return doc;
    }
}
