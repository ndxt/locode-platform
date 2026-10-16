package net.locode.platform.system.service.impl;

import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.CurrentUserPasswordManager;
import net.locode.platform.system.service.UserInfoManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class CurrentUserPasswordTransactionTest {
    private JdbcTemplate jdbc;
    private CurrentUserPasswordManager manager;
    private LoginInfoDao logins;
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final LoginDto dto = new LoginDto();

    @BeforeEach
    void setUp() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        jdbc = new JdbcTemplate(source);
        jdbc.execute("create table F_LOGIN_INFO (USER_CODE varchar(64), LOGIN_SOURCE varchar(64), ACCESS_TOKEN varchar(64), AUTO_LOGIN char(1))");
        jdbc.execute("create table fixture_password (password_value varchar(64))");
        jdbc.update("insert into fixture_password values ('old')");
        jdbc.update("insert into F_LOGIN_INFO values ('fixture-user','web',?,'T')", request.getSession().getId());
        jdbc.update("insert into F_LOGIN_INFO values ('fixture-user','mobile','other-device','T')");
        var target = new CurrentUserPasswordManagerImpl(mock(CurrentUserPasswordManagerImpl.ChallengeStore.class));
        var users = mock(UserInfoDao.class);
        var passwords = mock(UserInfoManager.class);
        var encoder = mock(PasswordEncoder.class);
        logins = spy(new LoginInfoDao());
        logins.setDataSource(source);
        var user = new UserInfo();
        user.setUserCode("fixture-user");
        user.setUserStatus("T");
        when(users.getObjectById("fixture-user")).thenReturn(user);
        when(encoder.checkPassword(any(), any())).thenReturn(true);
        doAnswer(call -> { jdbc.update("update fixture_password set password_value='new'"); return null; })
                .when(passwords).changeUserPassword(any(), eq(1));
        ReflectionTestUtils.setField(target, "userInfoDao", users);
        ReflectionTestUtils.setField(target, "userInfoManager", passwords);
        ReflectionTestUtils.setField(target, "passwordEncoder", encoder);
        ReflectionTestUtils.setField(target, "loginInfoDao", logins);
        var login = new LoginInfo();
        login.setUserCode("fixture-user");
        login.setLoginSource("web");
        login.setAccessToken(request.getSession().getId());
        request.getSession().setAttribute("userInfo", user);
        request.getSession().setAttribute("loginInfo", login);
        var proxy = new ProxyFactory(target);
        proxy.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(source), new AnnotationTransactionAttributeSource()));
        manager = (CurrentUserPasswordManager) proxy.getProxy();
        dto.setPassword("FixtureOld123!");
        dto.setNewPassword("FixtureNew456!");
    }

    @Test
    void passwordAndCurrentCredentialCommitTogetherOtherDeviceUnaffected() {
        manager.changePassword(dto, request);
        assertEquals("new", jdbc.queryForObject("select password_value from fixture_password", String.class));
        assertEquals("F", jdbc.queryForObject("select AUTO_LOGIN from F_LOGIN_INFO where LOGIN_SOURCE='web'", String.class));
        assertEquals("T", jdbc.queryForObject("select AUTO_LOGIN from F_LOGIN_INFO where LOGIN_SOURCE='mobile'", String.class));
    }

    @Test
    void laterLoginFromSameSourceIsNotRevoked() {
        jdbc.update("update F_LOGIN_INFO set ACCESS_TOKEN='newer-device' where LOGIN_SOURCE='web'");
        manager.changePassword(dto, request);
        assertEquals(2, jdbc.queryForObject("select count(*) from F_LOGIN_INFO where AUTO_LOGIN='T'", Integer.class));
    }

    @Test
    void credentialWriteFailureRollsBackPassword() {
        doThrow(new IllegalStateException("fixture failure")).when(logins).closeAutoLogin(any(), any(), any());
        assertThrows(IllegalStateException.class, () -> manager.changePassword(dto, request));
        assertEquals("old", jdbc.queryForObject("select password_value from fixture_password", String.class));
        assertEquals(2, jdbc.queryForObject("select count(*) from F_LOGIN_INFO where AUTO_LOGIN='T'", Integer.class));
    }
}
