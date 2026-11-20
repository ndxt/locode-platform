package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.po.LlmServiceConfig;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.LlmServiceConfigManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class LlmServiceConfigControllerTest {
    private LlmServiceConfigController controller;
    private LlmServiceConfigManager manager;
    private HttpServletRequest request;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        controller = new LlmServiceConfigController();
        manager = Mockito.mock(LlmServiceConfigManager.class);
        request = Mockito.mock(HttpServletRequest.class);
        ReflectionTestUtils.setField(controller, "llmServiceConfigManager", manager);
        user = new UserInfo();
        user.setUserCode("user-1");
    }

    @Test
    void resolveUsesSessionTenantWhenTheQueryIsOmitted() {
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setTopUnit("tenant-a");
        LlmServiceConfigView view = new LlmServiceConfigView();
        view.setSource(LlmServiceConfig.SOURCE_TENANT);
        Mockito.when(manager.resolve("tenant-a", "openai")).thenReturn(view);

        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            session.when(() -> SessionDataUtils.getSessionLoginInfo(request)).thenReturn(loginInfo);
            security.when(() -> SecurityMetadata.isSystemAdmin("user-1")).thenReturn(false);

            LlmServiceConfigView resolved = controller.resolve(null, "openai", request);

            Assertions.assertSame(view, resolved);
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "user-1"));
            Mockito.verify(manager).resolve("tenant-a", "openai");
        }
    }

    @Test
    void resolveWithoutTenantContextDoesNotCallTheManager() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            session.when(() -> SessionDataUtils.getSessionLoginInfo(request)).thenReturn(null);

            ObjectException error = Assertions.assertThrows(ObjectException.class,
                    () -> controller.resolve("  ", null, request));

            Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, error.getExceptionCode());
            Mockito.verifyNoInteractions(manager);
        }
    }

    @Test
    void platformReadRequiresSystemAdmin() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            security.when(() -> SecurityMetadata.isSystemAdmin("user-1")).thenReturn(false);

            ObjectException error = Assertions.assertThrows(ObjectException.class,
                    () -> controller.getPlatform(request));

            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, error.getExceptionCode());
            Mockito.verifyNoInteractions(manager);
        }
    }

    @Test
    void platformWriteRequiresSystemAdmin() {
        var body = new LlmServiceConfigUpdateRequest();
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            security.when(() -> SecurityMetadata.isSystemAdmin("user-1")).thenReturn(false);

            ObjectException error = Assertions.assertThrows(ObjectException.class,
                    () -> controller.savePlatform("openai", body, request));
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, error.getExceptionCode());
            Mockito.verifyNoInteractions(manager);

            security.when(() -> SecurityMetadata.isSystemAdmin("user-1")).thenReturn(true);
            controller.savePlatform("openai", body, request);
            Mockito.verify(manager).savePlatform("openai", body, "user-1");
        }
    }

    @Test
    void platformReadReturnsEffectiveConfigWithoutSaving() {
        LlmServiceConfigView view = new LlmServiceConfigView();
        view.setSource(LlmServiceConfig.SOURCE_PLATFORM);
        Mockito.when(manager.getPlatform()).thenReturn(view);

        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            security.when(() -> SecurityMetadata.isSystemAdmin("user-1")).thenReturn(true);

            Assertions.assertSame(view, controller.getPlatform(request));
            Mockito.verify(manager).getPlatform();
            Mockito.verify(manager, Mockito.never()).saveTenant(
                    Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
        }
    }
}
