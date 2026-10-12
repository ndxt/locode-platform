package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.service.impl.CurrentUserPasswordManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.session.web.http.HttpSessionIdResolver;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PersonalPasswordChangeTest {
    private final PersonalSettingController controller = new PersonalSettingController();
    private final CurrentUserPasswordManager passwords = mock(CurrentUserPasswordManager.class);
    private final HttpSessionIdResolver resolver = mock(HttpSessionIdResolver.class);
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private final LoginDto dto = new LoginDto();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(controller, "currentUserPasswordManager", passwords);
        ReflectionTestUtils.setField(controller, "sessionIdResolver", resolver);
        request.getSession().setAttribute(CaptchaImageUtil.SESSIONCHECKCODE, "abcd");
        dto.setPassword("FixtureOld123!");
        dto.setNewPassword("FixtureNew456!");
        dto.setCheckCode("abcd");
    }

    @Test
    void successfulChangeInvalidatesSessionAndExpiresCookieAndHeader() {
        var result = controller.changePassword(dto, request, response);
        assertTrue(result.passwordChanged());
        assertTrue(result.logoutCompleted());
        assertNull(request.getSession(false));
        verify(resolver).expireSession(request, response);
    }

    @Test
    void missingCaptchaCannotChangePasswordEvenWithSession() {
        dto.setCheckCode(null);
        assertThrows(ObjectException.class, () -> controller.changePassword(dto, request, response));
        verifyNoInteractions(passwords, resolver);
    }

    @Test
    void transactionFailureKeepsSessionAndNeverReportsPasswordChanged() {
        doThrow(new ObjectException(611, "fixture failure")).when(passwords).changePassword(dto, request);
        assertThrows(ObjectException.class, () -> controller.changePassword(dto, request, response));
        assertNotNull(request.getSession(false));
        verifyNoInteractions(resolver);
    }

    @Test
    void logoutFailureReportsPasswordAlreadyChanged() {
        doThrow(new IllegalStateException("fixture cookie failure")).when(resolver).expireSession(request, response);
        var result = controller.changePassword(dto, request, response);
        assertTrue(result.passwordChanged());
        assertFalse(result.logoutCompleted());
    }
}
