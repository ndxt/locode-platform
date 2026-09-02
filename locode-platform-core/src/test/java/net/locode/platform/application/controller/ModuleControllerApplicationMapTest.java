package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ModuleControllerApplicationMapTest {

    @Mock
    private ModuleManager moduleManager;

    @Mock
    private ApplicationManager applicationManager;

    @Mock
    private HttpServletRequest request;

    private ModuleController controller;
    private ModuleInfo fileModule;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        controller = new ModuleController();
        ReflectionTestUtils.setField(controller, "moduleManager", moduleManager);
        ReflectionTestUtils.setField(controller, "applicationManager", applicationManager);
        fileModule = new ModuleInfo();
        fileModule.setModuleId("app-1_files");
        fileModule.setApplicationId("app-1");
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-1");
        application.setTopUnit("tenant-1");
        user = new UserInfo();
        user.setUserCode("user-1");
        when(moduleManager.getModuleById("app-1_files")).thenReturn(fileModule);
        lenient().when(applicationManager.getApplicationInfoById("app-1")).thenReturn(application);
    }

    @Test
    void readUsesExistingApplicationAccessPermission() {
        JSONObject expected = JSONObject.of("schemaVersion", 1, "revision", 0);
        when(moduleManager.getApplicationMap("app-1")).thenReturn(expected);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);

            assertSame(expected, controller.getApplicationMap("app-1", request));

            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-1", "user-1"));
            security.verify(
                    () -> SecurityMetadata.assertAdminOrDeveloper("tenant-1", "app-1", "user-1"),
                    never());
        }
    }

    @Test
    void saveAndBaselineUseExistingDeveloperPermission() {
        JSONObject saveRequest = JSONObject.of("expectedRevision", 0, "draft", new JSONObject());
        JSONObject saved = JSONObject.of("schemaVersion", 1, "revision", 1);
        when(moduleManager.updateApplicationMap(fileModule, saveRequest, user)).thenReturn(saved);
        when(moduleManager.confirmApplicationMapBaseline(fileModule, saveRequest, user)).thenReturn(saved);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);

            assertSame(saved, controller.updateApplicationMap("app-1", saveRequest, request));
            assertSame(saved, controller.confirmApplicationMapBaseline("app-1", saveRequest, request));

            security.verify(
                    () -> SecurityMetadata.assertAdminOrDeveloper("tenant-1", "app-1", "user-1"),
                    times(2));
            verify(moduleManager).updateApplicationMap(fileModule, saveRequest, user);
            verify(moduleManager).confirmApplicationMapBaseline(fileModule, saveRequest, user);
        }
    }

    @Test
    void rejectsAFileModuleThatBelongsToAnotherApplication() {
        fileModule.setApplicationId("app-2");
        ApplicationInfo other = new ApplicationInfo();
        other.setApplicationId("app-2");
        other.setTopUnit("tenant-1");
        when(applicationManager.getApplicationInfoById("app-2")).thenReturn(other);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);

            assertThrows(ObjectException.class, () -> controller.getApplicationMap("app-1", request));
            verify(moduleManager, never()).getApplicationMap(anyString());
        }
    }
}
