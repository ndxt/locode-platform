package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.CurrentUserPasswordManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class ExpiredPasswordLoginTest {
    private final UserAuthManagerImpl auth = new UserAuthManagerImpl();
    private final UserInfoDao users = mock(UserInfoDao.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final CurrentUserPasswordManager grants = mock(CurrentUserPasswordManager.class);
    private final UserInfo user = new UserInfo();
    private final LoginDto dto = new LoginDto();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(auth, "userInfoDao", users);
        ReflectionTestUtils.setField(auth, "passwordEncoder", encoder);
        ReflectionTestUtils.setField(auth, "currentUserPasswordManager", grants);
        user.setUserCode("expired-fixture");
        user.setUserStatus("T");
        user.setPwdExpiredTime(new Date(System.currentTimeMillis() - 60_000));
        dto.setUsername("expired-fixture");
        dto.setPassword("FixtureOld123!");
        when(users.getUserByLoginName(dto.getUsername())).thenReturn(user);
        CheckFailLogs.removeCheckFail(user.getUserCode());
    }

    @Test
    void correctExpiredPasswordIssuesPermissionWithoutLoggingIn() {
        when(encoder.checkPassword(user, dto.getPassword())).thenReturn(true);
        var request = new MockHttpServletRequest();
        assertThrows(ObjectException.class, () -> auth.userLogin(dto, request));
        verify(grants).issuePasswordChangeChallenge(request, user.getUserCode());
        assertNull(request.getSession(false));
    }

    @Test
    void wrongPasswordAndDisabledAccountNeverIssuePermission() {
        var request = new MockHttpServletRequest();
        assertThrows(ObjectException.class, () -> auth.userLogin(dto, request));
        user.setUserStatus("F");
        when(encoder.checkPassword(user, dto.getPassword())).thenReturn(true);
        assertThrows(ObjectException.class, () -> auth.userLogin(dto, request));
        verify(grants, never()).issuePasswordChangeChallenge(any(), any());
    }

    @Test
    void nonBrowserCredentialValidationCannotIssuePermission() {
        when(encoder.checkPassword(user, dto.getPassword())).thenReturn(true);
        assertThrows(ObjectException.class, () -> auth.validatePasswordCredential(dto));
        verifyNoInteractions(grants);
    }
}
