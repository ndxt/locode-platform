package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationMapManager;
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

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ModuleControllerApplicationMapTest {

    @Mock
    private ModuleManager moduleManager;

    @Mock
    private ApplicationManager applicationManager;

    @Mock
    private ApplicationMapManager applicationMapManager;

    @Mock
    private HttpServletRequest request;

    private ModuleController controller;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        controller = new ModuleController();
        ReflectionTestUtils.setField(controller, "moduleManager", moduleManager);
        ReflectionTestUtils.setField(controller, "applicationManager", applicationManager);
        ReflectionTestUtils.setField(controller, "applicationMapManager", applicationMapManager);
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-1");
        application.setTopUnit("tenant-1");
        user = new UserInfo();
        user.setUserCode("user-1");
        lenient().when(applicationManager.getApplicationInfoById("app-1")).thenReturn(application);
    }

    @Test
    void readRequiresTenantMemberPermission() {
        JSONObject expected = JSONObject.of("schemaVersion", 1, "revision", 0);
        when(applicationMapManager.getApplicationMap("app-1")).thenReturn(expected);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);

            assertSame(expected, controller.getApplicationMap("app-1", request));

            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-1", "user-1"));
            verify(applicationManager, never()).checkApplicationDeveloper(anyString(), anyString());
        }
    }

    @Test
    void saveAndBaselineRequireDeveloperPermission() {
        JSONObject saveRequest = JSONObject.of("expectedRevision", 0, "draft", new JSONObject());
        JSONObject saved = JSONObject.of("schemaVersion", 1, "revision", 1);
        when(applicationMapManager.updateApplicationMap("app-1", saveRequest, user)).thenReturn(saved);
        when(applicationMapManager.confirmApplicationMapBaseline("app-1", saveRequest, user)).thenReturn(saved);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);

            assertSame(saved, controller.updateApplicationMap("app-1", saveRequest, request));
            assertSame(saved, controller.confirmApplicationMapBaseline("app-1", saveRequest, request));

            verify(applicationManager, times(2)).checkApplicationDeveloper("app-1", "user-1");
            verify(applicationMapManager).updateApplicationMap("app-1", saveRequest, user);
            verify(applicationMapManager).confirmApplicationMapBaseline("app-1", saveRequest, user);
        }
    }

    @Test
    void readRejectsUnknownApplication() {
        when(applicationManager.getApplicationInfoById("app-x")).thenReturn(null);

        try (MockedStatic<SessionDataUtils> session = mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);

            assertThrows(ObjectException.class, () -> controller.getApplicationMap("app-x", request));
            verify(applicationMapManager, never()).getApplicationMap(anyString());
        }
    }
}
