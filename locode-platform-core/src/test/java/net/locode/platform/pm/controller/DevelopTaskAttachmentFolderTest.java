package net.locode.platform.pm.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.WorkGroupManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

@ExtendWith(MockitoExtension.class)
class DevelopTaskAttachmentFolderTest {

    @Mock
    private ApplicationManager applicationManager;

    @Mock
    private WorkGroupManager workGroupManager;

    @Mock
    private DevelopTaskManager developTaskManager;

    @Mock
    private HttpServletRequest request;

    private DevelopTaskController controller;

    @BeforeEach
    void setUp() {
        controller = new DevelopTaskController();
        ReflectionTestUtils.setField(controller, "applicationManager", applicationManager);
        ReflectionTestUtils.setField(controller, "workGroupManager", workGroupManager);
        ReflectionTestUtils.setField(controller, "developTaskManager", developTaskManager);
    }

    @Test
    void tenantUserWithoutProjectRoleCanPrepareFeedbackFolderInResolvedApplicationScope() {
        Mockito.when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        FileFolderInfo folder = new FileFolderInfo();
        folder.setLibraryId("app-a");
        folder.setFolderId("feedback-folder");
        Mockito.when(developTaskManager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"))
            .thenReturn(folder);
        UserUnit membership = new UserUnit();
        membership.setTopUnit("tenant-a");
        membership.setUserCode("tenant-user");

        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> repository = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));
            repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant-a", "tenant-user"))
                .thenReturn(List.of(membership));
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "tenant-user"))
                .thenCallRealMethod();

            JSONObject location = controller.prepareIssueAttachmentFolder("app-a", null, request);

            Assertions.assertEquals("app-a", location.getString("applicationId"));
            Assertions.assertEquals("tenant-a", location.getString("topUnit"));
            Assertions.assertEquals("app-a", location.getString("libraryId"));
            Assertions.assertEquals("attachments/feedback", location.getString("folderPath"));
            Assertions.assertEquals("feedback-folder", location.getString("folderId"));
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "tenant-user"));
            Mockito.verify(developTaskManager).prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user");
            Mockito.verifyNoInteractions(workGroupManager);
        }
    }

    @Test
    void userOutsideApplicationTenantCannotPrepareOrDiscoverAttachmentFolder() {
        Mockito.when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> repository = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("outsider"));
            repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant-a", "outsider"))
                .thenReturn(List.of());
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "outsider"))
                .thenCallRealMethod();

            ObjectException forbidden = Assertions.assertThrows(ObjectException.class,
                () -> controller.prepareIssueAttachmentFolder("app-a", null, request));

            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, forbidden.getExceptionCode());
            Mockito.verifyNoInteractions(workGroupManager, developTaskManager);
        }
    }

    @Test
    void suppliedTenantCannotOverrideApplicationTenant() {
        Mockito.when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application());
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));

            Assertions.assertThrows(ObjectException.class,
                () -> controller.prepareIssueAttachmentFolder("app-a", "another-tenant", request));

            security.verifyNoInteractions();
            Mockito.verifyNoInteractions(workGroupManager, developTaskManager);
        }
    }

    @Test
    void unknownApplicationDoesNotPrepareAnyFolder() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user("tenant-user"));

            Assertions.assertThrows(ObjectException.class,
                () -> controller.prepareIssueAttachmentFolder("missing-app", null, request));

            security.verifyNoInteractions();
            Mockito.verifyNoInteractions(workGroupManager, developTaskManager);
        }
    }

    private ApplicationInfo application() {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-a");
        application.setTopUnit("tenant-a");
        return application;
    }

    private UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }
}
