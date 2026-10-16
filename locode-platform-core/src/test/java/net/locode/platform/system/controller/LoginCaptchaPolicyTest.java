package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.LdapUserManager;
import net.locode.platform.system.service.UserAuthManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class LoginCaptchaPolicyTest {
    private final AuthProperties properties = new AuthProperties();
    private final AuthController auth = new AuthController();
    private final LdapUserController ldap = new LdapUserController();
    private final UserAuthManager users = mock(UserAuthManager.class);
    private final LdapUserManager directories = mock(LdapUserManager.class);

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(auth, "authProperties", properties);
        ReflectionTestUtils.setField(ldap, "authProperties", properties);
        ReflectionTestUtils.setField(auth, "userAuthManager", users);
        ReflectionTestUtils.setField(ldap, "ldapUserManager", directories);
        when(users.userLogin(any(), any())).thenReturn(new UserInfo());
        when(directories.enterpriseLogin(any(), any())).thenReturn(new UserInfo());
    }

    private LoginDto form(String checkCode) {
        LoginDto dto = new LoginDto();
        dto.setUsername("fixture-user");
        dto.setPassword("FixtureOnly123!");
        dto.setCheckCode(checkCode);
        return dto;
    }

    @Test
    void exposesOnlyPublicPolicyAndForbidsCaching() {
        MockHttpServletResponse response = new MockHttpServletResponse();
        assertEquals(java.util.Map.of("captchaEnabled", true), auth.loginConfig(response));
        assertEquals("no-store", response.getHeader("Cache-Control"));
        properties.getLoginCaptcha().setEnabled(false);
        assertEquals(java.util.Map.of("captchaEnabled", false), auth.loginConfig(response));
    }

    @Test
    void enabledByDefaultForBothLoginModes() {
        assertThrows(ObjectException.class, () -> auth.login(form(null), new MockHttpServletRequest()));
        assertThrows(ObjectException.class, () -> ldap.enterpriseLogin(form(null), new MockHttpServletRequest()));
        verifyNoInteractions(users, directories);
    }

    @Test
    void disabledDoesNotRequireCaptchaForEitherMode() {
        properties.getLoginCaptcha().setEnabled(false);
        auth.login(form(null), new MockHttpServletRequest());
        ldap.enterpriseLogin(form(null), new MockHttpServletRequest());
        verify(users).userLogin(any(), any());
        verify(directories).enterpriseLogin(any(), any());
    }

    @Test
    void acceptsValidCaptchaOnlyOnce() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.getSession().setAttribute(CaptchaImageUtil.SESSIONCHECKCODE, "abcd");
        auth.login(form("abcd"), request);
        assertThrows(ObjectException.class, () -> auth.login(form("abcd"), request));
        verify(users, times(1)).userLogin(any(), any());
    }

    @Test
    void testLoginRequiresCaptchaAndRejectsUnlistedAccountsWithoutAssertions() {
        LoginDto allowed = form(null);
        allowed.setUsername("UserA");
        assertThrows(ObjectException.class, () -> auth.loginTest(allowed, new MockHttpServletRequest()));
        properties.getLoginCaptcha().setEnabled(false);
        assertThrows(ObjectException.class, () -> auth.loginTest(form(null), new MockHttpServletRequest()));
        auth.loginTest(allowed, new MockHttpServletRequest());
        verify(users, times(1)).userLogin(any(), any());
    }
}
