package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSONObject;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FileLibraryEnsureControllerTest {
    @Test
    void ignoresClientOwnerTenantAndRoleParametersAndRequiresNoAdministrator() {
        var manager = Mockito.mock(FileLibraryManager.class);
        var controller = new FileLibraryController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
        var request = Mockito.mock(HttpServletRequest.class);
        var actor = new UserInfo(); actor.setUserCode("fixture-session-user");
        var result = new JSONObject(); result.put("created", true);
        Mockito.when(manager.ensurePersonalLibrary("fixture-app", actor)).thenReturn(result);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(actor);
            Assertions.assertSame(result, controller.ensurePersonalLibrary("fixture-app", request));
            Mockito.verify(manager).ensurePersonalLibrary("fixture-app", actor);
            Mockito.verifyNoInteractions(request);
            security.verifyNoInteractions();
        }
    }

    @Test
    void organizationEnsureUsesTheRealSessionUserAndOnlyTheExplicitUnitAndApplication() {
        var manager = Mockito.mock(FileLibraryManager.class);
        var controller = new FileLibraryController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
        var request = Mockito.mock(HttpServletRequest.class);
        var actor = new UserInfo(); actor.setUserCode("fixture-session-user");
        var result = JSONObject.of("created", true);
        Mockito.when(manager.ensureOrganizationLibrary("fixture-app", "fixture-unit", actor)).thenReturn(result);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(actor);
            Assertions.assertSame(result, controller.ensureOrganizationLibrary("fixture-app", "fixture-unit", request));
            Mockito.verify(manager).ensureOrganizationLibrary("fixture-app", "fixture-unit", actor);
            Mockito.verifyNoInteractions(request);
            security.verifyNoInteractions();
        }
    }
}
