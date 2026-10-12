package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.PasswordChangeChallengeManager;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.UserInfoManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CurrentUserPasswordManagerTest {
    private final CurrentUserPasswordManager manager = new CurrentUserPasswordManager();
    private final UserInfoDao users = mock(UserInfoDao.class);
    private final UserInfoManager passwords = mock(UserInfoManager.class);
    private final UserAuthManager auth = mock(UserAuthManager.class);
    private final LoginInfoDao logins = mock(LoginInfoDao.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final PasswordChangeChallengeManager challenges = mock(PasswordChangeChallengeManager.class);
    private final UserInfo user = new UserInfo();
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final LoginDto dto = new LoginDto();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(manager, "userInfoDao", users);
        ReflectionTestUtils.setField(manager, "userInfoManager", passwords);
        ReflectionTestUtils.setField(manager, "userAuthManager", auth);
        ReflectionTestUtils.setField(manager, "loginInfoDao", logins);
        ReflectionTestUtils.setField(manager, "passwordEncoder", encoder);
        ReflectionTestUtils.setField(manager, "challenges", challenges);
        user.setUserCode("fixture-user");
        user.setUserStatus("T");
        when(users.getObjectById("fixture-user")).thenReturn(user);
        dto.setPassword("FixtureOld123!");
        dto.setNewPassword("FixtureNew456!");
        when(encoder.checkPassword(user, dto.getPassword())).thenReturn(true);
        when(challenges.resolve(any())).thenThrow(new ObjectException(302, "permission required"));
    }

    private String login() {
        String token = request.getSession().getId();
        LoginInfo info = new LoginInfo();
        info.setUserCode(user.getUserCode());
        info.setLoginSource("fixture-device");
        info.setAccessToken(token);
        request.getSession().setAttribute("userInfo", user);
        request.getSession().setAttribute("loginInfo", info);
        return token;
    }

    @Test
    void derivesCurrentUserWithoutClientIdentifierAndClosesOnlyExactCredential() {
        String token = login();
        manager.changePassword(dto, request);
        assertEquals("fixture-user", dto.getUserCode());
        verify(passwords).changeUserPassword(dto, 1);
        verify(logins).closeAutoLogin("fixture-user", "fixture-device", token);
        verify(logins, never()).closeAutoLogin(anyString(), anyString());
        verifyNoInteractions(challenges);
    }

    @Test
    void refusesForgedTarget() {
        login();
        dto.setUserCode("another-user");
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        verifyNoInteractions(passwords, logins);
    }

    @Test
    void bearerCredentialsCannotAuthorizeSelfServicePasswordChange() {
        login();
        ApiClientAuthenticationContext.setPrincipal(request, new ApiClientPrincipal());
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        ApiClientAuthenticationContext.setPrincipal(request, null);
        McpAccessTokenAuthenticationContext.setPrincipal(request, new McpAccessTokenPrincipal());
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        verifyNoInteractions(passwords, logins, users, challenges);
    }

    @Test
    void forgedUsernameAndInconsistentSessionAreRefused() {
        login();
        dto.setUsername("other-user");
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        dto.setUsername(null);
        ((LoginInfo) request.getSession().getAttribute("loginInfo")).setAccessToken("other-session");
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        verifyNoInteractions(passwords, logins);
    }

    @Test
    void wrongPasswordAndWeakNewPasswordDoNotWrite() {
        login();
        when(encoder.checkPassword(user, dto.getPassword())).thenReturn(false);
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        when(encoder.checkPassword(user, dto.getPassword())).thenReturn(true);
        when(encoder.isWeakPassword(dto.getNewPassword(), 6)).thenReturn(true);
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        verifyNoInteractions(passwords, logins);
    }

    @Test
    void anonymousUsernameIsNotAuthorization() {
        dto.setUsername("fixture-user");
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        verifyNoInteractions(passwords, logins, users);
    }

    @Test
    void expiredPermissionIsConsumedBeforeUpdateWithoutCreatingLogin() {
        doReturn("fixture-user").when(challenges).resolve(request);
        user.setPwdExpiredTime(new Date(System.currentTimeMillis() - 60_000));
        manager.changePassword(dto, request);
        var order = inOrder(challenges, passwords);
        order.verify(challenges).consume(request, "fixture-user");
        order.verify(passwords).changeUserPassword(dto, 1);
        assertNull(request.getSession(false));
        verifyNoInteractions(logins);
    }

    @Test
    void oldPermissionCannotChangePasswordAfterAnotherDeviceAlreadyChangedIt() {
        doReturn("fixture-user").when(challenges).resolve(request);
        user.setPwdExpiredTime(new Date(System.currentTimeMillis() + 60_000));
        assertThrows(ObjectException.class, () -> manager.changePassword(dto, request));
        verifyNoInteractions(passwords, logins);
    }
}
